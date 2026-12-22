// Layout of the Erinnerung (views/souvenir-layout.js): full sheets, nothing overlapping, nothing lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { solve, stretch, rowings } from '../js/views/souvenir-layout.js';

const regions = Array.from({ length: 4 }, () => ({ w: 265, h: 390 }));
const scales = [1.6, 1.3, 1, 0.8].map(scale => ({ scale, gap: 6 * Math.min(1.2, scale), capH: 5 * scale,
  hero: { head: 45 * scale, stack: 70 * scale, ar: 0.75, sides: [{ f: 0.62, h: 150 * scale }, { f: 0.5, h: 130 * scale }] },
  blocks: { final: 85 * scale, facts: 130 * scale, titles: 95 * scale, numbers: 25 * scale, group0: 75 * scale, group1: 75 * scale, ko: 90 * scale, list0: 90 * scale } }));
const orders = [['final', 'facts', 'titles', 'numbers', 'group0', 'group1', 'ko', 'list0'], ['facts', 'titles', 'final', 'group0', 'group1', 'ko', 'numbers', 'list0']];

test('stretch: between min and max, the rest is empty', () => {
  const items = [{ min: 80, nat: 100, max: 120 }, { min: 50, nat: 50, max: 60 }];
  assert.equal(stretch(items, 120), null);
  assert.deepEqual(stretch(items, 140), { hs: [90, 50], t: -0.5, empty: 0 });
  assert.equal(stretch(items, 200).empty, 20);
  assert.equal(rowings(4).length, 7);
});

test('8 players, a Siegerfoto and four photos: everything on the poster, the sheets full', () => {
  const photos = [1.333, 0.75, 1.333, 0.75].map(ar => ({ ar, caption: true }));
  const p = solve({ regions, scales, orders, photos, photoOrders: [[0, 1, 2, 3]] });
  assert.ok(p.scale >= 1);
  const items = p.cols.flatMap(c => c.items);
  assert.deepEqual(items.filter(x => x.type === 'text').map(x => x.id).sort(), orders[0].slice().sort());
  assert.deepEqual(items.filter(x => x.type === 'photos').flatMap(x => x.idx).sort(), [0, 1, 2, 3]);
  const hero = items.find(x => x.type === 'hero');
  for (const c of p.cols) {
    let end = 0;
    for (const it of c.items) { assert.ok(it.top >= end - 1e-6); end = it.top + it.h; }
    assert.ok(end <= 390 + 1e-6 && end > 370, `the sheet is filled to ${end}`);
    for (const it of c.items) if (it.type === 'photos') for (const j of it.idx) assert.ok((it.h - it.cap) ** 2 * photos[j].ar < hero.pw * hero.ph, 'the Siegerfoto is the largest');
  }
});

test('too much for the paper: null', () => {
  assert.equal(solve({ regions: regions.slice(0, 1), scales, orders, photos: [], photoOrders: [[]] }), null);
});
