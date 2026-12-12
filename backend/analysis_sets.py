"""
EdgePoint+ analysis-set builder (rules engine v2).

Builds, from rule-evaluated legs:

- Core Analysis Set: 2-5 legs, combined local reference odds <= 15.0,
  basketball first, at most one pick per fixture, full-game markets unless a
  1H/1Q leg has a written timing reason and verified cushion, no high-variance
  -only legs (sec 4.8 rules 1-3, appendix "default NBA ticket").
- High-Variance Set (optional): combined local reference odds >= 15.0, clearly
  labelled, with zero duplicate picks and zero same-side-of-same-game (or same
  market family) overlap with the Core set -- one game can only sink one set
  (sec 4.2, Q7).

No stake, unit or bankroll output exists here by design.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence

from models import AnalysisLeg, AnalysisSet, AnalysisSlate, DroppedPick, PriceSource, RuleFlag
from rules_engine import (
    PRICE_SOURCE_DIRECT,
    Candidate,
    LegVerdict,
    RuleConfig,
    combined_odds,
    set_hard_vetoes,
    set_warnings,
)


@dataclass(frozen=True)
class SetConfig:
    core_min_legs: int = 2
    core_max_legs: int = 5
    core_max_odds: float = 15.0
    core_target_low: float = 8.0
    hv_min_odds: float = 15.0
    hv_min_legs: int = 3
    hv_max_legs: int = 8
    max_dropped_listed: int = 25


def _flags(hits) -> List[RuleFlag]:
    return [RuleFlag(code=h.code, message=h.message, severity=h.severity, multiplier=h.multiplier) for h in hits]


def _leg(v: LegVerdict, line_context: Optional[Dict] = None) -> AnalysisLeg:
    c = v.candidate
    return AnalysisLeg(
        prediction_id=c.prediction_id,
        pick_key=c.key,
        fixture_id=c.fixture_id,
        match_title=c.match_title,
        league=c.league_name or c.league_id,
        sport=c.sport,
        market=c.market_key,
        period=c.period,
        pick=c.pick,
        line=c.line,
        commence_time=c.commence_time,
        comparison_book=c.reference_book,
        comparison_price=round(c.reference_price, 3),
        local_reference_book=v.local_price.book,
        local_reference_price=v.local_price.price,
        price_source=PriceSource(v.local_price.source),
        price_note=v.local_price.note,
        fair_probability=round(c.fair_prob, 4),
        model_edge_pct=v.model_edge_pct,
        local_edge_pct=v.local_edge_pct,
        edge_score=round(c.edge_score, 1),
        rule_adjusted_score=v.adjusted_score,
        warnings=_flags(v.warnings),
        line_context=line_context,
    )


def _sort_key(v: LegVerdict, basketball_first: bool):
    return ((0 if v.candidate.is_basketball else 1) if basketball_first else 0,
            -v.adjusted_score, -v.local_edge_pct, v.candidate.key)


def _greedy(
    pool: Sequence[LegVerdict],
    *,
    max_legs: int,
    max_odds: Optional[float],
    stop_at_odds: Optional[float],
    min_legs_before_stop: int,
    other_sets: Sequence[Sequence[Candidate]],
    cfg: RuleConfig,
) -> List[LegVerdict]:
    chosen: List[LegVerdict] = []
    fixtures = set()
    for v in pool:
        if len(chosen) >= max_legs:
            break
        if v.candidate.fixture_id in fixtures:
            continue
        trial = chosen + [v]
        odds = combined_odds(x.local_price.price for x in trial)
        if max_odds is not None and odds > max_odds:
            continue
        if set_hard_vetoes([x.candidate for x in trial], other_sets, cfg):
            continue
        chosen = trial
        fixtures.add(v.candidate.fixture_id)
        if stop_at_odds is not None and odds >= stop_at_odds and len(chosen) >= min_legs_before_stop:
            break
    return chosen


def _make_set(kind: str, title: str, slate_date: str, legs: List[LegVerdict], cfg: RuleConfig,
              contexts: Dict[str, Dict], notes: str) -> AnalysisSet:
    local = [v.local_price.price for v in legs]
    comparison = [v.candidate.reference_price for v in legs]
    prob = 1.0
    for v in legs:
        prob *= v.candidate.fair_prob
    combined_local = combined_odds(local)
    sources = {v.local_price.source for v in legs}
    source = PriceSource(sources.pop()) if len(sources) == 1 else PriceSource.MIXED
    estimated = sum(1 for v in legs if v.local_price.source != PRICE_SOURCE_DIRECT)
    warns = set_warnings([v.candidate for v in legs], local, cfg)
    badges = [w.code for w in warns]
    if estimated:
        badges.append("estimated_local_prices")
    return AnalysisSet(
        id=f"{kind}|{slate_date}",
        kind=kind,
        title=title,
        slate_date=slate_date,
        legs=[_leg(v, contexts.get(v.candidate.fixture_id)) for v in legs],
        leg_count=len(legs),
        combined_comparison_odds=combined_odds(comparison),
        combined_local_reference_odds=combined_local,
        price_source=source,
        estimated_price_legs=estimated,
        model_probability=round(prob, 4),
        model_edge_pct=round((prob * combined_local - 1.0) * 100.0, 2),
        badges=badges,
        warnings=_flags(warns),
        notes=notes,
    )


def build_analysis_sets(
    verdicts: Sequence[LegVerdict],
    slate_date: str,
    cfg: Optional[RuleConfig] = None,
    set_cfg: Optional[SetConfig] = None,
    line_contexts: Optional[Dict[str, Dict]] = None,
) -> AnalysisSlate:
    cfg = cfg or RuleConfig()
    set_cfg = set_cfg or SetConfig()
    contexts = line_contexts or {}

    core_pool = sorted((v for v in verdicts if v.core_eligible), key=lambda v: _sort_key(v, True))
    core_legs = _greedy(core_pool, max_legs=set_cfg.core_max_legs, max_odds=set_cfg.core_max_odds,
                        stop_at_odds=None, min_legs_before_stop=0, other_sets=(), cfg=cfg)
    core = None
    if len(core_legs) >= set_cfg.core_min_legs:
        odds = combined_odds(v.local_price.price for v in core_legs)
        note = "Full-game, rule-compliant legs from different games, ranked by rule-adjusted EdgeScore."
        if odds < set_cfg.core_target_low:
            note += (f" Combined local reference odds {odds:.2f} sit below the 8-15 band; "
                     "no weaker legs were added to reach it.")
        core = _make_set("core", "Core Analysis Set", slate_date, core_legs, cfg, contexts, note)

    core_candidates = [v.candidate for v in core_legs] if core else []
    core_keys = {c.key for c in core_candidates}
    hv_pool = sorted((v for v in verdicts if not v.vetoed and v.candidate.key not in core_keys),
                     key=lambda v: _sort_key(v, False))
    hv_legs = _greedy(hv_pool, max_legs=set_cfg.hv_max_legs, max_odds=None, stop_at_odds=set_cfg.hv_min_odds,
                      min_legs_before_stop=set_cfg.hv_min_legs, other_sets=[core_candidates] if core else [], cfg=cfg)
    high_variance = None
    if len(hv_legs) >= set_cfg.hv_min_legs and combined_odds(v.local_price.price for v in hv_legs) >= set_cfg.hv_min_odds:
        high_variance = _make_set(
            "high_variance", "High-Variance Set", slate_date, hv_legs, cfg, contexts,
            "High variance by construction (15+ combined odds won 2 of 56 in the ledger). "
            "Shares no pick and no side of any game with the Core Analysis Set.",
        )

    dropped = [
        DroppedPick(pick_key=v.candidate.key, pick=v.candidate.pick, match_title=v.candidate.match_title,
                    reasons=_flags(v.vetoes))
        for v in sorted((v for v in verdicts if v.vetoed), key=lambda v: -v.candidate.edge_score)
    ][: set_cfg.max_dropped_listed]

    return AnalysisSlate(slate_date=slate_date, core=core, high_variance=high_variance, dropped=dropped)
