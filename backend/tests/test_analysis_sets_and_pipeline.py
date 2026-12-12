"""Analysis-set builder and the end-to-end live pipeline with rules engine v2."""

import asyncio
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import main  # noqa: E402
from analysis_sets import SetConfig, build_analysis_sets  # noqa: E402
from config import settings  # noqa: E402
from line_tracker import InMemoryLineStore, LineTracker  # noqa: E402
from models import Fixture, Sport  # noqa: E402
from rules_engine import Candidate, evaluate_leg, set_hard_vetoes  # noqa: E402
from supabase_sync import PipelineOrchestrator  # noqa: E402

STAKING_WORDS = re.compile(r"\b(units?|stakes?|staking|kelly|bankroll|bet ?slips?|slips?|wager)\b", re.I)


def cand(i, sport="basketball", price=1.95, prob=0.56, score=80.0, **kw):
    base = dict(key=f"k{i}", fixture_id=f"f{i}", sport=sport,
                league_id="basketball_nba" if sport == "basketball" else "soccer_epl",
                match_title=f"Game {i}", market_key="total", side="under", pick=f"Under {200 + i}.5",
                line=200.5 + i, fair_prob=prob, reference_price=price, reference_book="William Hill", edge_score=score)
    base.update(kw)
    return Candidate(**base)


def verdicts(cands):
    return [evaluate_leg(c) for c in cands]


