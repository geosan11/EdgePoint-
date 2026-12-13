import { getFixtureMarketEdge, getLagosDateString, isTodayInLagos } from './homeSelectors';
import type { MatchFixture, Prediction } from './types';

/**
 * Dashboard KPIs and chart buckets for the APIXER-style Home.
 * Every number here is derived from the fixtures/predictions the app actually loaded.
 * Nothing is invented: no user counts, sessions, win rates or live SportyBet prices.
 */

export type Timeframe = 'today' | '48h' | 'week';

export const TIMEFRAMES: { value: Timeframe; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: '48h', label: 'Next 48h' },
  { value: 'week', label: 'This week' },
];

const HOUR = 3600_000;
const WAT_OFFSET = HOUR; // Africa/Lagos is UTC+1 all year

/** Best-effort kickoff Date: ISO strings, or the sample slate's "Today/Tonight/Tomorrow, 9:30 PM WAT". */
export function kickoffDate(commenceTime: string | undefined, now: Date = new Date()): Date | null {
  if (!commenceTime) return null;
  const iso = Date.parse(commenceTime);
  if (!Number.isNaN(iso) && /\d{4}-\d{2}-\d{2}/.test(commenceTime)) return new Date(iso);
  const m = commenceTime.match(/^(today|tonight|tomorrow)[,\s]+(\d{1,2}):(\d{2})\s*(am|pm)/i);
  if (!m) return null;
  let hour = Number(m[2]) % 12;
  if (m[4].toLowerCase() === 'pm') hour += 12;
  const dayOffset = m[1].toLowerCase() === 'tomorrow' ? 1 : 0;
  const [y, mo, d] = getLagosDateString(now).split('-').map(Number);
  // midnight WAT of today's Lagos date, expressed in UTC ms
  const lagosMidnightUtc = Date.UTC(y, mo - 1, d) - WAT_OFFSET;
  return new Date(lagosMidnightUtc + dayOffset * 24 * HOUR + hour * HOUR + Number(m[3]) * 60_000);
}

export function filterByTimeframe(fixtures: MatchFixture[], tf: Timeframe, now: Date = new Date()): MatchFixture[] {
  return fixtures.filter((f) => {
    if (f.status === 'finished') return false;
    if (tf === 'today') return f.status === 'live' || isTodayInLagos(f.commenceTime, now);
    if (f.status === 'live') return true;
    const k = kickoffDate(f.commenceTime, now);
    if (!k) return tf === 'week';
    const diff = k.getTime() - now.getTime();
    const horizon = tf === '48h' ? 48 * HOUR : 7 * 24 * HOUR;
    return diff >= -3 * HOUR && diff <= horizon;
  });
}

/** Picks the shortest window that actually has fixtures, so the board never opens empty for no reason. */
export function defaultTimeframe(fixtures: MatchFixture[], now: Date = new Date()): Timeframe {
  for (const t of TIMEFRAMES) if (filterByTimeframe(fixtures, t.value, now).length > 0) return t.value;
  return 'today';
}

const MARKET_KEYS = ['moneyline', 'spread', 'total'] as const;

/** Number of books quoting a given market for this fixture. */
function booksQuoting(f: MatchFixture, key: (typeof MARKET_KEYS)[number]): number {
  return Object.values(f.bookOdds ?? {}).filter((b) => b && (b as any)[key]).length;
}

export interface DashboardMetrics {
  matchesTracked: number;
  liveMatches: number;
  valueSignals: number;
  /** Largest model edge vs the market, in percent. Estimated by the model. */
  topEdgePct: number | null;
  topEdgeLabel: string | null;
  /** Fixture markets with prices from 2+ books, i.e. something to compare. */
  marketsCompared: number;
  booksCovered: number;
  isSample: boolean;
}

export function edgeOf(f: MatchFixture, predictions: Prediction[]): number {
  const e = getFixtureMarketEdge(f, undefined, predictions).edgePct;
  return Number.isFinite(e) ? e : 0;
}

