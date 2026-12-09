import type { ParlayLeg } from './types';
import { supabase } from './supabase';
import { useBetStore } from '../stores/useBetStore';

/**
 * Watchlist cloud sync. Local (AsyncStorage) stays the source the UI reads; when a
 * user is signed in, the list is mirrored to one 'pending' row in user_saved_slips
 * (RLS: users manage only their own rows). Failures never block the local list.
 */
let rowId: string | null = null;
let unsubscribe: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

const legKey = (l: ParlayLeg) => l.prediction_id ?? `${l.fixture}|${l.selection}`;

export function mergeLegs(local: ParlayLeg[], remote: ParlayLeg[]): ParlayLeg[] {
  const seen = new Set(local.map(legKey));
  return [...local, ...remote.filter((l) => !seen.has(legKey(l)))];
}

const totalOdds = (legs: ParlayLeg[]) =>
  Math.round(legs.reduce((acc, l) => acc * (Number(l.odds) || 1), 1) * 1000) / 1000;

export async function pullWatchlist(userId: string): Promise<void> {
  try {
    const { data, error } = await supabase
      .from('user_saved_slips')
      .select('id, legs')
      .eq('user_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return;
    rowId = data?.id ?? null;
    const remote = (data?.legs as ParlayLeg[] | undefined) ?? [];
    const local = useBetStore.getState().slipLegs;
    const merged = mergeLegs(local, remote);
    if (merged.length !== local.length) useBetStore.setState({ slipLegs: merged });
    if (merged.length !== remote.length) await pushWatchlist(userId, merged);
  } catch (e) {
    console.warn('watchlist pull failed', e);
  }
}

export async function pushWatchlist(userId: string, legs: ParlayLeg[]): Promise<void> {
  try {
    const row = { user_id: userId, legs, total_odds: totalOdds(legs), stake_units: 1, status: 'pending' as const };
    if (rowId) {
      await supabase.from('user_saved_slips').update(row).eq('id', rowId);
    } else {
      const { data } = await supabase.from('user_saved_slips').insert(row).select('id').single();
      rowId = data?.id ?? null;
    }
  } catch (e) {
    console.warn('watchlist push failed', e);
  }
}

export function startWatchlistSync(userId: string): void {
  stopWatchlistSync();
  unsubscribe = useBetStore.subscribe((state, prev) => {
    if (state.slipLegs === prev.slipLegs) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => pushWatchlist(userId, state.slipLegs), 800);
  });
}

export function stopWatchlistSync(): void {
  if (unsubscribe) unsubscribe();
  unsubscribe = null;
  if (timer) clearTimeout(timer);
  timer = null;
  rowId = null;
}
