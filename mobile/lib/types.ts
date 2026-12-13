import { BookId } from './books';

export type Sport = 'basketball' | 'football';

export type MarketType =
  | 'player_points'
  | 'player_rebounds'
  | 'player_assists'
  | 'player_threes'
  | 'pra_combo'
  | 'match_total'
  | 'spread'
  | 'moneyline'
  | 'btts'
  | 'shots_on_target';

export type Tier = 'free' | 'pro';

export interface MatchFixture {
  id: string;
  sport: Sport;
  league: string; // display name, e.g. 'NBA', 'Premier League', 'NCAA Basketball'
  homeTeam: string;
  awayTeam: string;
  homeScore?: number;
  awayScore?: number;
  status: 'live' | 'upcoming' | 'finished';
  gameClock?: string; // e.g. "Q3 4:28" or "68'"
  commenceTime: string;
  stadium?: string;
  markets: {
    moneyline?: {
      home: number;
      away: number;
      draw?: number;
      bestBook: string;
    };
    spread?: {
      line: number;
      homeOdds: number;
      awayOdds: number;
      bestBook: string;
    };
    total?: {
      line: number;
      overOdds: number;
      underOdds: number;
      bestBook: string;
    };
  };
  /**
   * Per-book prices at the consensus line. Keys are BookIds for the sample slate
   * and The Odds API bookmaker keys (e.g. 'pinnacle', 'williamhill') for live data.
   * A spread 'line' is the AWAY team's point.
   */
  bookOdds?: Partial<Record<BookId | string, BookMarketOdds>>;
  /** ISO time of the ingest run that produced these odds (live data only). */
  oddsUpdatedAt?: string;
  dataSource?: 'sample' | 'live';
  modelEdge?: {
    market: string;
    pick: string;
    edgePct: number;
    modelProb: number;
    marketKey?: 'moneyline' | 'spread' | 'total';
    side?: 'home' | 'away' | 'over' | 'under' | 'draw';
    /** Book offering the edge price (live data), its label and price. */
    book?: string;
    bookLabel?: string;
    price?: number;
    /** Where the fair price came from: a sharp book key (e.g. 'pinnacle') or 'consensus'. */
    source?: string;
  };
}

export interface BookMarketOdds {
  moneyline?: { home: number; away: number; draw?: number };
  spread?: { line: number; homeOdds: number; awayOdds: number };
  total?: { line: number; overOdds: number; underOdds: number };
}

export interface Prediction {
  id: string;
  fixture_id: string;
  sport: Sport;
  league_id: string;
  league_name?: string;
  market_type: MarketType;
  player_name?: string;
  team_name?: string;
  match_title: string;
  selection: 'Over' | 'Under' | 'Home' | 'Away' | 'Draw' | 'Yes' | 'No';
  line?: number;
  best_bookmaker: string;
  sportsbook_odds: number;
  american_odds?: number;
  implied_probability: number;
  fair_odds: number;
  model_probability: number;
  model_projected_stat?: number;
  edge_delta?: number;
  ev_percentage: number;
  edge_score: number; // 0 - 100
  tier: Tier;
  status: 'pending' | 'won' | 'lost' | 'push' | 'void';
  commence_time: string;
  analysis_notes?: Record<string, any>;
}

export interface ParlayLeg {
  prediction_id?: string;
  fixture: string;
  prop: string;
  selection: string;
  odds: number;
  ev: string;
  bookmaker: string;
  edge_score?: number;
}

export interface CuratedParlay {
  id: string;
  title: string;
  slate_date: string;
  legs: ParlayLeg[];
  total_sportsbook_odds: number;
  total_fair_odds: number;
  model_win_probability: number;
  combined_ev_percentage: number;
  correlation_score: number;
  tier: Tier;
  status: 'pending' | 'won' | 'lost';
  summary_analysis?: string;
}

export interface LineMovement {
  id: string;
  fixture_id: string;
  match_title: string;
  sport: Sport;
  market_key: string;
  selection: string;
  opening_odds: number;
  current_odds: number;
  opening_line?: number;
  current_line?: number;
  steam_direction: 'shortening' | 'drifting' | 'line_shift';
  sharp_book: string;
  divergent_book: string;
  divergence_percentage: number;
  alert_type: 'steam_move' | 'reverse_line_movement' | 'market_arbitrage' | 'off_market_line';
  created_at: string;
}