export function computeDashboardMetrics(fixtures: MatchFixture[], predictions: Prediction[]): DashboardMetrics {
  let valueSignals = 0;
  let topEdgePct: number | null = null;
  let topEdgeLabel: string | null = null;
  let marketsCompared = 0;
  const books = new Set<string>();
  for (const f of fixtures) {
    const e = edgeOf(f, predictions);
    if (e > 0) {
      valueSignals += 1;
      if (topEdgePct === null || e > topEdgePct) {
        topEdgePct = e;
        topEdgeLabel = f.homeTeam + ' v ' + f.awayTeam;
      }
    }
    for (const k of MARKET_KEYS) if (booksQuoting(f, k) >= 2) marketsCompared += 1;
    for (const [book, odds] of Object.entries(f.bookOdds ?? {})) if (odds) books.add(book);
  }
  return {
    matchesTracked: fixtures.length,
    liveMatches: fixtures.filter((f) => f.status === 'live').length,
    valueSignals,
    topEdgePct,
    topEdgeLabel,
    marketsCompared,
    booksCovered: books.size,
    isSample: fixtures.some((f) => f.dataSource !== 'live'),
  };
}

export interface ChartSlot {
  key: string;
  label: string; // short x-axis label
  title: string; // tooltip title
  signals: number;
  matches: number;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function watParts(d: Date) {
  const w = new Date(d.getTime() + WAT_OFFSET);
  return { hour: w.getUTCHours(), day: w.getUTCDay(), date: w.getUTCDate() };
}

/**
 * Value signals (fixtures with a positive model edge) grouped by kickoff window in WAT.
 * Today: six 4-hour windows. Next 48h: eight 6-hour windows. This week: one bar per day.
 */
export function edgeSignalsByKickoff(
  fixtures: MatchFixture[],
  predictions: Prediction[],
  tf: Timeframe,
  now: Date = new Date()
): ChartSlot[] {
  const slots: ChartSlot[] = [];
  const nowMs = now.getTime();
  const [y, mo, d] = getLagosDateString(now).split('-').map(Number);
  const lagosMidnight = Date.UTC(y, mo - 1, d) - WAT_OFFSET;
  const pad = (n: number) => String(n).padStart(2, '0');

  let starts: number[] = [];
  let width = 0;
  if (tf === 'today') {
    width = 4 * HOUR;
    starts = Array.from({ length: 6 }, (_, i) => lagosMidnight + i * width);
  } else if (tf === '48h') {
    width = 6 * HOUR;
    const first = lagosMidnight + Math.floor((nowMs - lagosMidnight) / width) * width;
    starts = Array.from({ length: 8 }, (_, i) => first + i * width);
  } else {
    width = 24 * HOUR;
    starts = Array.from({ length: 7 }, (_, i) => lagosMidnight + i * width);
  }
  for (const s of starts) {
    const p = watParts(new Date(s));
    const end = watParts(new Date(s + width));
    const label = tf === 'week' ? WEEKDAYS[p.day] : tf === 'today' ? pad(p.hour) + 'h' : WEEKDAYS[p.day].slice(0, 2) + ' ' + pad(p.hour);
    const title =
      tf === 'week'
        ? WEEKDAYS[p.day] + ' ' + p.date
        : WEEKDAYS[p.day] + ' ' + pad(p.hour) + ':00–' + pad(end.hour === 0 ? 24 : end.hour) + ':00 WAT';
    slots.push({ key: String(s), label, title, signals: 0, matches: 0 });
  }
  for (const f of fixtures) {
    const k = f.status === 'live' ? now : kickoffDate(f.commenceTime, now);
    if (!k) continue;
    const idx = starts.findIndex((s) => k.getTime() >= s && k.getTime() < s + width);
    if (idx < 0) continue;
    slots[idx].matches += 1;
    if (edgeOf(f, predictions) > 0) slots[idx].signals += 1;
  }
  return slots;
}
