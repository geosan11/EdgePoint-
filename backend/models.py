"""
EdgePoint+ Domain Models
Pydantic schemas for fixtures, odds snapshots, quantitative predictions, parlays, and line movements.
"""

from datetime import datetime
from enum import Enum
from typing import Any, Dict, List, Optional
from uuid import UUID, uuid4
from pydantic import BaseModel, Field


class Sport(str, Enum):
    BASKETBALL = "basketball"
    FOOTBALL = "football"


class LeagueId(str, Enum):
    # Basketball
    NBA = "basketball_nba"
    EUROLEAGUE = "basketball_euroleague"
    CBA = "basketball_cba"
    PBA = "basketball_pba"
    NBL = "basketball_nbl"
    # Football
    EPL = "soccer_epl"
    UCL = "soccer_uefa_champs_league"
    LA_LIGA = "soccer_spain_la_liga"


class MarketType(str, Enum):
    # Basketball Props
    PLAYER_POINTS = "player_points"
    PLAYER_REBOUNDS = "player_rebounds"
    PLAYER_ASSISTS = "player_assists"
    PRA_COMBO = "pra_combo"
    # Football & Game Markets
    MATCH_TOTAL = "match_total"
    SPREAD = "spread"
    BTTS = "btts"
    MONEYLINE = "moneyline"


class Selection(str, Enum):
    OVER = "Over"
    UNDER = "Under"
    HOME = "Home"
    AWAY = "Away"
    YES = "Yes"
    NO = "No"
    DRAW = "Draw"


class Tier(str, Enum):
    FREE = "free"
    PRO = "pro"


class PredictionStatus(str, Enum):
    PENDING = "pending"
    WON = "won"
    LOST = "lost"
    PUSH = "push"
    VOID = "void"


class Fixture(BaseModel):
    id: str
    sport: Sport
    league_id: str
    home_team: str
    away_team: str
    commence_time: datetime
    status: str = "scheduled"
    home_score: Optional[int] = None
    away_score: Optional[int] = None
    venue: Optional[str] = None
    # Board fields consumed directly by the mobile app (see supabase migration 06).
    league_name: Optional[str] = None
    markets: Optional[Dict[str, Any]] = None
    book_odds: Optional[Dict[str, Any]] = None
    model_edge: Optional[Dict[str, Any]] = None
    data_source: str = "sample"
    odds_updated_at: Optional[datetime] = None


class Outcome(BaseModel):
    name: str
    price: float  # Decimal odds (e.g. 1.91)
    point: Optional[float] = None  # Spread or Over/Under line (e.g. 24.5, -4.5)


class OddsSnapshot(BaseModel):
    id: UUID = Field(default_factory=uuid4)
    fixture_id: str
    bookmaker: str
    market_key: str
    outcomes: List[Outcome]
    captured_at: datetime = Field(default_factory=datetime.utcnow)


class ModelPrediction(BaseModel):
    id: UUID = Field(default_factory=uuid4)
    fixture_id: str
    sport: Sport
    league_id: str
    league_name: Optional[str] = None
    match_title: str
    commence_time: datetime
    market_type: MarketType
    player_name: Optional[str] = None
    team_name: Optional[str] = None
    selection: Selection
    line: Optional[float] = None
    best_bookmaker: str
    sportsbook_odds: float
    american_odds: Optional[int] = None
    implied_probability: float
    fair_odds: float
    model_probability: float
    model_projected_stat: Optional[float] = None
    edge_delta: Optional[float] = None
    ev_percentage: float
    edge_score: float = Field(ge=0.0, le=100.0)
    tier: Tier = Tier.PRO
    status: PredictionStatus = PredictionStatus.PENDING
    analysis_notes: Optional[Dict[str, Any]] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)


class ParlayLeg(BaseModel):
    prediction_id: Optional[str] = None
    fixture: str
    prop: str
    selection: str
    odds: float
    ev: str
    bookmaker: str


class CuratedParlay(BaseModel):
    id: UUID = Field(default_factory=uuid4)
    title: str = "Core Analysis Set"
    slate_date: str
    legs: List[ParlayLeg]
    total_sportsbook_odds: float
    total_fair_odds: float
    model_win_probability: float
    combined_ev_percentage: float
    correlation_score: float
    tier: Tier = Tier.PRO
    status: PredictionStatus = PredictionStatus.PENDING
    summary_analysis: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)


class LineMovement(BaseModel):
    id: UUID = Field(default_factory=uuid4)
    fixture_id: str
    sport: Sport
    match_title: str
    market_key: str
    selection: str
    opening_odds: float
    current_odds: float
    opening_line: Optional[float] = None
    current_line: Optional[float] = None
    steam_direction: Optional[str] = None
    sharp_book: str = "Pinnacle"
    divergent_book: str
    divergence_percentage: float
    alert_type: str  # 'steam_move', 'reverse_line_movement', 'off_market_line'
    created_at: datetime = Field(default_factory=datetime.utcnow)


# ---------------------------------------------------------------------------
# Analysis sets (rules engine v2). Analysis only: no stakes, units or slips.
# ---------------------------------------------------------------------------

class PriceSource(str, Enum):
    DIRECT = "direct"                      # a real quote from the local book in this data run
    ESTIMATED_HAIRCUT = "estimated_haircut"  # best comparison price x haircut; NOT a live local quote
    MIXED = "mixed"


class RuleFlag(BaseModel):
    code: str
    message: str
    severity: str
    multiplier: float = 1.0


class AnalysisLeg(BaseModel):
    prediction_id: Optional[str] = None
    pick_key: str
    fixture_id: str
    match_title: str
    league: Optional[str] = None
    sport: str
    market: str
    period: str = "full"
    pick: str
    line: Optional[float] = None
    commence_time: Optional[str] = None
    comparison_book: str
    comparison_price: float
    local_reference_book: str
    local_reference_price: float
    price_source: PriceSource
    price_note: str
    fair_probability: float
    model_edge_pct: float
    local_edge_pct: float
    edge_score: float
    rule_adjusted_score: float
    warnings: List[RuleFlag] = Field(default_factory=list)
    line_context: Optional[Dict[str, Any]] = None


class AnalysisSet(BaseModel):
    id: str
    kind: str                     # 'core' | 'high_variance'
    title: str
    slate_date: str
    legs: List[AnalysisLeg]
    leg_count: int
    combined_comparison_odds: float
    combined_local_reference_odds: float
    price_source: PriceSource
    estimated_price_legs: int
    model_probability: float
    model_edge_pct: float         # vs the combined local reference odds
    badges: List[str] = Field(default_factory=list)
    warnings: List[RuleFlag] = Field(default_factory=list)
    notes: Optional[str] = None


class DroppedPick(BaseModel):
    pick_key: str
    pick: str
    match_title: str
    reasons: List[RuleFlag]


class AnalysisSlate(BaseModel):
    slate_date: str
    generated_at: datetime = Field(default_factory=datetime.utcnow)
    rules_version: str = "rules-engine-v2"
    core: Optional[AnalysisSet] = None
    high_variance: Optional[AnalysisSet] = None
    dropped: List[DroppedPick] = Field(default_factory=list)
    disclaimer: str = (
        "EdgePoint is an analysis and odds-comparison tool. These sets compare model "
        "probabilities with market prices; they are not betting advice. Prices marked "
        "'estimated_haircut' are estimates, not live local-book quotes."
    )
