import type { BookMarketOdds, MatchFixture, Prediction } from './types';

/** Row shape of public.fixtures (see supabase migrations 01 + 06). */
export interface FixtureRow {
  id: string;
  sport: 'basketball' | 'football';
  league_id?: string | null;
  league_name?: string | null;
  home_team: string;
  away_team: string;
  commence_time: string;
  status?: string | null;
  home_score?: number | null;
  away_score?: number | null;
  venue?: string | null;
  markets?: MatchFixture['markets'] | null;
  book_odds?: Record<string, BookMarketOdds> | null;
  model_edge?: MatchFixture['modelEdge'] | null;
  data_source?: string | null;
  odds_updated_at?: string | null;
}

const LEAGUE_FALLBACK: Record<string, string> = {
  basketball_nba: 'NBA',
  basketball_ncaab: 'NCAA Basketball',
  basketball_euroleague: 'EuroLeague',
  soccer_epl: 'Premier League',
  soccer_spain_la_liga: 'La Liga',
  soccer_uefa_champs_league: 'UEFA Champions League',
};

function mapStatus(status?: string | null): MatchFixture['status'] {
  if (status === 'live') return 'live';
  if (status === 'finished' || status === 'canceled' || status === 'postponed') return 'finished';
  return 'upcoming';
}

/** Maps a Supabase fixtures row (snake_case + JSONB board) into the app's MatchFixture. */
export function mapFixtureRow(row: FixtureRow): MatchFixture {
  const league = row.league_name || (row.league_id ? LEAGUE_FALLBACK[row.league_id] ?? row.league_id : 'Other');
  return {
    id: row.id,
    sport: row.sport,
    league,
    homeTeam: row.home_team,
    awayTeam: row.away_team,
    homeScore: row.home_score ?? undefined,
    awayScore: row.away_score ?? undefined,
    status: mapStatus(row.status),
    commenceTime: row.commence_time,
    stadium: row.venue ?? undefined,
    markets: row.markets ?? {},
    bookOdds: row.book_odds ?? undefined,
    modelEdge: row.model_edge ?? undefined,
    dataSource: row.data_source === 'live' ? 'live' : 'sample',
    oddsUpdatedAt: row.odds_updated_at ?? undefined,
  };
}

/** Numbers come back from PostgREST NUMERIC columns as strings; normalise them. */
export function normalizePrediction(row: any): Prediction {
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? undefined : Number(v));
  return {
    ...row,
    line: num(row.line),
    sportsbook_odds: Number(row.sportsbook_odds),
    implied_probability: Number(row.implied_probability),
    fair_odds: Number(row.fair_odds),
    model_probability: Number(row.model_probability),
    model_projected_stat: num(row.model_projected_stat),
    edge_delta: num(row.edge_delta),
    ev_percentage: Number(row.ev_percentage),
    edge_score: Number(row.edge_score),
    recommended_units: Number(row.recommended_units),
    player_name: row.player_name ?? undefined,
    team_name: row.team_name ?? undefined,
  } as Prediction;
}

/** How far back the boards keep showing games that have already started. */
export const LIVE_WINDOW_HOURS = 4;

export function upcomingCutoffIso(now: Date = new Date()): string {
  return new Date(now.getTime() - LIVE_WINDOW_HOURS * 60 * 60 * 1000).toISOString();
}
