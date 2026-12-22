// Layout of the Erinnerung (22 Dec 2026): fills every sheet. Pure (no DOM), all lengths in mm.
//
// The poster has regions (columns on the sheets). The first one starts with the hero (head, Siegerfoto, podium), the
// text blocks go into the regions in order, the photos in justified rows. Everything has a little give: photos may be
// cropped a bit, cards may grow a bit. solve() tries the type sizes, the ways to spread blocks and photos, and takes
// the plan with the best score: large type, large photos, little cropping, and above all no empty paper.

const CROP = [0.8, 1.22];       // height of a photo row relative to its natural height
const HERO_CROP = [0.86, 1.16]; // the Siegerfoto is cropped less
const GIVE = [1, 1.05, 1.32];   // height of a card relative to its content

/** All ways to cut n photos into rows of 1 … 3: [[2, 1], [1, 2], …]. */
export function rowings(n, max = 3) {
  if (!n) return [[]];
  const out = [];
  for (let k = 1; k <= Math.min(max, n); k++) for (const rest of rowings(n - k, max)) out.push([k, ...rest]);
  return out;
}

/**
 * Heights of elastic items in a column of height H. items: [{ min, nat, max }].
 * → { hs, t, empty } or null if even the minimum doesn't fit. t < 0: below natural, t > 0: above.
 */
export function stretch(items, H) {
  const sum = k => items.reduce((s, x) => s + x[k], 0);
  const lo = sum('min'), nat = sum('nat'), hi = sum('max');
  if (lo > H + 1e-6) return null;
  if (H <= nat) {
    const u = nat > lo ? (H - lo) / (nat - lo) : 1;
    return { hs: items.map(x => x.min + u * (x.nat - x.min)), t: u - 1, empty: 0 };
  }
  const u = hi > nat ? Math.min(1, (H - nat) / (hi - nat)) : 0;
  return { hs: items.map(x => x.nat + u * (x.max - x.nat)), t: u, empty: Math.max(0, H - hi) };
}

/** Options for the photo rows of one region: [{ rows: [[photo index …] …], items }], captions included in the heights. */
function photoOptions(photos, idx, w, gap, capH) {
  return rowings(idx.length).map(cut => {
    let at = 0;
    const rows = cut.map(k => idx.slice(at, at += k));
    const items = rows.map(r => {
      const nat = (w - gap * (r.length - 1)) / r.reduce((s, i) => s + photos[i].ar, 0), c = r.some(i => photos[i].caption) ? capH : 0;
      return { min: nat * CROP[0] + c, nat: nat + c, max: nat * CROP[1] + c, photo: nat, cap: c };
    });
    return { rows, items };
  });
}

/** Options for the hero in a region of width w: photo above the podium, or beside it. */
function heroOptions(hero, w, gap) {
  const flat = (h, o) => ({ ...o, min: h * GIVE[0], nat: h * GIVE[1], max: h * GIVE[2] });
  if (!hero.ar) return [flat(hero.head + gap + hero.stack, { kind: 'none' })];
  const nat = w / hero.ar, rest = hero.head + 2 * gap + hero.stack;
  const out = [{ kind: 'stack', min: rest + nat * HERO_CROP[0], nat: rest + nat, max: rest + nat * HERO_CROP[1], photo: nat, base: rest, pw: w }];
  for (const s of hero.sides) {
    const pw = (w - gap) * s.f, n = pw / hero.ar, base = hero.head + gap;
    const min = base + Math.max(n * HERO_CROP[0], s.h), max = base + n * HERO_CROP[1];
    if (min <= max) out.push({ kind: 'side', f: s.f, min, nat: Math.max(min, base + n), max, photo: n, base, pw });
  }
  return out;
}

const typeScore = scale => 1.6 * Math.log(scale);

/**
 * @param regions [{ w, h }]
 * @param scales  type sizes to try, each with measured heights: [{ scale, gap, capH, hero: { head, stack, sides: [{ f, h }], ar }, blocks: { id: h } }]
 * @param orders  [[block id …] …] · photos [{ ar, caption }] · photoOrders [[index …] …]
 * @returns { scale, score, cols: [{ items: [{ type: 'hero'|'text'|'photos', …, top, h }], empty }] } | null
 */
