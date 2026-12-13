import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDashboardMetrics,
  edgeSignalsByKickoff,
  filterByTimeframe,
  kickoffDate,
} from '../dashboardMetrics';
import type { MatchFixture } from '../types';

const now = new Date('2026-12-13T10:00:00Z'); // 11:00 WAT, Sunday

function fx(id: string, commenceTime: string, edgePct: number, books: string[], extra: Partial<MatchFixture> = {}): MatchFixture {
  const bookOdds: Record<string, any> = {};
  for (const b of books) bookOdds[b] = { moneyline: { home: 2, away: 3 } };
  return {
    id,
    sport: 'football',
    league: 'EPL',
    homeTeam: 'Home ' + id,
    awayTeam: 'Away ' + id,
    status: 'upcoming',
    commenceTime,
    markets: {},
    bookOdds,
    dataSource: 'live',
    modelEdge: { market: 'moneyline', pick: 'Home', edgePct, modelProb: 0.5 },
    ...extra,
  };
}

describe('dashboardMetrics', () => {
  it('parses ISO and sample relative kickoff strings in WAT', () => {
    assert.equal(kickoffDate('2026-12-13T19:00:00Z', now)?.toISOString(), '2026-12-13T19:00:00.000Z');
    assert.equal(kickoffDate('Tonight, 9:30 PM WAT', now)?.toISOString(), '2026-12-13T20:30:00.000Z');
    assert.equal(kickoffDate('Tomorrow, 5:30 PM WAT', now)?.toISOString(), '2026-12-14T16:30:00.000Z');
    assert.equal(kickoffDate('someday', now), null);
  });

  it('filters by timeframe', () => {
    const list = [fx('a', '2026-12-13T19:00:00Z', 3, []), fx('b', '2026-12-14T19:00:00Z', 0, []), fx('c', '2026-12-18T19:00:00Z', 1, [])];
    assert.deepEqual(filterByTimeframe(list, 'today', now).map((f) => f.id), ['a']);
    assert.deepEqual(filterByTimeframe(list, '48h', now).map((f) => f.id), ['a', 'b']);
    assert.deepEqual(filterByTimeframe(list, 'week', now).map((f) => f.id), ['a', 'b', 'c']);
  });

  it('computes honest KPIs from loaded fixtures only', () => {
    const list = [
      fx('a', '2026-12-13T19:00:00Z', 3.2, ['pinnacle', 'bet365']),
      fx('b', '2026-12-13T20:00:00Z', 0, ['pinnacle']),
      fx('c', '2026-12-13T21:00:00Z', 5.5, ['pinnacle', 'williamhill', 'bet365']),
    ];
    const m = computeDashboardMetrics(list, []);
    assert.equal(m.matchesTracked, 3);
    assert.equal(m.valueSignals, 2);
    assert.equal(m.topEdgePct, 5.5);
    assert.equal(m.marketsCompared, 2);
    assert.equal(m.booksCovered, 3);
    assert.equal(m.isSample, false);
    const empty = computeDashboardMetrics([], []);
    assert.equal(empty.topEdgePct, null);
    assert.equal(empty.matchesTracked, 0);
  });

  it('buckets value signals by kickoff window', () => {
    const list = [fx('a', '2026-12-13T19:00:00Z', 3, []), fx('b', '2026-12-13T20:30:00Z', 0, []), fx('c', '2026-12-13T21:00:00Z', 2, [])];
    const today = edgeSignalsByKickoff(list, [], 'today', now);
    assert.equal(today.length, 6);
    const evening = today.find((s) => s.label === '20h')!; // 20:00–24:00 WAT
    assert.equal(evening.matches, 3);
    assert.equal(evening.signals, 2);
    assert.equal(edgeSignalsByKickoff(list, [], 'week', now).length, 7);
    assert.equal(edgeSignalsByKickoff(list, [], '48h', now).length, 8);
  });
});
