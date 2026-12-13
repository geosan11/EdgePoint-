"""Rules engine v2: every hard veto, every soft warning, and local-price honesty."""

import os
import sys

import pytest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from rules_engine import (  # noqa: E402
    PRICE_SOURCE_DIRECT,
    PRICE_SOURCE_ESTIMATED,
    Candidate,
    RuleConfig,
    evaluate_leg,
    local_reference_price,
    set_hard_vetoes,
    set_warnings,
)


def leg(**kw):
    base = dict(
        key="f1|total|under|220.5", fixture_id="f1", sport="basketball", league_id="basketball_nba",
        match_title="A @ B", market_key="total", side="under", pick="Under 220.5", line=220.5,
        fair_prob=0.56, reference_price=1.95, reference_book="William Hill", edge_score=80.0,
    )
    base.update(kw)
    return Candidate(**base)


def codes(hits):
    return {h.code for h in hits}


# --------------------------------------------------------------- hard vetoes

def test_clean_leg_has_no_vetoes_or_warnings():
    v = evaluate_leg(leg())
    assert not v.vetoes and not v.warnings
    assert v.adjusted_score == 80.0


def test_moneyline_is_vetoed_in_every_sport_but_football_draw_is_not():
    assert "moneyline" in codes(evaluate_leg(leg(market_key="moneyline", side="home", line=None)).vetoes)
    assert "moneyline" in codes(evaluate_leg(leg(sport="football", league_id="soccer_epl", market_key="moneyline",
                                                 side="home", line=None)).vetoes)
    draw = evaluate_leg(leg(sport="football", league_id="soccer_epl", market_key="moneyline", side="draw",
                            line=None, fair_prob=0.32, reference_price=3.6))
    assert "moneyline" not in codes(draw.vetoes)
    assert "football_result_market" in codes(draw.warnings)
    assert draw.high_variance_only and not draw.core_eligible


@pytest.mark.parametrize("line", [-1.5, -1.0, -0.5, 0.0])
def test_basketball_short_favourite_line_is_vetoed(line):
    v = evaluate_leg(leg(market_key="spread", side="home", line=line, pick=f"B {line}"))
    assert "basketball_short_favourite_line" in codes(v.vetoes)


@pytest.mark.parametrize("line", [-2.5, 1.5, 6.5])
def test_other_basketball_spreads_are_allowed(line):
    v = evaluate_leg(leg(market_key="spread", side="home", line=line, pick=f"B {line}"))
    assert "basketball_short_favourite_line" not in codes(v.vetoes)


def test_low_odds_filler_is_vetoed_on_the_local_price():
    # 1.20 comparison x 0.95 = 1.14 local -> filler
    v = evaluate_leg(leg(reference_price=1.20, fair_prob=0.95))
    assert "low_odds_filler" in codes(v.vetoes)


def test_total_moved_three_against_the_under_is_vetoed():
    v = evaluate_leg(leg(opening_total=217.5, current_total=220.5))
    assert "total_moved_against" in codes(v.vetoes)


def test_total_moved_three_against_the_over_is_vetoed():
    v = evaluate_leg(leg(side="over", pick="Over 214.5", line=214.5, opening_total=217.5, current_total=214.5))
    assert "total_moved_against" in codes(v.vetoes)


def test_small_or_favourable_total_moves_are_not_vetoed():
    assert not evaluate_leg(leg(opening_total=218.5, current_total=220.5)).vetoes   # 2 pts: noise
    assert not evaluate_leg(leg(opening_total=224.5, current_total=220.5)).vetoes   # moved toward the Under


def test_period_handicap_on_collapsing_favourite_is_vetoed():
    v = evaluate_leg(leg(market_key="spread", side="home", line=-2.5, pick="1H B -2.5", period="1h",
                         timing_reason="fast starter", opening_home_spread=-8.5, current_home_spread=-4.5,
                         full_spread_shrink=4.0))
    assert "spread_collapse_period_handicap" in codes(v.vetoes)


def test_period_handicap_on_the_dog_is_not_vetoed_by_the_collapse():
    v = evaluate_leg(leg(market_key="spread", side="away", line=4.5, pick="1H A +4.5", period="1h",
                         timing_reason="won last game as a dog", opening_home_spread=-8.5,
                         current_home_spread=-4.5, full_spread_shrink=4.0))
    assert "spread_collapse_period_handicap" not in codes(v.vetoes)


