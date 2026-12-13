"""
EdgePoint+ opening-line tracker.

The line-move veto (totals moved 3+ points against a side) and the spread-collapse
veto (4+ point shrink in the full-game spread blocks a 1H handicap) need the
OPENING number. The Odds API only returns the current line, so this module
records the first consensus line it ever sees for each (fixture, market, period)
and keeps the latest one beside it. Every later ingest run then gets the move
for free.

"Opening" here means "first seen by EdgePoint", not the book's true opener: if a
fixture first appears in our feed after the market has moved, the move is
under-counted. first_seen_at is kept so the UI can say so.

Stores:
- InMemoryLineStore  -- tests and mock mode (never touches a database).
- SQLiteLineStore    -- local/dev persistence across runs (LINE_SNAPSHOT_DB_PATH).
- SupabaseLineStore  -- production; table public.line_openers (migration 11).
"""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, List, Optional, Protocol, Tuple

from game_markets import consensus_lines

Key = Tuple[str, str, str]  # (fixture_id, market_key, period)
RETENTION_DAYS = 14


def _now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class LineContext:
    fixture_id: str
    opening_total: Optional[float] = None
    current_total: Optional[float] = None
    opening_home_spread: Optional[float] = None
    current_home_spread: Optional[float] = None
    first_seen_at: Optional[str] = None
    period_lines: Optional[Dict[str, Dict[str, Optional[float]]]] = None

    @property
    def total_move(self) -> Optional[float]:
        if self.opening_total is None or self.current_total is None:
            return None
        return round(self.current_total - self.opening_total, 2)

    @property
    def spread_move(self) -> Optional[float]:
        """Change in the HOME point (negative = home got stronger)."""
        if self.opening_home_spread is None or self.current_home_spread is None:
            return None
        return round(self.current_home_spread - self.opening_home_spread, 2)

    @property
    def full_spread_shrink(self) -> Optional[float]:
        """
        Points the OPENING favourite has lost. -8.5 -> -4.5 is a 4-point shrink;
        -3 -> +1 (favourite flipped) is a 4-point shrink too. Negative = the
        favourite got stronger.
        """
        if self.opening_home_spread is None or self.current_home_spread is None or self.opening_home_spread == 0:
            return None
        sign = 1.0 if self.opening_home_spread < 0 else -1.0
        return round((self.current_home_spread - self.opening_home_spread) * sign, 2)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "opening_total": self.opening_total,
            "current_total": self.current_total,
            "total_move": self.total_move,
            "opening_home_spread": self.opening_home_spread,
            "current_home_spread": self.current_home_spread,
            "spread_move": self.spread_move,
            "full_spread_shrink": self.full_spread_shrink,
            "line_first_seen_at": self.first_seen_at,
            "opening_basis": "first_seen_by_edgepoint",
        }


class LineStore(Protocol):
    def load(self, keys: Iterable[Key]) -> Dict[Key, Dict[str, Any]]: ...
    def save(self, rows: List[Dict[str, Any]]) -> None: ...


class InMemoryLineStore:
    def __init__(self) -> None:
        self.rows: Dict[Key, Dict[str, Any]] = {}

    def load(self, keys: Iterable[Key]) -> Dict[Key, Dict[str, Any]]:
        return {k: dict(self.rows[k]) for k in keys if k in self.rows}

    def save(self, rows: List[Dict[str, Any]]) -> None:
        for r in rows:
            self.rows[(r["fixture_id"], r["market_key"], r["period"])] = dict(r)


class SQLiteLineStore:
    """Local persistence. Safe to point at a file under /workspace (not inside dist/build/out)."""

    def __init__(self, path: str) -> None:
        self.path = path
        with self._conn() as c:
            c.execute(
                "CREATE TABLE IF NOT EXISTS line_openers ("
                " fixture_id TEXT NOT NULL, market_key TEXT NOT NULL, period TEXT NOT NULL,"
                " opening_line REAL, opening_prices TEXT, opened_at TEXT,"
                " current_line REAL, current_prices TEXT, updated_at TEXT,"
                " PRIMARY KEY (fixture_id, market_key, period))"
            )

    def _conn(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path)

    def load(self, keys: Iterable[Key]) -> Dict[Key, Dict[str, Any]]:
        out: Dict[Key, Dict[str, Any]] = {}
        with self._conn() as c:
            for k in keys:
                row = c.execute(
                    "SELECT fixture_id, market_key, period, opening_line, opening_prices, opened_at,"
                    " current_line, current_prices, updated_at FROM line_openers"
                    " WHERE fixture_id=? AND market_key=? AND period=?", k).fetchone()
                if row:
                    out[k] = {
                        "fixture_id": row[0], "market_key": row[1], "period": row[2],
                        "opening_line": row[3], "opening_prices": json.loads(row[4] or "null"),
                        "opened_at": row[5], "current_line": row[6],
                        "current_prices": json.loads(row[7] or "null"), "updated_at": row[8],
                    }
        return out

    def save(self, rows: List[Dict[str, Any]]) -> None:
        with self._conn() as c:
            c.executemany(
                "INSERT INTO line_openers VALUES (?,?,?,?,?,?,?,?,?)"
                " ON CONFLICT(fixture_id, market_key, period) DO UPDATE SET"
                " current_line=excluded.current_line, current_prices=excluded.current_prices,"
                " updated_at=excluded.updated_at",
                [(r["fixture_id"], r["market_key"], r["period"], r["opening_line"],
                  json.dumps(r.get("opening_prices")), r["opened_at"], r["current_line"],
                  json.dumps(r.get("current_prices")), r["updated_at"]) for r in rows],
            )
            cutoff = (_now() - timedelta(days=RETENTION_DAYS)).isoformat()
            c.execute("DELETE FROM line_openers WHERE opened_at < ?", (cutoff,))


