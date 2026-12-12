"""Opening-line tracker + live Odds API normalisation (periods, BTTS, malformed data, unsupported leagues)."""

import asyncio
import os
import sys
from datetime import datetime, timezone

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from game_markets import build_board, consensus_lines, extract_book_markets, split_market_key  # noqa: E402
from line_tracker import (  # noqa: E402
    InMemoryLineStore,
    LineContext,
    LineTracker,
    SQLiteLineStore,
    SupabaseLineStore,
)
import odds_fetcher  # noqa: E402
from odds_fetcher import OddsFetcher, split_supported_sports  # noqa: E402


def outcome(name, price, point=None):
    o = {"name": name, "price": price}
    if point is not None:
        o["point"] = point
    return o


def nba_event(total=220.5, home_point=-8.5, event_id="evt1", extra_markets=None):
    def book(key, over=1.91, under=1.91, hp=1.91, ap=1.91):
        markets = [
            {"key": "totals", "outcomes": [outcome("Over", over, total), outcome("Under", under, total)]},
            {"key": "spreads", "outcomes": [outcome("Boston Celtics", hp, home_point),
                                            outcome("Atlanta Hawks", ap, -home_point)]},
        ]
        return {"key": key, "markets": markets + (extra_markets or [])}
    return {
        "id": event_id, "sport_key": "basketball_nba", "home_team": "Boston Celtics", "away_team": "Atlanta Hawks",
        "commence_time": "2026-12-13T00:30:00Z",
        "bookmakers": [book("pinnacle", 1.95, 1.95), book("williamhill"), book("unibet_eu")],
    }


# ------------------------------------------------------------- normalisation

def test_split_market_key_handles_periods_and_unknowns():
    assert split_market_key("h2h") == ("moneyline", "full")
    assert split_market_key("totals_h1") == ("totals", "1h")
    assert split_market_key("spreads_q1") == ("spreads", "1q")
    assert split_market_key("btts") == ("btts", "full")
    assert split_market_key("player_points") is None


def test_period_markets_and_btts_become_edges_on_both_sides():
    extra = [
        {"key": "totals_h1", "outcomes": [outcome("Over", 1.90, 110.5), outcome("Under", 1.90, 110.5)]},
        {"key": "spreads_h1", "outcomes": [outcome("Boston Celtics", 1.9, -4.5), outcome("Atlanta Hawks", 1.9, 4.5)]},
        {"key": "btts", "outcomes": [outcome("Yes", 1.8, None), outcome("No", 2.0, None)]},
    ]
    board = build_board(nba_event(extra_markets=extra))
    keyset = {(e.market_key, e.period, e.side) for e in board["edges"]}
    for side in ("over", "under"):
        assert ("total", "1h", side) in keyset and ("total", "full", side) in keyset
    for side in ("home", "away"):
        assert ("spread", "1h", side) in keyset
    assert ("btts", "full", "yes") in keyset and ("btts", "full", "no") in keyset
    h1 = next(e for e in board["edges"] if e.market_key == "total" and e.period == "1h" and e.side == "under")
    assert h1.pick == "1H Under 110.5"
    # The board (Odds Matrix) and its headline edge stay full-game only
    assert set(board["markets"]) == {"spread", "total"}
    assert board["model_edge"] is None or "1H" not in board["model_edge"]["pick"]


def test_devig_uses_the_sharp_book():
    board = build_board(nba_event())
    under = next(e for e in board["edges"] if e.market_key == "total" and e.side == "under" and e.period == "full")
    assert under.source == "pinnacle"
    assert under.fair_prob == pytest.approx(0.5)


def test_malformed_outcomes_are_skipped_not_guessed():
    event = nba_event()
    event["bookmakers"].append({"key": "badbook", "markets": [
        {"key": "totals", "outcomes": [outcome("Over", 1.9, 220.5), outcome("Under", 1.9, 221.5)]},  # split points
        {"key": "spreads", "outcomes": [outcome("Boston Celtics", "n/a", -8.5), outcome("Atlanta Hawks", 1.0, 8.5)]},
    ]})
    raw = extract_book_markets(event)
    assert "badbook" not in raw


def test_consensus_lines_prefer_the_sharp_line():
    event = nba_event(total=220.5)
    event["bookmakers"][1]["markets"][0]["outcomes"] = [outcome("Over", 1.9, 222.5), outcome("Under", 1.9, 222.5)]
    lines = consensus_lines(event)
    assert lines[("total", "full")]["line"] == 220.5
    assert lines[("total", "full")]["source"] == "pinnacle"
    assert lines[("spread", "full")]["line"] == -8.5