def test_ncaa_under_in_a_20_point_mismatch_is_vetoed():
    v = evaluate_leg(leg(league_id="basketball_ncaab", current_home_spread=-21.5, injury_report_available=True))
    assert "ncaa_mismatch_under" in codes(v.vetoes)
    ok = evaluate_leg(leg(league_id="basketball_ncaab", current_home_spread=-12.5, injury_report_available=True))
    assert "ncaa_mismatch_under" not in codes(ok.vetoes)


def _football_h1_under(sample):
    return leg(sport="football", league_id="soccer_epl", period="1h", line=1.5, pick="1H Under 1.5",
               fair_prob=0.75, reference_price=1.45, timing_reason="slow starters", h1_under_sample=sample)


def test_football_first_half_under_needs_a_long_scoreless_record():
    assert "football_h1_under_no_cushion" in codes(evaluate_leg(_football_h1_under(None)).vetoes)
    assert "football_h1_under_no_cushion" in codes(evaluate_leg(_football_h1_under((5, 5))).vetoes)
    assert "football_h1_under_no_cushion" in codes(evaluate_leg(_football_h1_under((12, 8))).vetoes)
    assert "football_h1_under_no_cushion" not in codes(evaluate_leg(_football_h1_under((12, 11))).vetoes)


def test_edge_that_disappears_at_the_local_price_is_vetoed():
    # fair 0.52, best 2.00 -> +4% vs comparison; x0.95 = 1.90 -> -1.2% locally
    v = evaluate_leg(leg(fair_prob=0.52, reference_price=2.00))
    assert v.model_edge_pct == pytest.approx(4.0)
    assert v.local_edge_pct < 0
    assert "edge_gone_at_local_price" in codes(v.vetoes)


# ------------------------------------------------------------ price honesty

def test_estimated_price_is_tagged_and_never_called_a_quote():
    lp = local_reference_price(leg(reference_price=2.00), RuleConfig())
    assert lp.source == PRICE_SOURCE_ESTIMATED
    assert lp.price == pytest.approx(1.90)
    assert "Not a live SportyBet quote" in lp.note


def test_direct_local_quote_wins_over_the_haircut():
    lp = local_reference_price(leg(reference_price=2.00, direct_local_price=1.97), RuleConfig())
    assert lp.source == PRICE_SOURCE_DIRECT and lp.price == 1.97


def test_haircut_is_configurable():
    lp = local_reference_price(leg(reference_price=2.00), RuleConfig(local_haircut=0.97))
    assert lp.price == pytest.approx(1.94)


# ----------------------------------------------------------- soft warnings

def test_ncaa_unknown_injuries_warn_and_never_count_as_healthy():
    v = evaluate_leg(leg(league_id="basketball_ncaab"))
    assert "ncaa_injury_unknown" in codes(v.warnings)
    assert v.adjusted_score == pytest.approx(80.0 * 0.9)
    assert "ncaa_injury_unknown" not in codes(evaluate_leg(leg(league_id="basketball_ncaab",
                                                               injury_report_available=True)).warnings)


def test_big_ncaa_favourite_and_big_dog_warn():
    fav = evaluate_leg(leg(league_id="basketball_ncaab", market_key="spread", side="home", line=-18.5,
                           pick="B -18.5", injury_report_available=True))
    assert "ncaa_big_favourite" in codes(fav.warnings)
    dog = evaluate_leg(leg(league_id="basketball_ncaab", market_key="spread", side="away", line=18.5,
                           pick="A +18.5", injury_report_available=True))
    assert "ncaa_big_dog_blowout_risk" in codes(dog.warnings)


def test_nba_home_favourite_of_4_5_or_more_warns():
    v = evaluate_leg(leg(market_key="spread", side="home", line=-5.5, pick="B -5.5"))
    assert "nba_home_favourite" in codes(v.warnings)
    assert not evaluate_leg(leg(market_key="spread", side="home", line=-3.5, pick="B -3.5")).warnings


def test_short_handed_favourite_warns():
    v = evaluate_leg(leg(market_key="spread", side="home", line=-3.5, pick="B -3.5", current_home_spread=-3.5,
                         absent_key_players={"home": ["Star Guard"]}))
    assert "short_handed_favourite" in codes(v.warnings)


