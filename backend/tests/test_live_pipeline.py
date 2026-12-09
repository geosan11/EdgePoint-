"""
Live-mode pipeline tests: a fake Odds API event flows through to the shared
board, gated predictions and Supabase writes -- without network or a database.
"""

import asyncio
import os
import sys
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import main
from config import settings
from models import Fixture, Sport
from supabase_sync import PipelineOrchestrator, prediction_uuid


def _event(hours_from_now=5):
    commence = (datetime.now(timezone.utc) + timedelta(hours=hours_from_now)).isoformat().replace("+00:00", "Z")
    return {
        "id": "evt-live", "sport_key": "basketball_nba",
        "home_team": "Los Angeles Lakers", "away_team": "Golden State Warriors",
        "commence_time": commence,
        "bookmakers": [
            {"key": "pinnacle", "markets": [{"key": "totals", "outcomes": [
                {"name": "Over", "price": 1.95, "point": 226.5}, {"name": "Under", "price": 1.95, "point": 226.5}]}]},
            {"key": "williamhill", "markets": [{"key": "totals", "outcomes": [
                {"name": "Over", "price": 2.15, "point": 226.5}, {"name": "Under", "price": 1.75, "point": 226.5}]}]},
            {"key": "unibet_eu", "markets": [{"key": "totals", "outcomes": [
                {"name": "Over", "price": 1.90, "point": 226.5}, {"name": "Under", "price": 1.90, "point": 226.5}]}]},
        ],
    }


class _FakeFetcher:
    mock_mode = False
    requests_remaining = 480

    def __init__(self, event):
        self.event = event

    async def fetch_fixtures_and_odds(self):
        commence = datetime.fromisoformat(self.event["commence_time"].replace("Z", "+00:00"))
        fixture = Fixture(
            id=self.event["id"], sport=Sport.BASKETBALL, league_id="basketball_nba", league_name="NBA",
            home_team=self.event["home_team"], away_team=self.event["away_team"],
            commence_time=commence, data_source="live",
        )
        return [fixture], [self.event]

    async def fetch_scores(self, sport_keys, days_from=3):
        return []


def _orchestrator(event):
    orch = PipelineOrchestrator()
    orch.supabase = None
    orch.odds_fetcher = _FakeFetcher(event)
    return orch


def test_live_event_builds_board_and_an_edge_prediction(monkeypatch):
    monkeypatch.setattr(settings, "MIN_EV_PERCENTAGE", 3.0)
    monkeypatch.setattr(settings, "MIN_EDGE_SCORE", 70.0)
    orch = _orchestrator(_event())
    summary = asyncio.run(orch.run_pipeline())

    assert summary["mode"] == "live"
    fixture = orch.cached_fixtures[0]
    assert fixture.book_odds["williamhill"]["total"]["overOdds"] == 2.15
    assert fixture.model_edge["pick"] == "Over 226.5"

    preds = orch.cached_predictions
    assert len(preds) == 1
    p = preds[0]
    assert p.market_type.value == "match_total"
    assert p.selection.value == "Over"
    assert p.best_bookmaker == "William Hill"
    assert p.ev_percentage == pytest.approx(7.5)
    assert "Pinnacle" in p.analysis_notes["summary"]
    # Deterministic id -> re-running updates the same row
    again = asyncio.run(orch.run_pipeline())
    assert again["predictions_count"] == 1
    assert orch.cached_predictions[0].id == p.id


def test_started_games_get_a_board_but_no_new_picks():
    orch = _orchestrator(_event(hours_from_now=-1))
    asyncio.run(orch.run_pipeline())
    assert orch.cached_fixtures[0].book_odds
    assert orch.cached_predictions == []


class _Query:
    def __init__(self, log, table):
        self.log, self.table = log, table

    def __getattr__(self, name):
        def call(*args, **kwargs):
            self.log.append((self.table, name, args, kwargs))
            return self
        return call

    @property
    def not_(self):
        return self

    def execute(self):
        class R:
            data = []
        return R()


class _FakeSupabase:
    def __init__(self):
        self.log = []

    def table(self, name):
        return _Query(self.log, name)


def test_live_sync_writes_board_predictions_and_track_record():
    orch = _orchestrator(_event())
    fake = _FakeSupabase()
    orch.supabase = fake
    asyncio.run(orch.run_pipeline())

    tables_written = {(t, op) for t, op, *_ in fake.log}
    for expected in [("sports_leagues", "upsert"), ("fixtures", "upsert"), ("odds_snapshots", "insert"),
                     ("model_predictions", "upsert"), ("pick_record", "upsert"), ("ingest_runs", "insert")]:
        assert expected in tables_written, expected

    fixture_rows = next(args[0] for t, op, args, _ in fake.log if t == "fixtures" and op == "upsert")
    assert fixture_rows[0]["data_source"] == "live"
    assert fixture_rows[0]["book_odds"]["pinnacle"]["total"]["line"] == 226.5

    record_rows = next(args[0] for t, op, args, _ in fake.log if t == "pick_record" and op == "upsert")
    assert record_rows[0]["market_key"] == "total" and record_rows[0]["side"] == "over"
    assert str(prediction_uuid(record_rows[0]["prediction_key"])) == str(orch.cached_predictions[0].id)


def test_mock_mode_never_syncs_sample_data():
    orch = PipelineOrchestrator()
    fake = _FakeSupabase()
    orch.supabase = fake
    asyncio.run(orch.run_pipeline())
    assert fake.log == []


def test_live_ingest_endpoints_require_a_secret(monkeypatch):
    client = TestClient(main.app)
    monkeypatch.setattr(main.orchestrator, "odds_fetcher", _FakeFetcher(_event()))
    monkeypatch.setattr(main.orchestrator, "supabase", None)
    monkeypatch.setattr(settings, "CRON_SECRET", None)
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", None)
    assert client.get("/api/cron/ingest").status_code == 503

    monkeypatch.setattr(settings, "CRON_SECRET", "s3cret")
    assert client.get("/api/cron/ingest").status_code == 401
    assert client.post("/api/run-pipeline").status_code == 401
    ok = client.get("/api/cron/ingest", headers={"Authorization": "Bearer s3cret"})
    assert ok.status_code == 200
    assert ok.json()["summary"]["mode"] == "live"
