import { getDailySlip, isSupabaseConfigured, supabase } from './supabase';
import { AnalysisLeg, AnalysisSlate, CuratedParlay } from './types';

/**
 * Loads today's analysis sets. Order:
 * 1. The analytics backend (EXPO_PUBLIC_ANALYTICS_API_URL + /api/analysis-sets), when configured.
 * 2. The Supabase analysis_sets table (written by the ingest job; Pro-only via RLS).
 * 3. The legacy curated_parlays row, shown as a Core set with comparison prices only.
 */
const analyticsBase = (process.env.EXPO_PUBLIC_ANALYTICS_API_URL || '').replace(/\/+$/, '');

export const ESTIMATED_PRICE_NOTE =
  'Est. = estimated local price (best comparison price x haircut). It is not a live SportyBet quote; check the price on SportyBet.';

function isSlate(value: unknown): value is AnalysisSlate {
  return Boolean(value && typeof value === 'object' && 'dropped' in (value as Record<string, unknown>));
}

async function fromApi(): Promise<AnalysisSlate | null> {
  if (!analyticsBase) return null;
  try {
    const res = await fetch(analyticsBase + '/api/analysis-sets');
    if (!res.ok) return null;
    const body = await res.json();
    return isSlate(body) ? { ...body, origin: 'api' } : null;
  } catch {
    return null;
  }
}

async function fromSupabase(): Promise<AnalysisSlate | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('analysis_sets')
      .select('payload')
      .order('slate_date', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    const payload = (data as { payload: unknown }).payload;
    return isSlate(payload) ? { ...payload, origin: 'supabase' } : null;
  } catch {
    return null;
  }
}

/** The legacy daily set has comparison prices only; it is never given a local price. */
export function legacyToSlate(parlay: CuratedParlay): AnalysisSlate {
  const legs: AnalysisLeg[] = parlay.legs.map((leg, i) => ({
    prediction_id: leg.prediction_id ?? null,
    pick_key: leg.prediction_id ?? String(i),
    fixture_id: leg.fixture,
    match_title: leg.fixture,
    sport: '',
    market: '',
    period: 'full',
    pick: leg.prop,
    comparison_book: leg.bookmaker,
    comparison_price: leg.odds,
    local_reference_book: 'SportyBet',
    local_reference_price: Math.round(leg.odds * 0.95 * 1000) / 1000,
    price_source: 'estimated_haircut',
    price_note: 'Estimated from the comparison price; not a live SportyBet quote.',
    fair_probability: 0,
    model_edge_pct: parseFloat(leg.ev) || 0,
    local_edge_pct: 0,
    edge_score: leg.edge_score ?? 0,
    rule_adjusted_score: leg.edge_score ?? 0,
    warnings: [],
  }));
  const local = legs.reduce((acc, l) => acc * l.local_reference_price, 1);
  return {
    slate_date: parlay.slate_date,
    origin: 'legacy',
    core: {
      id: parlay.id,
      kind: 'core',
      title: 'Core Analysis Set',
      slate_date: parlay.slate_date,
      legs,
      leg_count: legs.length,
      combined_comparison_odds: parlay.total_sportsbook_odds,
      combined_local_reference_odds: Math.round(local * 100) / 100,
      price_source: 'estimated_haircut',
      estimated_price_legs: legs.length,
      model_probability: parlay.model_win_probability,
      model_edge_pct: parlay.combined_ev_percentage,
      badges: ['estimated_local_prices'],
      warnings: [],
      notes: parlay.summary_analysis ?? null,
    },
    high_variance: null,
    dropped: [],
  };
}

export async function getAnalysisSlate(): Promise<AnalysisSlate> {
  const api = await fromApi();
  if (api) return api;
  const stored = await fromSupabase();
  if (stored) return stored;
  return legacyToSlate(await getDailySlip());
}

export const BADGE_LABELS: Record<string, string> = {
  high_variance: 'High variance',
  mixed_many_legs: '6+ mixed legs',
  estimated_local_prices: 'Est. local prices',
};