export function solve({ regions, scales, orders, photos, photoOrders }) {
  const R = regions.length, area = regions[0].w * regions[0].h;
  let best = null;
  for (const S of scales.slice().sort((x, y) => y.scale - x.scale)) {
    const start = typeScore(S.scale), memo = new Map();   // memo: the best column for the same blocks and photos
    if (best && start <= best.score) break;               // everything else only lowers a score: smaller type can't win any more
    const column = (r, ids, idx) => {
      const same = r > 1 && regions[r].w === regions[1].w && regions[r].h === regions[1].h ? r % 2 : r + 2;
      const key = `${same}|${ids.join()}|${idx.join()}`;
      if (!memo.has(key)) memo.set(key, bestColumn(regions[r], r, S, ids, idx, photos, area));
      return memo.get(key);
    };
    for (const order of orders) for (const po of photoOrders) {
      // branch and bound over the columns: how many blocks and photos each one gets
      const cols = [];
      const go = (r, ti, pi, score) => {
        if (r === R) {
          const total = score - balance(cols, photos) - groupSplit(cols);
          if (total > (best?.score ?? -Infinity)) best = { scale: S.scale, score: total, cols: cols.map(c => ({ ...c })) };
          return;
        }
        const last = r === R - 1;
        for (let t = last ? order.length : ti; t <= order.length; t++) {
          const ids = order.slice(ti, t);
          if (ids.reduce((h, id) => h + S.blocks[id], 0) > regions[r].h) break;
          for (let p = last ? po.length : pi; p <= po.length; p++) {
            if (r && t === ti && p === pi) continue;       // an empty column
            const c = column(r, ids, po.slice(pi, p));
            if (!c || score + c.s <= (best?.score ?? -Infinity)) continue;
            cols[r] = c;
            go(r + 1, t, p, score + c.s);
          }
        }
        cols.length = r;
      };
      go(0, 0, 0, start);
    }
  }
  if (!best) return null;
  const S = scales.find(x => x.scale === best.scale);
  return { ...best, cols: best.cols.map(c => {
    const extra = c.items.length > 1 ? c.empty / (c.items.length - 1) : 0;   // leftover room goes between the items
    let y = 0;
    return { empty: c.empty, items: c.items.map(it => { const top = y; y += it.h + S.gap + extra; return { ...it, top }; }) };
  }) };
}

/** The group tables belong together in one column. */
const groupSplit = cols => (cols.filter(c => c.items.some(x => x.id?.startsWith('group'))).length > 1 ? 0.3 : 0);

/** The photos should be of similar size, and none as large as the Siegerfoto. */
function balance(cols, photos) {
  const size = [], hero = cols[0].items.find(x => x.type === 'hero');
  for (const c of cols) for (const it of c.items) if (it.type === 'photos') for (const j of it.idx) size.push(Math.log((it.h - it.cap) ** 2 * photos[j].ar));
  if (!size.length) return 0;
  const mean = size.reduce((a, b) => a + b, 0) / size.length, top = hero?.ph ? Math.log(hero.ph * hero.pw) : Infinity;
  return 0.35 * Math.sqrt(size.reduce((a, b) => a + (b - mean) ** 2, 0) / size.length) + 2.5 * Math.max(0, Math.max(...size) + 0.15 - top);
}

/** The best way to fill one column with these blocks and photos: { s, items, empty } | null. Scores are never above 0. */
function bestColumn({ w, h }, r, S, ids, idx, photos, area) {
  let best = null;
  for (const hero of r === 0 ? heroOptions(S.hero, w, S.gap) : [null]) {
    for (const pics of photoOptions(photos, idx, w, S.gap, S.capH)) {
      const items = [];
      if (hero) items.push({ type: 'hero', ...hero });
      ids.forEach(id => { const b = S.blocks[id]; items.push({ type: 'text', id, min: b * GIVE[0], nat: b * GIVE[1], max: b * GIVE[2] }); });
      // photos between the blocks: after the first one, on every second sheet on top
      const pos = r === 0 ? 1 : r % 2 ? 0 : Math.min(1, items.length);
      pics.items.forEach((p, i) => items.splice(Math.min(items.length, pos + 2 * i), 0, { type: 'photos', idx: pics.rows[i], ...p }));
      const fit = stretch(items, h - S.gap * (items.length - 1));
      if (!fit) continue;
      let s = -7 * fit.empty / h - 0.25 * fit.t ** 2;
      items.forEach((it, i) => {
        it.h = fit.hs[i];
        if (it.type === 'photos') {
          const hp = it.h - it.cap, c = Math.log(hp / it.photo);
          for (const j of it.idx) s += (0.5 * Math.min(0, Math.log(hp * hp * photos[j].ar / (0.26 * area))) - 1.5 * c * c) / Math.sqrt(photos.length);
        } else if (it.type === 'hero' && it.photo) {
          it.ph = it.h - it.base;
          const c = Math.log(it.ph / it.photo);
          s += 0.5 * Math.min(0, Math.log(it.pw * it.ph / (0.55 * area))) - 4 * c * c;
        }
      });
      if (!best || s > best.s) best = { s, items, empty: fit.empty };
    }
  }
  return best;
}