export interface LeagueTrendInsight {
  id: string;
  sport: Sport;
  league: 'NBA' | 'Premier League';
  title: string;
  subtitle: string;
  stat: string;
  statLabel: string;
  trend: 'positive' | 'negative' | 'neutral';
  description: string;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  subscriptionTier: 'free' | 'edgepoint_pro';
  subscriptionStatus: 'free' | 'active' | 'trialing' | 'past_due' | 'canceled';
  currentPeriodEnd?: string;
  currency: 'USD' | 'NGN';
}

export interface TipsterProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  badge: 'verified_sharp' | 'pro_capper' | 'algo_model';
  bio: string;
  specialty: string;
  winRate: number;
  roiPct: number;
  unitsWon: number;
  clvPct: number;
  subscribersCount: number;
  monthlyPriceUSD: number;
  monthlyPriceNGN: number;
  recentStreak: string;
  isVerified: boolean;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorBadge: 'verified_sharp' | 'pro_capper' | 'algo_model';
  authorWinRate?: number;
  authorRoi?: number;
  createdAt: string;
  type: 'prediction' | 'news';
  league: 'NBA' | 'Premier League';
  title: string;
  content: string;
  isVip: boolean;
  predictionData?: {
    fixture: string;
    prop: string;
    selection: string;
    line?: number;
    odds: number;
    units: number;
    bookmaker: string;
    modelProb?: number;
  };
  newsCategory?: 'injury' | 'line_move' | 'tactical';
  tailCount: number;
  fadeCount: number;
  userReaction?: 'tail' | 'fade';
  commentsCount: number;
}

export interface DeepAnalytics {
  predictionId: string;
  convictionGrade: 'A+' | 'A' | 'B+' | 'B';
  hitRateL10: { hits: number; total: number; pct: number };
  l10Logs: Array<{ game: string; opponent: string; value: number; line: number; hit: boolean }>;
  projectionCushion: number;
  keyDrivers: string[];
}

export interface RecordPick {
  id: string;
  selection: string;
  market: string;
  league: string;
  posted_at: string;
  posted_odds: number;
  closing_odds?: number;
  model_probability: number;
  result: 'won' | 'lost' | 'push' | 'void' | 'pending';
}

// ---------------------------------------------------------------------------
// Analysis sets (backend rules engine v2, GET /api/analysis-sets).
// Analysis only: no stakes, units or slips.
// ---------------------------------------------------------------------------

/** 'direct' = a real local-book quote; 'estimated_haircut' = comparison price x haircut, NOT a live quote. */
export type PriceSource = 'direct' | 'estimated_haircut' | 'mixed';

export interface RuleFlag {
  code: string;
  message: string;
  severity: 'veto' | 'warning' | 'info' | string;
  multiplier?: number;
}

export interface AnalysisLeg {
  prediction_id?: string | null;
  pick_key: string;
  fixture_id: string;
  match_title: string;
  league?: string | null;
  sport: string;
  market: string;
  period: string;
  pick: string;
  line?: number | null;
  commence_time?: string | null;
  comparison_book: string;
  comparison_price: number;
  local_reference_book: string;
  local_reference_price: number;
  price_source: Exclude<PriceSource, 'mixed'>;
  price_note: string;
  fair_probability: number;
  model_edge_pct: number;
  local_edge_pct: number;
  edge_score: number;
  rule_adjusted_score: number;
  warnings: RuleFlag[];
}

export interface AnalysisSet {
  id: string;
  kind: 'core' | 'high_variance';
  title: string;
  slate_date: string;
  legs: AnalysisLeg[];
  leg_count: number;
  combined_comparison_odds: number;
  combined_local_reference_odds: number;
  price_source: PriceSource;
  estimated_price_legs: number;
  model_probability: number;
  model_edge_pct: number;
  badges: string[];
  warnings: RuleFlag[];
  notes?: string | null;
}

export interface DroppedPick {
  pick_key: string;
  pick: string;
  match_title: string;
  reasons: RuleFlag[];
}

export interface AnalysisSlate {
  slate_date: string;
  generated_at?: string;
  rules_version?: string;
  core: AnalysisSet | null;
  high_variance: AnalysisSet | null;
  dropped: DroppedPick[];
  disclaimer?: string;
  /** Where the client got it from: the backend API, the Supabase table, or the legacy daily set. */
  origin?: 'api' | 'supabase' | 'legacy';
}
