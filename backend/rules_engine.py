"""
EdgePoint+ rules engine (v2).

Turns Sanni's standing analysis rules (knowledge pack sections 4.1-4.8, plus the
Dec 9-12 learning-log lessons) into code, split in two layers:

1. HARD VETOES -- deterministic. A vetoed leg never enters an analysis set, and
   the veto reason is kept so the UI can say "dropped: 3-point move against the
   Under" instead of silently hiding it (pack section 7, Q11).
2. SOFT WARNINGS -- calibrated score multipliers. They lower a leg's
   rule-adjusted EdgeScore and are shown as badges, but never block on their own
   (pack section 7, Q1/Q2: the maths engine ranks, the rules engine gates and
   re-weights).

Pricing honesty: the local reference price for a leg is either a direct quote
from a local book (price_source="direct") or the best comparison price times a
configurable haircut (price_source="estimated_haircut", default 0.95 -- SportyBet
pays about 3-6% less than DraftKings/Pinnacle). An estimated price is never a
live SportyBet quote and is always labelled as such.

EdgePoint is an analysis and odds-comparison tool. Nothing here sizes, stakes or
places anything.

Pure functions only -- no I/O.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

PRICE_SOURCE_DIRECT = "direct"
PRICE_SOURCE_ESTIMATED = "estimated_haircut"

FULL_GAME = "full"
FIRST_HALF = "1h"
FIRST_QUARTER = "1q"
PERIODS = (FULL_GAME, FIRST_HALF, FIRST_QUARTER)

# Market families used for correlation checks. Period variants share a family
# (a 1H spread and a full-game spread on the same team are the same exposure).
FAMILY_SIDE = "side"      # moneyline / spread / handicap: home vs away (draw)
FAMILY_TOTAL = "total"    # game totals: over vs under
FAMILY_BTTS = "btts"      # yes vs no
FAMILY_PROP = "prop"      # player props: keyed by player + stat
FAMILY_COMBO = "combo"

MARKET_FAMILIES = {
    "moneyline": FAMILY_SIDE,
    "spread": FAMILY_SIDE,
    "total": FAMILY_TOTAL,
    "btts": FAMILY_BTTS,
    "prop": FAMILY_PROP,
    "combo": FAMILY_COMBO,
}

OPPOSITE_SIDES = {"over": "under", "under": "over", "home": "away", "away": "home", "yes": "no", "no": "yes"}


@dataclass(frozen=True)
class RuleConfig:
    """Thresholds. Defaults follow the knowledge pack; every one is overridable."""
    local_haircut: float = 0.95                 # sec 4.7 / Q9: SportyBet pays ~3-6% less
    min_local_edge_pct: float = 0.0             # edge must survive the haircut to enter a set
    min_leg_price: float = 1.15                 # sec 4.3: no 1.05-1.13 odds filler
    total_move_veto_pts: float = 3.0            # sec 4.4 line-move veto
    spread_collapse_veto_pts: float = 4.0       # sec 4.5: 4+ pt full-spread shrink vetoes 1H handicap
    ncaa_mismatch_spread: float = 20.0          # sec 4.3: no college Unders in 20+ mismatches
    ncaa_big_favourite_spread: float = 17.5     # Dec 9-11 log: -17.5+ favourites 20/55 ATS
    nba_home_fav_warn_spread: float = 4.5       # Dec 11 log: home favs -4.5+ went 0/3 (small sample)
    football_h1_under_max_line: float = 1.5     # sec 4.6: 1H U1.5 has no cushion
    football_h1_under_min_sample: int = 10      # "longer scoreless-1H record" required
    football_h1_under_min_hit_rate: float = 0.8
    h1_min_cushion_pts: float = 4.0             # basketball 1H total needs real room vs projection
    q1_min_cushion_pts: float = 2.5             # basketball 1Q total (CBA 1Q Overs rule)
    football_max_legs: int = 5                  # sec 4.8 rule 3: no 6+ football legs
    short_set_max_legs: int = 5                 # sec 4.2: same-game Under + 1H handicap on short sets
    high_variance_odds: float = 15.0            # sec 4.8 rule 4
    mixed_many_legs: int = 6
    # Soft multipliers (calibrated to the lessons; tune as the ledger grows)
    m_ncaa_injury_unknown: float = 0.90
    m_ncaa_big_favourite: float = 0.80
    m_ncaa_big_dog: float = 0.90
    m_nba_home_fav: float = 0.90
    m_short_handed_favourite: float = 0.80
    m_period_no_timing_reason: float = 0.85
    m_thin_period_cushion: float = 0.80
    m_period_cushion_unverified: float = 0.90
    m_quarter_or_combo: float = 0.90
    m_football_result_market: float = 0.80
    m_estimated_price: float = 1.0              # no penalty; the haircut already prices it in


@dataclass
class RuleHit:
    code: str
    message: str
    severity: str            # 'veto' | 'warning' | 'info'
    multiplier: float = 1.0

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class Candidate:
    """One analysable leg, normalised from a ModelPrediction (or built directly in tests)."""
    key: str                         # stable pick identity (prediction_key)
    fixture_id: str
    sport: str                       # 'basketball' | 'football'
    league_id: str
    match_title: str
    market_key: str                  # 'moneyline' | 'spread' | 'total' | 'btts' | 'prop' | 'combo'
    side: str                        # 'home' | 'away' | 'draw' | 'over' | 'under' | 'yes' | 'no'
    pick: str
    line: Optional[float] = None     # the side's own point (spread) or the total
    period: str = FULL_GAME
    fair_prob: float = 0.5
    reference_price: float = 1.0     # best comparison price across books
    reference_book: str = ""
    direct_local_price: Optional[float] = None   # a real local-book quote, when one exists
    local_book: str = "SportyBet"
    edge_score: float = 0.0
    prediction_id: Optional[str] = None
    player: Optional[str] = None
    league_name: Optional[str] = None
    commence_time: Optional[str] = None
    # Context (None = unknown; never treated as "healthy" / "fine")
    opening_total: Optional[float] = None
    current_total: Optional[float] = None
    opening_home_spread: Optional[float] = None
    current_home_spread: Optional[float] = None
    full_spread_shrink: Optional[float] = None
    injury_report_available: Optional[bool] = None
    absent_key_players: Dict[str, List[str]] = field(default_factory=dict)  # 'home'/'away' -> names
    timing_reason: Optional[str] = None        # why a 1H/1Q market fits (fast starter, etc.)
    projected_total: Optional[float] = None    # projection for the leg's period (totals)
    h1_under_sample: Optional[Tuple[int, int]] = None  # (games, games that stayed under)

    @property
    def family(self) -> str:
        return MARKET_FAMILIES.get(self.market_key, self.market_key)

    @property
    def is_basketball(self) -> bool:
        return self.sport == "basketball"

    @property
    def is_ncaa(self) -> bool:
        return self.league_id == "basketball_ncaab"

    @property
    def is_nba(self) -> bool:
        return self.league_id == "basketball_nba"

    @property
    def side_key(self) -> Tuple[str, str]:
        """What a blowout / shootout hits: the team side or the totals direction of one game."""
        if self.family == FAMILY_PROP:
            return (self.fixture_id, f"prop:{self.player}:{self.market_key}:{self.side}")
        return (self.fixture_id, f"{self.family}:{self.side}")

    def favourite_side(self) -> Optional[str]:
        spread = self.current_home_spread if self.current_home_spread is not None else self.opening_home_spread
        if spread is None or spread == 0:
            return None
        return "home" if spread < 0 else "away"

    def opening_favourite_side(self) -> Optional[str]:
        spread = self.opening_home_spread if self.opening_home_spread is not None else self.current_home_spread
        if spread is None or spread == 0:
            return None
        return "home" if spread < 0 else "away"


@dataclass
class LocalPrice:
    price: float
    source: str          # PRICE_SOURCE_DIRECT | PRICE_SOURCE_ESTIMATED
    book: str
    note: str


def local_reference_price(c: Candidate, cfg: RuleConfig) -> LocalPrice:
    """A direct local quote when there is one; otherwise an explicitly estimated haircut price."""
    if c.direct_local_price and c.direct_local_price > 1.0:
        return LocalPrice(round(c.direct_local_price, 3), PRICE_SOURCE_DIRECT, c.local_book,
                          f"Quoted by {c.local_book} in this data run.")
    est = max(1.0, round(c.reference_price * cfg.local_haircut, 3))
    return LocalPrice(est, PRICE_SOURCE_ESTIMATED, c.local_book,
                      f"Estimated: best comparison price {c.reference_price:.2f} x {cfg.local_haircut:.2f} haircut. "
                      f"Not a live {c.local_book} quote; check the price on {c.local_book}.")


def edge_pct(prob: float, price: float) -> float:
    return round((prob * price - 1.0) * 100.0, 2)


@dataclass
class LegVerdict:
    candidate: Candidate
    vetoes: List[RuleHit]
    warnings: List[RuleHit]
    local_price: LocalPrice
    model_edge_pct: float          # vs the best comparison price
    local_edge_pct: float          # vs the local reference price (direct or estimated)
    multiplier: float
    adjusted_score: float

    @property
    def vetoed(self) -> bool:
        return bool(self.vetoes)

    @property
    def high_variance_only(self) -> bool:
        return any(w.code in HIGH_VARIANCE_ONLY_CODES for w in self.warnings)

    @property
    def core_eligible(self) -> bool:
        return not self.vetoed and not any(w.code in CORE_EXCLUDED_CODES for w in self.warnings)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "pick_key": self.candidate.key,
            "price_source": self.local_price.source,
            "local_reference_price": self.local_price.price,
            "local_reference_book": self.local_price.book,
            "price_note": self.local_price.note,
            "model_edge_pct": self.model_edge_pct,
            "local_edge_pct": self.local_edge_pct,
            "rule_multiplier": round(self.multiplier, 4),
            "rule_adjusted_score": self.adjusted_score,
            "hard_vetoes": [v.to_dict() for v in self.vetoes],
            "warnings": [w.to_dict() for w in self.warnings],
        }


# Warnings that keep a leg out of the Core Analysis Set but allow the High-Variance Set.
HIGH_VARIANCE_ONLY_CODES = {"football_result_market"}
# Warnings that keep a leg out of the Core set (it may still appear in High-Variance).
CORE_EXCLUDED_CODES = HIGH_VARIANCE_ONLY_CODES | {"period_no_timing_reason", "thin_period_cushion"}


def _veto(code: str, message: str) -> RuleHit:
    return RuleHit(code, message, "veto", 0.0)


def _warn(code: str, message: str, multiplier: float) -> RuleHit:
    return RuleHit(code, message, "warning", multiplier)


def leg_hard_vetoes(c: Candidate, cfg: RuleConfig, local: LocalPrice) -> List[RuleHit]:
    out: List[RuleHit] = []

    # 1. No moneylines (sec 4.3). Football draws are handled as a high-variance-only warning.
    if c.market_key == "moneyline" and not (c.sport == "football" and c.side == "draw"):
        out.append(_veto("moneyline", "Moneylines are excluded; use a handicap with a half-point cushion."))

    # 2. Basketball -1.5 (or shorter) is a straight win at a slightly better price.
    if c.is_basketball and c.market_key == "spread" and c.line is not None and -1.5 <= c.line <= 0:
        out.append(_veto("basketball_short_favourite_line",
                         f"{c.pick}: a -1.5 (or shorter) basketball line is effectively a moneyline."))

    # 3. Odds filler.
    if local.price < cfg.min_leg_price:
        out.append(_veto("low_odds_filler",
                         f"Local reference price {local.price:.2f} is below {cfg.min_leg_price:.2f}; it adds risk, not value."))

    # 4. Totals that already moved 3+ points against the intended side (sec 4.4).
    if c.market_key == "total" and c.period == FULL_GAME and c.opening_total is not None and c.current_total is not None:
        move = c.current_total - c.opening_total
        against = move if c.side == "under" else -move
        if against >= cfg.total_move_veto_pts:
            out.append(_veto("total_moved_against",
                             f"Total moved {c.opening_total:g} -> {c.current_total:g} ({against:+g} against the {c.side.title()})."))

    # 5. 1H handicap after a 4+ point full-spread collapse, on the side the market is leaving (sec 4.5).
    if (c.is_basketball and c.market_key == "spread" and c.period in (FIRST_HALF, FIRST_QUARTER)
            and c.full_spread_shrink is not None and c.full_spread_shrink >= cfg.spread_collapse_veto_pts
            and c.side == c.opening_favourite_side()):
        out.append(_veto("spread_collapse_period_handicap",
                         f"Full-game spread shrank {c.full_spread_shrink:g} pts since open; "
                         f"no {c.period.upper()} handicap on the weakening favourite."))

    # 6. NCAA Unders in 20+ point mismatches (sec 4.3).
    if c.is_ncaa and c.market_key == "total" and c.side == "under":
        spread = c.current_home_spread if c.current_home_spread is not None else c.opening_home_spread
        if spread is not None and abs(spread) >= cfg.ncaa_mismatch_spread:
            out.append(_veto("ncaa_mismatch_under",
                             f"College Under in a {abs(spread):g}-point mismatch (garbage time, fouls, OT risk)."))

    # 7. Football 1H Under 1.5 or lower without a long scoreless-1H record (sec 4.6).
    if (c.sport == "football" and c.market_key == "total" and c.side == "under" and c.period == FIRST_HALF
            and c.line is not None and c.line <= cfg.football_h1_under_max_line):
        games, unders = c.h1_under_sample or (0, 0)
        if games < cfg.football_h1_under_min_sample or (games and unders / games < cfg.football_h1_under_min_hit_rate):
            out.append(_veto("football_h1_under_no_cushion",
                             f"1H Under {c.line:g} has no cushion; needs {cfg.football_h1_under_min_sample}+ games "
                             f"at {cfg.football_h1_under_min_hit_rate:.0%}+ (have {unders}/{games})."))

    # 8. The edge has to survive the local price (Q9).
    local_edge = edge_pct(c.fair_prob, local.price)
    if local_edge < cfg.min_local_edge_pct:
        label = "local quote" if local.source == PRICE_SOURCE_DIRECT else "estimated local reference price"
        out.append(_veto("edge_gone_at_local_price",
                         f"Model edge is {local_edge:+.1f}% at the {label} ({local.price:.2f})."))
    return out


def leg_warnings(c: Candidate, cfg: RuleConfig) -> List[RuleHit]:
    out: List[RuleHit] = []

    if c.is_ncaa and c.injury_report_available is not True:
        out.append(_warn("ncaa_injury_unknown",
                         "No NCAA injury feed for this game: availability is unknown, not healthy. Check news and last-game minutes.",
                         cfg.m_ncaa_injury_unknown))

    if c.is_basketball and c.market_key == "spread" and c.line is not None and c.period == FULL_GAME:
        if c.is_ncaa and c.line <= -cfg.ncaa_big_favourite_spread:
            out.append(_warn("ncaa_big_favourite",
                             f"Laying {c.line:g}: NCAA favourites of -17.5 or more covered 20 of 55 in the Dec logs.",
                             cfg.m_ncaa_big_favourite))
        if c.is_ncaa and c.line >= cfg.ncaa_big_favourite_spread:
            out.append(_warn("ncaa_big_dog_blowout_risk",
                             f"+{c.line:g} dog: a much better team can still run it up; don't take the cushion on the trend alone.",
                             cfg.m_ncaa_big_dog))
        if c.is_nba and c.side == "home" and c.line <= -cfg.nba_home_fav_warn_spread:
            out.append(_warn("nba_home_favourite",
                             f"NBA home favourite at {c.line:g} (Dec 10: home favourites of -4.5+ went 0/3; small sample).",
                             cfg.m_nba_home_fav))

    fav = c.favourite_side()
    if c.is_basketball and c.family == FAMILY_SIDE and fav and c.side == fav and c.absent_key_players.get(fav):
        names = ", ".join(c.absent_key_players[fav])
        out.append(_warn("short_handed_favourite",
                         f"Backing a favourite missing key players ({names}); favourites with absences have been traps.",
                         cfg.m_short_handed_favourite))

    if c.period in (FIRST_HALF, FIRST_QUARTER):
        if not c.timing_reason:
            out.append(_warn("period_no_timing_reason",
                             f"{c.period.upper()} market without a written timing reason (fast starter, previous win as a dog, "
                             f"high-pace 1H Over). Default is full-game.", cfg.m_period_no_timing_reason))
        if c.is_basketball and c.market_key == "total" and c.line is not None:
            need = cfg.q1_min_cushion_pts if c.period == FIRST_QUARTER else cfg.h1_min_cushion_pts
            if c.projected_total is None:
                out.append(_warn("period_cushion_unverified",
                                 f"No {c.period.upper()} scoring projection; cushion vs {c.line:g} is unverified.",
                                 cfg.m_period_cushion_unverified))
            else:
                cushion = (c.projected_total - c.line) if c.side == "over" else (c.line - c.projected_total)
                if cushion < need:
                    out.append(_warn("thin_period_cushion",
                                     f"{c.period.upper()} {c.side.title()} {c.line:g} vs projection {c.projected_total:g}: "
                                     f"{cushion:+.1f} pts of room (want {need:g}+).", cfg.m_thin_period_cushion))

    if c.period == FIRST_QUARTER or c.market_key == "combo":
        out.append(_warn("quarter_or_combo", "Quarter and combo markets carry more variance; downgraded.",
                         cfg.m_quarter_or_combo))

    if c.sport == "football" and c.market_key == "moneyline" and c.side == "draw":
        out.append(_warn("football_result_market", "Draw markets are high-variance only, never a core leg.",
                         cfg.m_football_result_market))
    return out


def evaluate_leg(c: Candidate, cfg: Optional[RuleConfig] = None) -> LegVerdict:
    cfg = cfg or RuleConfig()
    local = local_reference_price(c, cfg)
    vetoes = leg_hard_vetoes(c, cfg, local)
    warnings = leg_warnings(c, cfg)
    mult = 1.0
    for w in warnings:
        mult *= w.multiplier
    if local.source == PRICE_SOURCE_ESTIMATED:
        mult *= cfg.m_estimated_price
    adjusted = 0.0 if vetoes else round(max(0.0, min(100.0, c.edge_score * mult)), 1)
    return LegVerdict(
        candidate=c,
        vetoes=vetoes,
        warnings=warnings,
        local_price=local,
        model_edge_pct=edge_pct(c.fair_prob, c.reference_price),
        local_edge_pct=edge_pct(c.fair_prob, local.price),
        multiplier=mult,
        adjusted_score=adjusted,
    )


# ---------------------------------------------------------------------------
# Set-level (portfolio) rules
# ---------------------------------------------------------------------------

def combined_odds(prices: Iterable[float]) -> float:
    total = 1.0
    for p in prices:
        total *= p
    return round(total, 3)


def set_hard_vetoes(
    legs: Sequence[Candidate],
    other_sets: Sequence[Sequence[Candidate]] = (),
    cfg: Optional[RuleConfig] = None,
) -> List[RuleHit]:
    """Vetoes that only exist at the set level, plus cross-set correlation (sec 4.2, Q7)."""
    cfg = cfg or RuleConfig()
    out: List[RuleHit] = []

    # Contradictory or duplicated legs inside one set.
    seen: Dict[Tuple[str, str, str], Candidate] = {}
    keys = set()
    for leg in legs:
        if leg.key in keys:
            out.append(_veto("duplicate_leg", f"{leg.pick} appears twice."))
        keys.add(leg.key)
        family_key = (leg.fixture_id, leg.family, leg.player or "")
        prior = seen.get(family_key)
        if prior and leg.family != FAMILY_PROP and OPPOSITE_SIDES.get(prior.side) == leg.side:
            out.append(_veto("contradictory_legs", f"{prior.pick} and {leg.pick} take opposite sides of {leg.match_title}."))
        seen.setdefault(family_key, leg)

    # Same-game Under + 1H handicap on short sets.
    if len(legs) <= cfg.short_set_max_legs:
        by_fixture: Dict[str, List[Candidate]] = {}
        for leg in legs:
            by_fixture.setdefault(leg.fixture_id, []).append(leg)
        for fixture_legs in by_fixture.values():
            has_under = any(l.market_key == "total" and l.side == "under" for l in fixture_legs)
            has_period_hcp = any(l.market_key == "spread" and l.period != FULL_GAME for l in fixture_legs)
            if has_under and has_period_hcp:
                out.append(_veto("same_game_under_plus_period_handicap",
                                 f"{fixture_legs[0].match_title}: an Under and a 1H handicap on a short set sink together."))

    # No 6+ football legs.
    football = sum(1 for l in legs if l.sport == "football")
    if football > cfg.football_max_legs:
        out.append(_veto("football_too_many_legs",
                         f"{football} football legs; 6+ leg football sets were a clear loser (ROI -94%)."))

    # Cross-set: one game can only sink one set.
    for other in other_sets:
        other_keys = {l.key for l in other}
        other_sides = {l.side_key for l in other}
        other_families = {(l.fixture_id, l.family) for l in other}
        for leg in legs:
            if leg.key in other_keys:
                out.append(_veto("cross_set_duplicate", f"{leg.pick} is already in another set."))
            elif leg.side_key in other_sides:
                out.append(_veto("cross_set_same_side",
                                 f"{leg.pick}: another set already backs the same side of {leg.match_title}."))
            elif (leg.fixture_id, leg.family) in other_families:
                out.append(_veto("cross_set_same_market_family",
                                 f"{leg.pick}: another set already has a {leg.family} pick on {leg.match_title}; "
                                 f"a second pick on the same game must be a different market that survives a blowout."))
    return out


def set_warnings(legs: Sequence[Candidate], local_prices: Sequence[float], cfg: Optional[RuleConfig] = None) -> List[RuleHit]:
    cfg = cfg or RuleConfig()
    out: List[RuleHit] = []
    odds = combined_odds(local_prices)
    if odds >= cfg.high_variance_odds:
        out.append(RuleHit("high_variance", f"Combined local reference odds {odds:.2f}: high variance; "
                           f"15+ combinations won 2 of 56 in the ledger.", "warning", 1.0))
    sports = {l.sport for l in legs}
    if len(legs) >= cfg.mixed_many_legs and len(sports) > 1:
        out.append(RuleHit("mixed_many_legs", f"{len(legs)} legs across {len(sports)} sports; long mixed sets leak value.",
                           "warning", 1.0))
    return out
