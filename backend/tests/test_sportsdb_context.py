"""Read-only sports.db adapter: projections, injuries, football 1H samples, staleness honesty."""

import os
import sqlite3
import sys
from datetime import datetime, timedelta, timezone

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from sportsdb_context import SportsDBContext  # noqa: E402
from supabase_sync import PipelineOrchestrator  # noqa: E402
from models import ModelPrediction, MarketType, Selection, Sport  # noqa: E402

TIP = datetime(2026, 11, 20, 0, 30, tzinfo=timezone.utc)


def iso(dt):
    return dt.astimezone(timezone.utc).isoformat()


@pytest.fixture
def db(tmp_path):
    path = str(tmp_path / "sports.db")
    c = sqlite3.connect(path)
    c.execute("CREATE TABLE nba_games (game_id TEXT, date_utc TEXT, completed INTEGER, home_team_name TEXT, "
              "away_team_name TEXT, home_score INT, away_score INT, home_h1 REAL, away_h1 REAL, home_q1 REAL, away_q1 REAL)")
    for i in range(5):
        day = TIP - timedelta(days=2 * (i + 1))
        c.execute("INSERT INTO nba_games VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                  (f"b{i}", iso(day), 1, "Boston Celtics", f"Opp{i}", 110, 100, 55, 50, 28, 26))
        c.execute("INSERT INTO nba_games VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                  (f"a{i}", iso(day), 1, f"Opp{i}", "Atlanta Hawks", 120, 95, 60, 55, 30, 27))
    c.execute("CREATE TABLE nba_injuries_current (fetched_at_utc TEXT, team_name TEXT, player_name TEXT, status TEXT)")
    now = datetime.now(timezone.utc)
    c.executemany("INSERT INTO nba_injuries_current VALUES (?,?,?,?)", [
        (iso(now - timedelta(hours=2)), "Atlanta Hawks", "Star Guard", "Out"),
        (iso(now - timedelta(hours=2)), "Atlanta Hawks", "Bench Big", "Out"),
        (iso(now - timedelta(hours=2)), "Boston Celtics", "Role Wing", "Day-To-Day"),
    ])
    c.execute("CREATE TABLE nba_player_box (player_name TEXT, date_utc TEXT, minutes REAL)")
    for i in range(10):
        c.execute("INSERT INTO nba_player_box VALUES (?,?,?)", ("Star Guard", iso(now - timedelta(days=i + 1)), 34))
        c.execute("INSERT INTO nba_player_box VALUES (?,?,?)", ("Bench Big", iso(now - timedelta(days=i + 1)), 8))
    c.execute("CREATE TABLE epl_matches (game_id TEXT, kickoff_utc TEXT, completed INTEGER, home_team TEXT, "
              "away_team TEXT, espn_home_ht INT, espn_away_ht INT)")
    for i in range(10):
        day = TIP - timedelta(days=3 * (i + 1))
        c.execute("INSERT INTO epl_matches VALUES (?,?,?,?,?,?,?)", (f"h{i}", iso(day), 1, "Arsenal", f"X{i}", 0, 0 if i else 1))
        c.execute("INSERT INTO epl_matches VALUES (?,?,?,?,?,?,?)", (f"w{i}", iso(day), 1, f"Y{i}", "Chelsea", 1, 1 if i < 3 else 0))
    c.commit()
    c.close()
    return SportsDBContext(path)


def test_first_half_and_first_quarter_projections(db):
    h1 = db.period_projection("basketball_nba", "Boston Celtics", "Atlanta Hawks", "1h", TIP)
    assert h1["projection"] == pytest.approx((105 + 115) / 2)
    q1 = db.period_projection("basketball_nba", "Boston Celtics", "Atlanta Hawks", "1q", TIP)
    assert q1["projection"] == pytest.approx((54 + 57) / 2)
    assert h1["blowouts_in_sample"] == 5  # Atlanta's 25-point losses are counted, not hidden


def test_stale_or_unknown_teams_return_none(db):
    assert db.period_projection("basketball_nba", "Boston Celtics", "Atlanta Hawks", "1h", TIP + timedelta(days=30)) is None
    assert db.period_projection("basketball_nba", "Boston Celtics", "Nobody FC", "1h", TIP) is None
    assert db.period_projection("basketball_ncaab", "Boston Celtics", "Atlanta Hawks", "1q", TIP) is None


def test_injury_snapshot_flags_only_key_players(db):
    snap = db.injury_snapshot("basketball_nba", "Atlanta Hawks", datetime.now(timezone.utc))
    assert snap["out"] == ["Star Guard", "Bench Big"] and snap["key_out"] == ["Star Guard"]
    assert db.injury_snapshot("basketball_nba", "Atlanta Hawks", datetime.now(timezone.utc) + timedelta(days=3)) is None


def test_football_first_half_sample(db):
    games, unders = db.football_h1_under_sample("soccer_epl", "Arsenal", "Chelsea", 1.5, TIP)
    assert games == 20
    assert unders == 17  # three Chelsea 1-1 half-times go over 1.5


def test_enrich_feeds_the_rules_engine(db):
    o = PipelineOrchestrator()
    o.supabase = None
    o.sports_db = db
    from models import Fixture
    o.cached_fixtures = [Fixture(id="g1", sport=Sport.BASKETBALL, league_id="basketball_nba",
                                 home_team="Boston Celtics", away_team="Atlanta Hawks", commence_time=TIP)]
    p = ModelPrediction(
        fixture_id="g1", sport=Sport.BASKETBALL, league_id="basketball_nba", match_title="ATL @ BOS",
        commence_time=TIP, market_type=MarketType.MATCH_TOTAL, selection=Selection.OVER, line=108.5,
        best_bookmaker="William Hill", sportsbook_odds=2.1, implied_probability=0.476, fair_odds=1.9,
        model_probability=0.55, ev_percentage=15.5, edge_score=90,
        analysis_notes={"market_key": "total", "side": "over", "period": "1h", "pick": "1H Over 108.5",
                        "timing_reason": "both teams fast starters"},
    )
    verdict = o._apply_rules([p], {})[str(p.id)]
    assert verdict.candidate.projected_total == pytest.approx(110.0)
    assert verdict.candidate.injury_report_available is True
    assert verdict.candidate.absent_key_players == {"away": ["Star Guard"]}
    assert "thin_period_cushion" in {w.code for w in verdict.warnings}  # 1.5 pts of room < 4
    assert p.analysis_notes["sportsdb"]["projection_1h"]["source"] == "sports.db last-5"


def test_missing_database_is_a_clean_no_op(tmp_path):
    class S:
        SPORTS_DB_PATH = str(tmp_path / "missing.db")
    assert SportsDBContext.from_settings(S) is None


REAL = "/workspace/sportsdata/sports.db"


@pytest.mark.skipif(not os.path.isfile(REAL), reason="box-only historical database")
def test_real_database_is_read_only_and_honest_about_staleness():
    db = SportsDBContext(REAL)
    fresh = db.period_projection("basketball_nba", "Boston Celtics", "Atlanta Hawks", "1h",
                                 datetime(2026, 11, 19, 0, 0, tzinfo=timezone.utc))
    assert fresh and 80 < fresh["projection"] < 140
    stale = db.period_projection("basketball_nba", "Boston Celtics", "Atlanta Hawks", "1h",
                                 datetime(2026, 12, 13, 0, 0, tzinfo=timezone.utc))
    assert stale is None
    with pytest.raises(sqlite3.OperationalError):
        db._conn().execute("CREATE TABLE should_fail (x INT)")
