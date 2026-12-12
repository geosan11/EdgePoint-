"""
Optional, read-only adapter over the box's historical database (sports.db).

When SPORTS_DB_PATH points at /workspace/sportsdata/sports.db (or any file with
the same schema), live runs can enrich rule checks with:

- last-5 period scoring -> a 1H / 1Q total projection for the cushion checks,
- the current injury snapshot (NBA / WNBA) -> injury_report_available and the
  key players who are Out (Out + 20+ average minutes over their last 10 games),
- football first-half history -> the (games, unders) sample the 1H Under rule needs.

Honesty rules (same as the database README): nothing is invented. A team that
can't be matched, too few games, games older than SPORTS_DB_MAX_STALE_DAYS, or
an injury snapshot older than SPORTS_DB_INJURY_MAX_AGE_HOURS all return None,
which the rules engine treats as "unknown", never as "healthy" or "fine".

The file is opened read-only (sqlite URI mode=ro). It is a box-side asset
(~380 MB) and is not shipped to Vercel; serverless runs simply skip it.
"""

from __future__ import annotations

import os
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

BASKETBALL_TABLES = {
    "basketball_nba": "nba",
    "basketball_ncaab": "ncaam",
    "basketball_wnba": "wnba",
}
FOOTBALL_TABLES = {
    "soccer_epl": "epl",
    "soccer_spain_la_liga": "laliga",
}
INJURY_PREFIXES = {"basketball_nba": "nba", "basketball_wnba": "wnba"}
Q1_LEAGUES = {"basketball_nba", "basketball_wnba"}  # NCAA men's plays halves


def _parse_ts(value: Any) -> Optional[datetime]:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