def all_strings(obj):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield str(k)
            yield from all_strings(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from all_strings(v)
    elif isinstance(obj, str):
        yield obj


# ------------------------------------------------------------ set builder

def test_core_set_respects_size_odds_and_one_pick_per_fixture():
    cands = [cand(i, price=2.0, prob=0.6, score=90 - i) for i in range(8)]
    cands.append(cand(99, fixture_id="f0", key="k0b", side="over", pick="Over 200.5", score=99))
    slate = build_analysis_sets(verdicts(cands), "2026-12-12")
    core = slate.core
    assert core and 2 <= core.leg_count <= 5
    assert core.combined_local_reference_odds <= 15.0
    assert len({l.fixture_id for l in core.legs}) == core.leg_count
    assert core.price_source.value == "estimated_haircut"
    assert "estimated_local_prices" in core.badges


def test_core_prioritises_basketball_and_skips_draws_and_untimed_halves():
    cands = [
        cand(1, sport="football", score=99),
        cand(2, sport="football", market_key="moneyline", side="draw", pick="Draw", line=None,
             price=3.6, prob=0.32, score=98),
        cand(3, period="1h", pick="1H Under 101.5", score=97),
        cand(4, score=70), cand(5, score=60),
    ]
    core = build_analysis_sets(verdicts(cands), "d").core
    picks = [l.pick for l in core.legs]
    assert picks[:2] == ["Under 204.5", "Under 205.5"]
    assert "Draw" not in picks and "1H Under 101.5" not in picks
    assert all(l.period == "full" for l in core.legs)


def test_core_below_band_is_not_padded_with_weaker_legs():
    core = build_analysis_sets(verdicts([cand(1), cand(2)]), "d").core
    assert core.leg_count == 2 and "below the 8-15 band" in core.notes


def test_no_core_with_fewer_than_two_clean_legs():
    slate = build_analysis_sets(verdicts([cand(1), cand(2, market_key="moneyline", side="home", line=None)]), "d")
    assert slate.core is None
    assert [r.code for d in slate.dropped for r in d.reasons] == ["moneyline"]


def test_high_variance_set_has_no_overlap_with_core():
    cands = [cand(i, price=2.1, prob=0.55, score=90 - i) for i in range(10)]
    # Same games as the core, same side -> must not be reused
    cands += [cand(100 + i, fixture_id=f"f{i}", key=f"k1h{i}", period="1h", pick=f"1H Under {i}",
                   timing_reason="slow starters", projected_total=90.0, line=100.5, score=95) for i in range(3)]
    slate = build_analysis_sets(verdicts(cands), "d")
    core, hv = slate.core, slate.high_variance
    assert core and hv
    assert hv.combined_local_reference_odds >= 15.0
    assert "high_variance" in hv.badges
    core_c = [c for c in cands if c.key in {l.pick_key for l in core.legs}]
    hv_c = [c for c in cands if c.key in {l.pick_key for l in hv.legs}]
    assert not set_hard_vetoes(hv_c, [core_c])
    assert not ({l.pick_key for l in core.legs} & {l.pick_key for l in hv.legs})
    assert not ({(c.fixture_id, c.family) for c in core_c} & {(c.fixture_id, c.family) for c in hv_c})


def test_high_variance_set_never_has_six_football_legs():
    cands = [cand(i, sport="football", price=1.8, prob=0.6) for i in range(12)]
    hv = build_analysis_sets(verdicts(cands), "d", set_cfg=SetConfig(hv_max_legs=8)).high_variance
    assert hv is None or sum(1 for l in hv.legs if l.sport == "football") <= 5


def test_dropped_picks_carry_reasons_for_the_ui():
    cands = [cand(1), cand(2), cand(3, opening_total=199.5, current_total=203.5)]
    slate = build_analysis_sets(verdicts(cands), "d")
    assert slate.dropped[0].pick == "Under 203.5"
    assert slate.dropped[0].reasons[0].code == "total_moved_against"
    assert "203.5" in slate.dropped[0].reasons[0].message


def test_analysis_output_has_no_staking_language():
    cands = [cand(i, price=2.1, prob=0.55, score=90 - i) for i in range(10)]
    payload = build_analysis_sets(verdicts(cands), "d").model_dump(mode="json")
    offenders = [s for s in all_strings(payload) if STAKING_WORDS.search(s)]
    assert offenders == []


# ------------------------------------------------------ end-to-end pipeline

def _commence(hours=6):
    return (datetime.now(timezone.utc) + timedelta(hours=hours)).isoformat().replace("+00:00", "Z")


def _o(name, price, point=None):
    d = {"name": name, "price": price}
    if point is not None:
        d["point"] = point
    return d


def _event(eid, home, away, total, home_point, league="basketball_nba", retail_under=2.30, retail_away=2.30,
           extra=None):
    """Pinnacle at 1.95/1.95 (fair 50%); one retail book well above fair on the Under and the away side."""
    def mk(key, under, away_price, ml=None):
        markets = [
            {"key": "totals", "outcomes": [_o("Over", 1.80, total), _o("Under", under, total)]},
            {"key": "spreads", "outcomes": [_o(home, 1.80, home_point), _o(away, away_price, -home_point)]},
        ]
        if ml:
            markets.append({"key": "h2h", "outcomes": [_o(home, ml[0]), _o(away, ml[1])]})
        return {"key": key, "markets": markets + (extra or [])}
    return {
        "id": eid, "sport_key": league, "home_team": home, "away_team": away, "commence_time": _commence(),
        "bookmakers": [
            {"key": "pinnacle", "markets": [
                {"key": "totals", "outcomes": [_o("Over", 1.95, total), _o("Under", 1.95, total)]},
                {"key": "spreads", "outcomes": [_o(home, 1.95, home_point), _o(away, 1.95, -home_point)]},
                {"key": "h2h", "outcomes": [_o(home, 1.95), _o(away, 1.95)]},
            ]},
            mk("williamhill", retail_under, retail_away, ml=(1.80, 2.40)),
            mk("unibet_eu", 1.90, 1.90),
            mk("betsson", 1.90, 1.90),
            mk("marathonbet", 1.90, 1.90),
        ],
    }


class _Fetcher:
    mock_mode = False
    requests_remaining = 400
    skipped_sports = ["basketball_cba"]
    sport_errors = {}

    def __init__(self, events):
        self.events = events

    async def fetch_fixtures_and_odds(self):
        fixtures = [
            Fixture(id=e["id"], sport=Sport.BASKETBALL, league_id=e["sport_key"], home_team=e["home_team"],
                    away_team=e["away_team"], data_source="live",
                    commence_time=datetime.fromisoformat(e["commence_time"].replace("Z", "+00:00")))
            for e in self.events
        ]
        return fixtures, self.events

    async def fetch_scores(self, sport_keys, days_from=3):
        return []


def _slate(total_g1, spread_g1, total_g2=230.5):
    return [
        _event("g1", "Boston Celtics", "Atlanta Hawks", total_g1, spread_g1),
        _event("g2", "Denver Nuggets", "Golden State Warriors", total_g2, -2.5),
        _event("g3", "Duke Blue Devils", "Georgia Bulldogs", 150.5, -21.5, league="basketball_ncaab"),
        _event("g4", "Miami Heat", "Cleveland Cavaliers", 215.5, -6.5),
    ]


@pytest.fixture
def orch(monkeypatch):
    monkeypatch.setattr(settings, "MIN_EV_PERCENTAGE", 3.0)
    monkeypatch.setattr(settings, "MIN_EDGE_SCORE", 70.0)
    monkeypatch.setattr(settings, "LOCAL_BOOK_HAIRCUT", 0.95)
    o = PipelineOrchestrator()
    o.supabase = None
    o.line_tracker = LineTracker(InMemoryLineStore())
    return o


def test_line_moves_across_runs_fire_vetoes_automatically(orch):
    orch.odds_fetcher = _Fetcher(_slate(total_g1=220.5, spread_g1=-8.5))
    first = asyncio.run(orch.run_pipeline())
    assert first["line_contexts_count"] == 4
    g1_under = [p for p in orch.cached_predictions if p.fixture_id == "g1" and p.selection.value == "Under"]
    assert g1_under, "the Under is a clean pick before the market moves"

    # Market bets the g1 total up 3.5 points and the spread collapses 4 points.
    orch.odds_fetcher = _Fetcher(_slate(total_g1=224.0, spread_g1=-4.5))
    second = asyncio.run(orch.run_pipeline())
    assert second["error"] is None
    picks = {(p.fixture_id, p.selection.value) for p in orch.cached_predictions}
    assert ("g1", "Under") not in picks
    dropped = {d.pick: {r.code for r in d.reasons} for d in orch.cached_analysis.dropped}
    assert "total_moved_against" in dropped["Under 224"]
    ctx = orch.cached_line_contexts["g1"]
    assert ctx.total_move == pytest.approx(3.5) and ctx.full_spread_shrink == pytest.approx(4.0)


def test_pipeline_drops_moneylines_and_ncaa_mismatch_unders_and_tags_prices(orch):
    orch.odds_fetcher = _Fetcher(_slate(220.5, -8.5))
    summary = asyncio.run(orch.run_pipeline())
    assert summary["skipped_sports"] == ["basketball_cba"]
    preds = orch.cached_predictions
    assert preds
    assert all(p.market_type.value != "moneyline" for p in preds)
    assert not [p for p in preds if p.fixture_id == "g3" and p.selection.value == "Under"]
    for p in preds:
        assert p.analysis_notes["price_source"] in ("direct", "estimated_haircut")
        rules = p.analysis_notes["rules"]
        assert rules["local_reference_price"] == pytest.approx(round(p.sportsbook_odds * 0.95, 3))
        assert "Not a live SportyBet quote" in rules["price_note"]
    # NCAA legs carry the explicit unknown-injury warning
    ncaa = [p for p in preds if p.fixture_id == "g3"]
    assert ncaa and all("ncaa_injury_unknown" in {w["code"] for w in p.analysis_notes["rules"]["warnings"]} for p in ncaa)

    slate = orch.cached_analysis
    assert slate.core is not None
    assert slate.core.combined_local_reference_odds <= 15.0
    assert len({l.fixture_id for l in slate.core.legs}) == slate.core.leg_count
    assert all(l.price_source.value == "estimated_haircut" for l in slate.core.legs)


def test_direct_local_quotes_are_used_when_a_local_book_is_in_the_feed(orch, monkeypatch):
    monkeypatch.setattr(settings, "LOCAL_BOOK_KEYS", "sportybet")
    events = _slate(220.5, -8.5)
    events[0]["bookmakers"].append({"key": "sportybet", "markets": [
        {"key": "totals", "outcomes": [_o("Over", 1.75, 220.5), _o("Under", 2.20, 220.5)]}]})
    orch.odds_fetcher = _Fetcher(events)
    asyncio.run(orch.run_pipeline())
    under = next(p for p in orch.cached_predictions if p.fixture_id == "g1" and p.selection.value == "Under")
    assert under.analysis_notes["price_source"] == "direct"
    assert under.analysis_notes["local_reference_price"] == 2.20


def test_analysis_sets_endpoint_and_legacy_parlay_stay_analysis_only(orch, monkeypatch):
    orch.odds_fetcher = _Fetcher(_slate(220.5, -8.5))
    asyncio.run(orch.run_pipeline())
    monkeypatch.setattr(main, "orchestrator", orch)
    monkeypatch.setattr(settings, "INTERNAL_API_KEY", None)
    client = TestClient(main.app)

    sets = client.get("/api/analysis-sets").json()
    assert sets["core"]["title"] == "Core Analysis Set"
    assert {l["price_source"] for l in sets["core"]["legs"]} <= {"direct", "estimated_haircut"}
    assert "not betting advice" in sets["disclaimer"]

    legacy = client.get("/api/parlay/daily").json()
    assert legacy["title"] == "Core Analysis Set"
    assert "recommended_units" not in legacy

    preds = client.get("/api/predictions").json()
    for payload in (sets, legacy, preds):
        offenders = [s for s in all_strings(payload) if STAKING_WORDS.search(s)]
        assert offenders == [], offenders[:3]

    monkeypatch.setattr(settings, "INTERNAL_API_KEY", "secret")
    assert client.get("/api/analysis-sets").json() is None


def test_mock_football_models_both_sides():
    o = PipelineOrchestrator()
    o.supabase = None
    preds, _ = o._process_football_match("epl_x", {
        "home_xg": 0.9, "away_xg": 0.8, "total_line": 2.5,
        "books_total": {"Pinnacle": 2.3}, "books_total_under": {"Pinnacle": 1.7, "SportyBet": 1.66},
        "books_btts": {"Pinnacle": 2.0}, "books_btts_no": {"Pinnacle": 1.8},
    })
    sides = {(p.market_type.value, p.selection.value) for p in preds}
    assert sides == {("match_total", "Over"), ("match_total", "Under"), ("btts", "Yes"), ("btts", "No")}
    under = next(p for p in preds if p.selection.value == "Under")
    assert under.model_probability > 0.5 and under.analysis_notes["direct_local_price"] == 1.66
