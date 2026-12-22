// Souvenir print (Phase 18c, section 7): highlights of a tournament day (core/souvenir.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { souvenirFacts, deficit, dayNumbers, playerTitles, assign } from '../js/core/souvenir.js';

const side = id => ({ key: `m:${id}`, id, ids: [id] });
const res = (t, sets, winner, wo = null) => {
  const sA = sets.filter(([a, b]) => a > b).length;
  return { t, sets, winner, wo, setsA: sA, setsB: sets.length - sA };
};
const T = { id: 't', points: 11, matches: [
  { nr: 1, label: 'Gruppe A', a: side('a'), b: side('b'), result: res(1, [[11, 5], [11, 7]], 'a') },
  { nr: 2, label: 'Gruppe A', a: side('a'), b: side('c'), result: res(2, [[5, 11], [9, 11], [11, 3], [15, 13], [11, 9]], 'a') },
  { nr: 3, label: 'Gruppe A', a: side('b'), b: side('c'), result: res(3, [], 'b', 'a') },
  { nr: 4, label: 'Finale', a: side('b'), b: side('c'), result: null },
] };

test('deficit: the largest number of sets the winner was behind', () => {
  assert.equal(deficit(res(0, [[5, 11], [9, 11], [11, 3], [11, 4], [11, 9]], 'a')), 2);
  assert.equal(deficit(res(0, [[11, 5], [11, 7]], 'a')), 0);
  assert.equal(deficit(res(0, [[11, 5], [7, 11], [5, 11]], 'b')), 1);
});

test('highlights from the played matches; a w. o. never counts', () => {
  const games = [{ tournament: { id: 't', nr: 1 }, winners: ['a'], losers: ['b'] }, { tournament: { id: 'x', nr: 1 }, winners: ['c'], losers: ['a'] },
    { tournament: { id: 't', nr: 2 }, winners: ['a'], losers: ['c'] }];
  const elo = { perGame: { delta: [10, 50, 30], eW: [0.7, 0.1, 0.25] } };
  const f = souvenirFacts(T, { games, elo });
  assert.equal(f.closestSet.m.nr, 2); assert.deepEqual([f.closestSet.a, f.closestSet.b, f.closestSet.set], [15, 13, 4]);
  assert.equal(f.comeback.m.nr, 2); assert.equal(f.comeback.deficit, 2);
  assert.equal(f.longest.m.nr, 2); assert.equal(f.longest.points, 98);
  assert.equal(f.mostPoints.key, 'm:a'); assert.equal(f.mostPoints.points, 22 + 51);
  assert.equal(f.upset.m.nr, 2); assert.equal(f.upset.chance, 0.25);          // the other tournament's game is ignored
  assert.deepEqual(f.eloDay.map(x => [x.id, x.delta]), [['a', 40], ['b', -10], ['c', -30]]);
});

test('Erinnerung 2: rematch, paradox, swing, clearest set, jump, odds', () => {
  const U = { id: 'u', points: 11, winner: 'm:b', second: 'm:a', third: [], participants: ['a', 'c', 'd', 'b'].map((id, i) => ({ key: `m:${id}`, seed: i + 1 })), matches: [
    { nr: 1, label: 'Gruppe A', bestOf: 3, a: side('a'), b: side('b'), result: res(1, [[11, 9], [11, 8]], 'a') },
    { nr: 2, label: 'Gruppe A', bestOf: 3, a: side('b'), b: side('c'), result: res(2, [[11, 9], [2, 11], [11, 9]], 'a') },
    { nr: 3, label: 'Finale', bestOf: 3, a: side('a'), b: side('b'), result: res(3, [[9, 11], [12, 14]], 'b') },
  ] };
  const games = [{ tournament: { id: 'u', nr: 1 }, winners: ['a'], losers: ['b'] }, { tournament: { id: 'u', nr: 2 }, winners: ['b'], losers: ['c'] },
    { tournament: { id: 'u', nr: 3 }, winners: ['b'], losers: ['a'] }];
  const src = { games, elo: { perGame: { delta: [10, 12, 20], eW: [0.7, 0.4, 0.25] } } };
  const f = souvenirFacts(U, src);
  assert.equal(f.rematch.first.nr, 1); assert.equal(f.rematch.turned, true);
  assert.deepEqual([f.paradox.m.nr, f.paradox.won, f.paradox.lost], [2, 24, 29]);
  assert.deepEqual([f.swing.m.nr, f.swing.from, f.swing.to], [2, [11, 9], [2, 11]]);
  assert.deepEqual([f.clearest.lo, f.clearest.side], [2, 'b']);
  assert.deepEqual(f.jump, { key: 'm:b', seed: 4, place: 1 });
  assert.equal(f.odds.n, 2); assert.ok(Math.abs(f.odds.chance - 0.1) < 1e-12);
  assert.equal(f.unbeaten, null);
  assert.deepEqual(dayNumbers(U), { matches: 3, sets: 7, points: 20 + 19 + 20 + 13 + 20 + 20 + 26, deuce: 1 });
  const titles = playerTitles(U, src);
  assert.deepEqual(titles.map(t => t.key), ['m:a', 'm:c', 'm:b']);            // d never played
  assert.equal(new Set(titles.map(t => t.title)).size, 3);                     // nobody shares a title
  assert.equal(titles.find(t => t.key === 'm:b').title, 'favoritenschreck');
});

test('no title at the expense of the last one', () => {
  const L = { id: 'l', points: 11, participants: ['a', 'b', 'c'].map((id, i) => ({ key: `m:${id}`, seed: i + 1 })), matches: [
    { nr: 1, label: 'Gruppe A', bestOf: 3, a: side('a'), b: side('b'), result: res(1, [[11, 3], [11, 4]], 'a') },
    { nr: 2, label: 'Gruppe A', bestOf: 3, a: side('a'), b: side('c'), result: res(2, [[11, 9], [9, 11], [11, 9]], 'a') }] };
  assert.equal(playerTitles(L).find(t => t.key === 'm:b').title, 'olympia');
});

test('assign: the cheapest one-to-one choice', () => {
  assert.deepEqual(assign([[1, 2, 9], [1, 9, 9], [9, 9, 3]]), [1, 0, 2]);
});