class SupabaseLineStore:
    """public.line_openers. The opening columns are only written on first insert."""

    TABLE = "line_openers"

    def __init__(self, client: Any) -> None:
        self.client = client

    def load(self, keys: Iterable[Key]) -> Dict[Key, Dict[str, Any]]:
        keys = list(keys)
        fixture_ids = sorted({k[0] for k in keys})
        out: Dict[Key, Dict[str, Any]] = {}
        wanted = set(keys)
        for i in range(0, len(fixture_ids), 100):
            data = (self.client.table(self.TABLE).select("*")
                    .in_("fixture_id", fixture_ids[i:i + 100]).execute().data) or []
            for row in data:
                k = (row["fixture_id"], row["market_key"], row["period"])
                if k in wanted:
                    out[k] = row
        return out

    def save(self, rows: List[Dict[str, Any]]) -> None:
        if not rows:
            return
        # Insert first-seen rows without touching existing openers...
        self.client.table(self.TABLE).upsert(
            rows, on_conflict="fixture_id,market_key,period", ignore_duplicates=True).execute()
        # ...then move only the current columns forward.
        for r in rows:
            (self.client.table(self.TABLE)
             .update({"current_line": r["current_line"], "current_prices": r.get("current_prices"),
                      "updated_at": r["updated_at"]})
             .eq("fixture_id", r["fixture_id"]).eq("market_key", r["market_key"]).eq("period", r["period"])
             .execute())
        cutoff = (_now() - timedelta(days=RETENTION_DAYS)).isoformat()
        self.client.table(self.TABLE).delete().lt("opened_at", cutoff).execute()


class LineTracker:
    def __init__(self, store: Optional[LineStore] = None) -> None:
        self.store: LineStore = store or InMemoryLineStore()

    def observe_events(self, events: List[Dict[str, Any]], now: Optional[datetime] = None) -> Dict[str, LineContext]:
        """
        Records the current consensus spread/total (full game, 1H, 1Q) for each
        Odds API event and returns each fixture's opening-vs-current context.
        One load + one save per run, whatever the slate size.
        """
        now_iso = (now or _now()).isoformat()
        current: Dict[Key, Dict[str, Any]] = {}
        for event in events:
            fid = event.get("id")
            if not fid:
                continue
            for (market_key, period), line in consensus_lines(event).items():
                if line["line"] is None:
                    continue
                current[(fid, market_key, period)] = line

        existing = self.store.load(current.keys()) if current else {}
        rows: List[Dict[str, Any]] = []
        contexts: Dict[str, LineContext] = {}
        for key, line in current.items():
            fid, market_key, period = key
            prior = existing.get(key)
            row = {
                "fixture_id": fid, "market_key": market_key, "period": period,
                "opening_line": prior["opening_line"] if prior else line["line"],
                "opening_prices": prior.get("opening_prices") if prior else line["prices"],
                "opened_at": prior["opened_at"] if prior else now_iso,
                "current_line": line["line"], "current_prices": line["prices"], "updated_at": now_iso,
            }
            rows.append(row)
            ctx = contexts.setdefault(fid, LineContext(fixture_id=fid, period_lines={}))
            opening = float(row["opening_line"]) if row["opening_line"] is not None else None
            if period == "full":
                if market_key == "total":
                    ctx.opening_total, ctx.current_total = opening, line["line"]
                elif market_key == "spread":
                    ctx.opening_home_spread, ctx.current_home_spread = opening, line["line"]
                ctx.first_seen_at = min(filter(None, [ctx.first_seen_at, row["opened_at"]]))
            ctx.period_lines.setdefault(period, {})[f"opening_{market_key}"] = opening
            ctx.period_lines[period][f"current_{market_key}"] = line["line"]
        if rows:
            self.store.save(rows)
        return contexts