def test_unsupported_leagues_are_skipped_without_a_request(monkeypatch):
    supported, skipped = split_supported_sports(["basketball_nba", "basketball_cba", "basketball_pba"])
    assert supported == ["basketball_nba"] and skipped == ["basketball_cba", "basketball_pba"]

    calls = []

    class Resp:
        def __init__(self, status, payload):
            self.status_code, self._payload, self.headers = status, payload, {}

        def json(self):
            return self._payload

    class Client:
        def __init__(self, *a, **k):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *a):
            return False

        async def get(self, url, params=None):
            calls.append(url)
            if "soccer_fake" in url:
                return Resp(422, {"message": "Unknown sport"})
            return Resp(200, [nba_event(), {"id": "broken"}])

    monkeypatch.setattr(odds_fetcher.httpx, "AsyncClient", Client)
    f = OddsFetcher(api_key="k", mock_mode=False, sports=["basketball_nba", "basketball_cba", "soccer_fake"])
    fixtures, payloads = asyncio.run(f.fetch_fixtures_and_odds())
    assert not any("basketball_cba" in u for u in calls)
    assert f.skipped_sports == ["basketball_cba"]
    assert f.sport_errors == {"soccer_fake": "HTTP 422"}
    assert [fx.id for fx in fixtures] == ["evt1"]  # the event missing teams/time is dropped
    assert asyncio.run(f.fetch_scores(["basketball_cba"])) == []


# --------------------------------------------------------------- line tracker

T0 = datetime(2026, 12, 12, 10, 0, tzinfo=timezone.utc)
T1 = datetime(2026, 12, 12, 16, 0, tzinfo=timezone.utc)


def test_opening_is_recorded_on_first_sight_and_moves_are_computed_later():
    tracker = LineTracker(InMemoryLineStore())
    first = tracker.observe_events([nba_event(total=220.5, home_point=-8.5)], now=T0)["evt1"]
    assert first.total_move == 0 and first.full_spread_shrink == 0
    later = tracker.observe_events([nba_event(total=224.0, home_point=-4.5)], now=T1)["evt1"]
    assert later.opening_total == 220.5 and later.current_total == 224.0
    assert later.total_move == pytest.approx(3.5)
    assert later.full_spread_shrink == pytest.approx(4.0)
    assert later.first_seen_at == T0.isoformat()
    assert later.to_dict()["opening_basis"] == "first_seen_by_edgepoint"


@pytest.mark.parametrize("opening,current,shrink", [
    (-8.5, -4.5, 4.0),   # home favourite weakens
    (8.5, 4.5, 4.0),     # away favourite weakens
    (-3.0, 1.0, 4.0),    # favourite flips
    (-4.5, -7.5, -3.0),  # favourite strengthens
])
def test_spread_shrink_is_measured_for_the_opening_favourite(opening, current, shrink):
    ctx = LineContext("f", opening_home_spread=opening, current_home_spread=current)
    assert ctx.full_spread_shrink == pytest.approx(shrink)


def test_sqlite_store_persists_openers_across_tracker_instances(tmp_path):
    path = str(tmp_path / "lines.db")
    LineTracker(SQLiteLineStore(path)).observe_events([nba_event(total=220.5)], now=T0)
    ctx = LineTracker(SQLiteLineStore(path)).observe_events([nba_event(total=217.0)], now=T1)["evt1"]
    assert ctx.opening_total == 220.5 and ctx.total_move == pytest.approx(-3.5)


def test_period_lines_are_tracked():
    extra = [{"key": "totals_h1", "outcomes": [outcome("Over", 1.9, 110.5), outcome("Under", 1.9, 110.5)]}]
    tracker = LineTracker()
    tracker.observe_events([nba_event(extra_markets=extra)], now=T0)
    extra[0]["outcomes"] = [outcome("Over", 1.9, 112.5), outcome("Under", 1.9, 112.5)]
    ctx = tracker.observe_events([nba_event(extra_markets=extra)], now=T1)["evt1"]
    assert ctx.period_lines["1h"] == {"opening_total": 110.5, "current_total": 112.5}


class _FakeQuery:
    def __init__(self, db, table):
        self.db, self.table, self.op, self.args, self.filters = db, table, None, None, {}

    def select(self, *a):
        self.op = "select"
        return self

    def in_(self, col, values):
        self.filters[col] = set(values)
        return self

    def upsert(self, rows, **kw):
        self.op, self.args, self.kw = "upsert", rows, kw
        return self

    def update(self, values):
        self.op, self.args = "update", values
        return self

    def delete(self):
        self.op = "delete"
        return self

    def eq(self, col, value):
        self.filters[col] = {value}
        return self

    def lt(self, *a):
        return self

    def execute(self):
        rows = self.db.setdefault(self.table, {})
        out = type("R", (), {"data": []})()
        if self.op == "select":
            out.data = [r for r in rows.values() if r["fixture_id"] in self.filters.get("fixture_id", set())]
        elif self.op == "upsert":
            for r in self.args:
                k = (r["fixture_id"], r["market_key"], r["period"])
                if k not in rows or not self.kw.get("ignore_duplicates"):
                    rows[k] = dict(r)
        elif self.op == "update":
            for k, r in rows.items():
                if all(r[c] in v for c, v in self.filters.items()):
                    r.update(self.args)
        return out


class _FakeClient:
    def __init__(self):
        self.db = {}

    def table(self, name):
        return _FakeQuery(self.db, name)


def test_supabase_store_never_overwrites_the_opener():
    client = _FakeClient()
    LineTracker(SupabaseLineStore(client)).observe_events([nba_event(total=220.5)], now=T0)
    ctx = LineTracker(SupabaseLineStore(client)).observe_events([nba_event(total=223.5)], now=T1)["evt1"]
    row = client.db["line_openers"][("evt1", "total", "full")]
    assert row["opening_line"] == 220.5 and row["current_line"] == 223.5
    assert ctx.total_move == pytest.approx(3.0)
