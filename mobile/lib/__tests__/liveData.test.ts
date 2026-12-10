import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getBookColumns } from '../books';
import { mapFixtureRow } from '../fixtureMapper';
import { getPrimaryOdds } from '../homeSelectors';

const row = {
  id: 'evt1',
  sport: 'basketball' as const,
  league_id: 'basketball_nba',
  league_name: 'NBA',
  home_team: 'Los Angeles Lakers',
  away_team: 'Golden State Warriors',
  commence_time: '2030-01-01T03:00:00Z',
  status: 'scheduled',
  data_source: 'live',
  markets: { total: { line: 226.5, overOdds: 2.1, underOdds: 1.95, bestBook: 'William Hill' } },
  book_odds: {
    williamhill: { total: { line: 226.5, overOdds: 2.1, underOdds: 1.8 } },
    pinnacle: { total: { line: 226.5, overOdds: 1.95, underOdds: 1.95 } },
  },
  model_edge: {
    market: 'Total', pick: 'Over 226.5', edgePct: 5, modelProb: 0.5,
    marketKey: 'total' as const, side: 'over' as const, book: 'williamhill', bookLabel: 'William Hill', price: 2.1,
  },
};

describe('Live board mapping', () => {
  it('maps a Supabase fixtures row into a live MatchFixture', () => {
    const f = mapFixtureRow(row);
    assert.equal(f.homeTeam, 'Los Angeles Lakers');
    assert.equal(f.status, 'upcoming');
    assert.equal(f.dataSource, 'live');
    assert.equal(f.league, 'NBA');
    assert.equal(f.bookOdds?.williamhill?.total?.overOdds, 2.1);
  });

  it('orders live book columns with Pinnacle first and keeps sample registry for samples', () => {
    const f = mapFixtureRow(row);
    assert.deepEqual(getBookColumns(f).map((b) => b.id), ['pinnacle', 'williamhill']);
    assert.equal(getBookColumns({ ...f, dataSource: 'sample' })[0].id, 'sportybet');
  });

  it('uses the edge book price when SportyBet does not quote the game', () => {
    const p = getPrimaryOdds(mapFixtureRow(row), 'total', 'over');
    assert.equal(p.odds, 2.1);
    assert.equal(p.label, 'William Hill');
  });
});
