export type BookId = 'sportybet' | 'bet9ja' | 'betking' | 'pinnacle';
export type BookStatus = 'active' | 'coming_soon' | 'disabled';

export interface BookConfig {
  id: BookId | string;
  label: string;
  status: BookStatus;
  role?: string;
}

/** Nigerian-book registry used by the sample slate (SportyBet first). */
export const BOOKS = [
  { id: 'sportybet', label: 'SportyBet', status: 'active' },
  { id: 'bet9ja', label: 'Bet9ja', status: 'coming_soon' },
  { id: 'betking', label: 'BetKing', status: 'coming_soon' },
  { id: 'pinnacle', label: 'Pinnacle', status: 'coming_soon', role: 'sharp_benchmark' },
] as const;

/** Labels for The Odds API bookmaker keys that the live ingest returns. */
export const BOOK_LABELS: Record<string, string> = {
  sportybet: 'SportyBet',
  bet9ja: 'Bet9ja',
  betking: 'BetKing',
  pinnacle: 'Pinnacle',
  betfair_ex_eu: 'Betfair Ex',
  betfair_ex_uk: 'Betfair Ex',
  matchbook: 'Matchbook',
  williamhill: 'William Hill',
  unibet_eu: 'Unibet',
  unibet_uk: 'Unibet',
  onexbet: '1xBet',
  marathonbet: 'Marathon',
  betsson: 'Betsson',
  nordicbet: 'NordicBet',
  sport888: '888sport',
  betonlineag: 'BetOnline',
  draftkings: 'DraftKings',
  fanduel: 'FanDuel',
  betmgm: 'BetMGM',
  bovada: 'Bovada',
  coolbet: 'Coolbet',
  everygame: 'Everygame',
  gtbets: 'GTbets',
  suprabets: 'Suprabets',
  tipico_de: 'Tipico',
  betclic: 'Betclic',
  winamax_fr: 'Winamax',
  skybet: 'Sky Bet',
  paddypower: 'Paddy Power',
  betvictor: 'BetVictor',
  betway: 'Betway',
};

/** Column order for live boards: the sharp anchor first, then books Nigerians know best. */
const LIVE_BOOK_PRIORITY = [
  'pinnacle',
  'onexbet',
  'betway',
  'williamhill',
  'unibet_eu',
  'marathonbet',
  'betsson',
  'sport888',
  'betfair_ex_eu',
];

export const MAX_LIVE_BOOK_COLUMNS = 6;

export function bookLabel(id?: string | null): string {
  if (!id) return 'Best price';
  return BOOK_LABELS[id] ?? id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Columns for the Odds Matrix. Live fixtures show the books that actually priced
 * the game (sharp anchor first, capped); sample fixtures show the Nigerian registry.
 */
export function getBookColumns(
  match: { dataSource?: 'sample' | 'live'; bookOdds?: Record<string, unknown> },
  max: number = MAX_LIVE_BOOK_COLUMNS
): BookConfig[] {
  const keys = Object.keys(match.bookOdds ?? {});
  if (match.dataSource !== 'live' || keys.length === 0) {
    return BOOKS.map((b) => ({ ...b }));
  }
  const rank = (k: string) => {
    const i = LIVE_BOOK_PRIORITY.indexOf(k);
    return i === -1 ? LIVE_BOOK_PRIORITY.length : i;
  };
  return [...keys]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .slice(0, max)
    .map((id) => ({
      id,
      label: bookLabel(id),
      status: 'active' as const,
      role: id === 'pinnacle' ? 'sharp_benchmark' : undefined,
    }));
}