def test_period_market_without_timing_reason_is_not_core():
    v = evaluate_leg(leg(period="1h", line=110.5, pick="1H Under 110.5", projected_total=103.0))
    assert "period_no_timing_reason" in codes(v.warnings)
    assert not v.core_eligible


def test_thin_first_half_cushion_warns_and_real_cushion_passes():
    thin = evaluate_leg(leg(period="1h", side="over", line=112.5, pick="1H Over 112.5",
                            timing_reason="high pace", projected_total=114.0))
    assert "thin_period_cushion" in codes(thin.warnings) and not thin.core_eligible
    roomy = evaluate_leg(leg(period="1h", side="over", line=108.5, pick="1H Over 108.5",
                             timing_reason="high pace", projected_total=115.0))
    assert not roomy.warnings and roomy.core_eligible


def test_cba_first_quarter_over_with_cushion_is_only_downgraded():
    v = evaluate_leg(leg(league_id="basketball_cba", period="1q", side="over", line=52.5, pick="1Q Over 52.5",
                         timing_reason="both teams average 58 in Q1", projected_total=57.0))
    assert codes(v.warnings) == {"quarter_or_combo"}
    assert v.core_eligible


def test_unverified_period_cushion_warns():
    v = evaluate_leg(leg(period="1h", line=110.5, pick="1H Under 110.5", timing_reason="slow starters"))
    assert "period_cushion_unverified" in codes(v.warnings)


def test_vetoed_leg_scores_zero():
    assert evaluate_leg(leg(market_key="moneyline", side="home", line=None)).adjusted_score == 0.0


# ---------------------------------------------------------------- set rules

def test_contradictory_and_duplicate_legs_are_vetoed():
    over = leg(key="f1|total|over", side="over", pick="Over 220.5")
    under = leg()
    assert "contradictory_legs" in codes(set_hard_vetoes([over, under]))
    assert "duplicate_leg" in codes(set_hard_vetoes([under, under]))


def test_same_game_under_plus_first_half_handicap_on_short_set_is_vetoed():
    hcp = leg(key="f1|spread|home|1h", market_key="spread", side="home", line=-2.5, period="1h", pick="1H B -2.5")
    assert "same_game_under_plus_period_handicap" in codes(set_hard_vetoes([leg(), hcp]))
    filler = [leg(key=f"x{i}", fixture_id=f"x{i}") for i in range(4)]
    assert "same_game_under_plus_period_handicap" not in codes(set_hard_vetoes([leg(), hcp] + filler))


def test_six_football_legs_are_vetoed():
    legs = [leg(key=f"fb{i}", fixture_id=f"fb{i}", sport="football", league_id="soccer_epl") for i in range(6)]
    assert "football_too_many_legs" in codes(set_hard_vetoes(legs))
    assert "football_too_many_legs" not in codes(set_hard_vetoes(legs[:5]))


def test_cross_set_duplicate_same_side_and_same_family_are_vetoed():
    core = [leg(key="f1|spread|away", market_key="spread", side="away", line=6.5, pick="A +6.5")]
    dup = [leg(key="f1|spread|away", market_key="spread", side="away", line=6.5, pick="A +6.5")]
    same_side = [leg(key="f1|spread|away|1h", market_key="spread", side="away", line=4.5, period="1h", pick="1H A +4.5")]
    same_family = [leg(key="f1|spread|home", market_key="spread", side="home", line=-6.5, pick="B -6.5")]
    total_ok = [leg(key="f1|total|under")]
    assert "cross_set_duplicate" in codes(set_hard_vetoes(dup, [core]))
    assert "cross_set_same_side" in codes(set_hard_vetoes(same_side, [core]))
    assert "cross_set_same_market_family" in codes(set_hard_vetoes(same_family, [core]))
    assert not set_hard_vetoes(total_ok, [core])


def test_set_warnings_flag_high_variance_and_long_mixed_sets():
    legs = [leg(key=f"k{i}", fixture_id=f"k{i}", sport="football" if i % 2 else "basketball") for i in range(6)]
    hits = codes(set_warnings(legs, [1.9] * 6))
    assert {"high_variance", "mixed_many_legs"} <= hits
    assert not set_warnings(legs[:3], [1.9] * 3)