class SportsDBContext:
    def __init__(self, path: str, max_stale_days: int = 7, injury_max_age_hours: int = 36,
                 key_player_minutes: float = 20.0) -> None:
        self.path = path
        self.max_stale_days = max_stale_days
        self.injury_max_age_hours = injury_max_age_hours
        self.key_player_minutes = key_player_minutes
        self.available = os.path.isfile(path)
        self._tables: Optional[set] = None

    @classmethod
    def from_settings(cls, settings: Any) -> Optional["SportsDBContext"]:
        path = getattr(settings, "SPORTS_DB_PATH", None)
        if not path or not os.path.isfile(path):
            return None
        return cls(path, getattr(settings, "SPORTS_DB_MAX_STALE_DAYS", 7),
                   getattr(settings, "SPORTS_DB_INJURY_MAX_AGE_HOURS", 36))

    # ------------------------------------------------------------------ io
    def _conn(self) -> sqlite3.Connection:
        return sqlite3.connect(f"file:{self.path}?mode=ro", uri=True)

    def _has(self, table: str) -> bool:
        if self._tables is None:
            with self._conn() as c:
                self._tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        return table in self._tables

    # ------------------------------------------------------------- helpers
    def _team_games(self, table: str, name_col: str, date_col: str, team: str, before: datetime,
                    limit: int) -> List[Dict[str, Any]]:
        if not self._has(table):
            return []
        with self._conn() as c:
            c.row_factory = sqlite3.Row
            rows = c.execute(
                f'SELECT * FROM "{table}" WHERE completed=1 AND {date_col} < ? '
                f'AND (lower(home_{name_col})=lower(?) OR lower(away_{name_col})=lower(?)) '
                f'ORDER BY {date_col} DESC LIMIT ?',
                (before.astimezone(timezone.utc).isoformat(), team, team, limit),
            ).fetchall()
        return [dict(r) for r in rows]

    def _fresh(self, games: List[Dict[str, Any]], date_col: str, before: datetime) -> bool:
        if not games:
            return False
        latest = _parse_ts(games[0].get(date_col))
        return bool(latest and before - latest <= timedelta(days=self.max_stale_days))

    # ------------------------------------------------------------ features
    def period_projection(self, league_id: str, home: str, away: str, period: str, before: datetime,
                          n: int = 5) -> Optional[Dict[str, Any]]:
        """Mean game total for the period over each team's last n games, averaged across both teams."""
        prefix = BASKETBALL_TABLES.get(league_id)
        if not prefix or period not in ("1h", "1q") or (period == "1q" and league_id not in Q1_LEAGUES):
            return None
        table = f"{prefix}_games"
        cols = ("home_h1", "away_h1") if period == "1h" else ("home_q1", "away_q1")
        per_team = []
        blowouts = 0
        for team in (home, away):
            games = self._team_games(table, "team_name", "date_utc", team, before, n)
            if len(games) < 3 or not self._fresh(games, "date_utc", before):
                return None
            totals = [g[cols[0]] + g[cols[1]] for g in games if g.get(cols[0]) is not None and g.get(cols[1]) is not None]
            if len(totals) < 3:
                return None
            blowouts += sum(1 for g in games if abs((g.get("home_score") or 0) - (g.get("away_score") or 0)) >= 20)
            per_team.append(sum(totals) / len(totals))
        return {"projection": round(sum(per_team) / 2, 1), "games_per_team": n, "blowouts_in_sample": blowouts,
                "source": "sports.db last-5"}

    def injury_snapshot(self, league_id: str, team: str, now: datetime) -> Optional[Dict[str, Any]]:
        prefix = INJURY_PREFIXES.get(league_id)
        if not prefix or not self._has(f"{prefix}_injuries_current"):
            return None
        with self._conn() as c:
            c.row_factory = sqlite3.Row
            rows = [dict(r) for r in c.execute(
                f'SELECT * FROM "{prefix}_injuries_current" WHERE lower(team_name)=lower(?)', (team,))]
            snap = c.execute(f'SELECT max(fetched_at_utc) FROM "{prefix}_injuries_current"').fetchone()[0]
        fetched = _parse_ts(snap)
        if not fetched or now - fetched > timedelta(hours=self.injury_max_age_hours):
            return None  # stale snapshot: unknown, not healthy
        out = [r["player_name"] for r in rows if str(r.get("status", "")).lower() == "out"]
        key_out = [p for p in out if (self._avg_minutes(prefix, p, now) or 0) >= self.key_player_minutes]
        return {"snapshot_at": fetched.isoformat(), "out": out, "key_out": key_out}

    def _avg_minutes(self, prefix: str, player: str, before: datetime, n: int = 10) -> Optional[float]:
        if not self._has(f"{prefix}_player_box"):
            return None
        with self._conn() as c:
            rows = c.execute(
                f'SELECT minutes FROM "{prefix}_player_box" WHERE player_name=? AND date_utc < ? '
                f'AND minutes IS NOT NULL ORDER BY date_utc DESC LIMIT ?',
                (player, before.astimezone(timezone.utc).isoformat(), n)).fetchall()
        mins = [float(r[0]) for r in rows if r[0] is not None]
        return sum(mins) / len(mins) if mins else None

    def football_h1_under_sample(self, league_id: str, home: str, away: str, line: float, before: datetime,
                                 n: int = 10) -> Optional[Tuple[int, int]]:
        prefix = FOOTBALL_TABLES.get(league_id)
        if not prefix:
            return None
        games: Dict[str, Dict[str, Any]] = {}
        for team in (home, away):
            rows = self._team_games(f"{prefix}_matches", "team", "kickoff_utc", team, before, n)
            if not self._fresh(rows, "kickoff_utc", before):
                return None
            for r in rows:
                games[r["game_id"]] = r
        sample = [g for g in games.values() if g.get("espn_home_ht") is not None and g.get("espn_away_ht") is not None]
        if not sample:
            return None
        unders = sum(1 for g in sample if g["espn_home_ht"] + g["espn_away_ht"] < line)
        return len(sample), unders

    def enrich(self, league_id: str, home: str, away: str, commence: datetime) -> Dict[str, Any]:
        """Everything the rules engine can use for one fixture; missing pieces are simply absent."""
        out: Dict[str, Any] = {}
        try:
            for period in ("1h", "1q"):
                proj = self.period_projection(league_id, home, away, period, commence)
                if proj:
                    out[f"projection_{period}"] = proj
            if league_id in INJURY_PREFIXES:
                now = datetime.now(timezone.utc)
                snaps = {side: self.injury_snapshot(league_id, team, now) for side, team in (("home", home), ("away", away))}
                if all(snaps.values()):
                    out["injury_report_available"] = True
                    out["absent_key_players"] = {s: v["key_out"] for s, v in snaps.items() if v["key_out"]}
                    out["injury_snapshot_at"] = snaps["home"]["snapshot_at"]
            if league_id in FOOTBALL_TABLES:
                samples = {}
                for line in (0.5, 1.5):
                    sample = self.football_h1_under_sample(league_id, home, away, line, commence)
                    if sample:
                        samples[f"{line:g}"] = list(sample)
                if samples:
                    out["h1_under_samples"] = samples
        except sqlite3.Error as e:  # never let the optional DB break a run
            out["error"] = str(e)
        return out
