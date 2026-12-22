// Erinnerung (Phase 18c, section 7, built 27 Nov, reworked 22 Dec 2026; #/aushang?turnier=<id>&erinnerung): the
// souvenir of a tournament day for the wall, A1 from four A3 sheets, A2 from two or a single A3. Colourful (the
// low-ink rule doesn't apply): head and Siegerfoto with the podium, the final set by set, the highlights and a title
// for everybody (core/souvenir.js, views/souvenir-text.js), the photos chosen above the sheets (tap to include, up to
// six), the filled group tables or the Swiss rounds, the knockout and every result.
// The Siegerfoto is chosen (or taken) right here: a tournament photo is saved for everyone (turniere.siegerfoto, by a
// management account), any other choice counts for this print.
// views/souvenir-layout.js fills the sheets; paper mechanics as in the pinboard print (print-tournament.js): each
// sheet is a window onto the poster, no block crosses a seam.
import { h, render } from '../ui/dom.js';
import * as fmt from '../ui/format.js';
import { avatar } from '../ui/avatar.js';
import { linkTo, viewHead } from './common.js';
import { pickTournament } from '../app/tournaments.js';
import { souvenirFacts, playedMatches, playerTitles, dayNumbers } from '../core/souvenir.js';
import { sideName, setLine, tournamentQr, MODE_TEXT } from './tournament-ui.js';
import { posterGeometry, marks, heading, accent, ACCENTS, GOLD, cup, svg, PX } from './print-tournament.js';
import { solve } from './souvenir-layout.js';
import { factTiles, titleText } from './souvenir-text.js';
import { openUpload, photoTitle } from './photo-ui.js';

const MAX_PHOTOS = 6, DEFAULT_PHOTOS = 4;
// chosen: photos on the poster · winner: a Siegerfoto chosen here (wins over the saved one until the page is reloaded)
const state = { format: null, orient: 'auto', chosen: new Map(), winner: new Map() };

export function mountSouvenir(el, ctx) {
  let key = null, latest = ctx;
  const update = c => {
    latest = c;
    const T = pickTournament(c.tournaments, c.params.turnier);
    const k = [c.params.turnier, c.baseModel.dataset.hash, state.format, state.orient, [...(state.chosen.get(T?.id) || [])].join(','), T && winnerPhotoId(T), c.state.photosRev].join('|');
    if (k === key) return;
    key = k;
    page(el, c, T, () => { key = null; update(latest); });
  };
  update(ctx);
  return { update, unmount() { document.getElementById('pb-page-style')?.remove(); } };
}

const winnerPhotoId = T => state.winner.get(T.id) ?? T.winnerPhoto;

/** Photos of the day: the tournament's own, then its matches' (newest first). */
function dayPhotos(ctx, T) {
  if (!ctx.photos?.on) return [];
  return [...ctx.photos.list('turnier', T.id), ...ctx.photos.all('turnier_spiel').filter(p => String(p.ref).startsWith(`${T.id}#`))];
}

function chosenFor(ctx, T) {
  if (!state.chosen.has(T.id)) state.chosen.set(T.id, new Set(dayPhotos(ctx, T).filter(p => p.id !== winnerPhotoId(T)).slice(0, DEFAULT_PHOTOS).map(p => p.id)));
  return state.chosen.get(T.id);
}

/** Choose the Siegerfoto: for this print at once, and for everyone where the app may save it. */
async function chooseWinner(ctx, T, p, redo) {
  const before = winnerPhotoId(T), chosen = state.chosen.get(T.id);
  state.winner.set(T.id, p.id);
  if (chosen?.delete(p.id) && before && dayPhotos(ctx, T).some(x => x.id === before)) chosen.add(before);   // they swap places
  redo();
  if (p.kind !== 'turnier' || !ctx.photos.canSetWinner || T.winnerPhoto === p.id) return;
  try { await ctx.actions.setWinnerPhoto(p.id, T.id); ctx.actions.notify('Siegerfoto gesetzt.'); }
  catch (e) { ctx.actions.notify(`${e?.message || 'Speichern hat nicht geklappt.'} Für diesen Ausdruck gilt das Foto trotzdem.`); }
}

function page(el, ctx, T, redo) {
  if (!T || !T.ok) {
    render(el, viewHead('Erinnerung', null, { back: true }), h('p', { class: 'empty' }, T ? T.problem : 'Dieses Turnier gibt es nicht (oder es ist noch ein Entwurf).'));
    return;
  }
  // a small tournament fills A2, a big one A1
  if (!state.format) state.format = T.matches.length > 10 ? 'a1' : 'a2';
  const photos = dayPhotos(ctx, T), chosen = chosenFor(ctx, T), winId = winnerPhotoId(T);
  const status = h('p', { class: 'muted small', 'aria-live': 'polite' }, 'Wird gesetzt …');
  const sheets = h('div', { class: 'pb-sheets' });
  const radio = (name, value, cur, text, set) => h('label', {}, h('input', { type: 'radio', name, value, checked: cur === value ? true : null, onchange: () => { set(value); redo(); } }), h('span', {}, text));
  const thumb = (p, on, label, disabled, onclick) => {
    const url = ctx.photos.url(p.id, 'thumb');
    return h('button', { type: 'button', class: 'sv-thumb' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
      'aria-label': `${label}: ${p.caption || photoTitle(ctx, p)}`, disabled: disabled || null, onclick },
    url ? h('img', { src: url, alt: '' }) : h('span', { class: 'sv-thumb-wait' }, '…'));
  };
  const upload = (label, title, done) => (ctx.photos?.canUpload ? h('button', { type: 'button', class: 'secondary small', onclick: () => openUpload(ctx, { kind: 'turnier', ref: T.id, title, done }) }, label) : null);
  const winner = photos.find(p => p.id === winId);
  const rest = photos.filter(p => p.id !== winId);
  const pick = ctx.photos?.on ? [
    T.winner ? h('section', { class: 'sv-pick sv-pick-win' },
      h('h3', {}, 'Siegerfoto'),
      h('p', { class: 'small' }, winner ? 'Steht groß oben auf dem Plakat. Zum Wechseln ein anderes Foto antippen.'
        : photos.length ? 'Noch keines gewählt. Welches Foto soll groß oben auf das Plakat?' : 'Noch keines da. Es steht groß oben auf dem Plakat.'),
      h('div', { class: 'sv-thumbs' }, photos.map(p => thumb(p, p.id === winId, 'Siegerfoto', false, () => { if (p.id !== winId) chooseWinner(ctx, T, p, redo); }))),
      upload('Siegerfoto hochladen', 'Siegerfoto', id => chooseWinner(ctx, T, { id, kind: 'turnier' }, redo)),
      winner && winner.id !== T.winnerPhoto && (winner.kind !== 'turnier' || !ctx.photos.canSetWinner) ? h('p', { class: 'muted small' }, 'Gilt nur für diesen Ausdruck: als Siegerfoto in der App speichert die Verwaltung ein Foto des Turniers.') : null) : null,
    h('section', { class: 'sv-pick' },
      h('h3', {}, 'Weitere Fotos'),
      rest.length ? h('p', { class: 'small' }, `Bis zu ${MAX_PHOTOS}, antippen zum Auswählen (${chosen.size} gewählt).`) : null,
      h('div', { class: 'sv-thumbs' }, rest.map(p => {
        const on = chosen.has(p.id);
        return thumb(p, on, 'Auf dem Plakat', !on && chosen.size >= MAX_PHOTOS, () => { if (on) chosen.delete(p.id); else if (chosen.size < MAX_PHOTOS) chosen.add(p.id); redo(); });
      })),
      upload('Foto hinzufügen', null, id => { if (chosen.size < MAX_PHOTOS) chosen.add(id); redo(); }))] : null;
  render(el,
    h('div', { class: 'pb-intro' },
      h('p', {}, h('a', { class: 'inline-link', ...linkTo(ctx, 'turnier', { id: T.id }) }, `‹ ${T.name}`)),
      h('h2', {}, 'Erinnerung zum Ausdrucken'),
      T.status !== 'beendet' ? h('p', { class: 'small' }, 'Das Turnier läuft noch: gedruckt wird der Stand von jetzt.') : null,
      pick,
      h('div', { class: 'pb-tools' },
        h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Größe' }, [['a1', 'A1 (4 Blätter)'], ['a2', 'A2 (2 Blätter)'], ['a3', 'A3 (1 Blatt)']].map(([v, t]) => radio('sv-format', v, state.format, t, x => { state.format = x; }))),
        h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Format' }, [['auto', 'Automatisch'], ['hoch', 'Hochformat'], ['quer', 'Querformat']].map(([v, t]) => radio('sv-orient', v, state.orient, t, x => { state.orient = x; }))),
        h('button', { type: 'button', onclick: () => window.print() }, 'Drucken')),
      h('p', { class: 'small' }, `Auf A3 drucken, mit „Tatsächliche Größe“ / 100 %, Ränder „Keine“, „Hintergrundgrafiken“ an.${state.format === 'a3' ? '' : ' Dann an den gestrichelten Linien abschneiden und auf den Klebestreifen des Nachbarblatts kleben.'}`),
      status),
    sheets);
  const measure = h('div', { class: 'pb-measure' });
  document.body.append(measure);
  const finish = () => { try { layout(ctx, T, winner, [...chosen].map(id => rest.find(p => p.id === id)).filter(Boolean), sheets, measure, status); } finally { measure.remove(); } };
  (document.fonts?.ready || Promise.resolve()).then(finish, finish);
}

/** The geometries to try: A1 = 2 × 2 sheets, A2 = two A3 (portrait A2 from two landscape sheets, or the reverse), A3 = one. */
function geometries() {
  const want = o => state.orient === 'auto' || state.orient === o;
  const [hoch, quer] = { a1: [['hoch', 2, 2], ['quer', 2, 2]], a2: [['quer', 1, 2], ['hoch', 2, 1]], a3: [['hoch', 1, 1], ['quer', 1, 1]] }[state.format];
  return [want('hoch') && posterGeometry(...hoch), want('quer') && posterGeometry(...quer)].filter(Boolean);
}

/** The columns to fill: a portrait sheet is one, a landscape sheet two (the first landscape sheet stays whole for the hero, unless it is the only one). */
function columnsOf(g) {
  return g.regions.flatMap((r, i) => {
    if (r.w <= r.h || (i === 0 && g.regions.length > 1)) return [r];
    const gap = 7, w = (r.w - gap) / 2;
    return [{ ...r, w }, { ...r, x: r.x + w + gap, w }];
  });
}

const FORMATS = {
  a1: { scales: [1.9, 1.75, 1.6, 1.48, 1.37, 1.27, 1.17, 1.08, 1, 0.92, 0.85], small: [0.76, 0.68, 0.6], facts: 9 },
  a2: { scales: [1.4, 1.27, 1.17, 1.08, 1, 0.92, 0.85, 0.78, 0.72], small: [0.66, 0.6], facts: 6 },
  a3: { scales: [1, 0.92, 0.85, 0.78, 0.72, 0.66, 0.6], small: [0.55, 0.5], facts: 6 },
};
const SIDES = [0.62, 0.52, 0.42];   // share of the width for a Siegerfoto beside the podium

let lastPlan = { key: null, best: null };   // the images arrive one by one: they never change the plan

function layout(ctx, T, winner, photos, sheets, measure, status) {
  const F = FORMATS[state.format], data = dayData(ctx, T, F.facts);
  const geos = geometries();
  // readable type first: then without the list of all results, then with fewer photos, then with small type
  const tries = [];
  for (let n = photos.length; n >= 0; n -= 1) tries.push({ n, full: true, scales: F.scales }, { n, full: false, scales: F.scales });
  tries.push({ n: Math.min(2, photos.length), full: true, scales: F.small }, { n: 0, full: false, scales: F.small });
  const memo = new Map();
  const planKey = [T.id, ctx.baseModel.dataset.hash, state.format, state.orient, winner?.id, photos.map(p => p.id), !!ctx.photos?.faces].join('|');
  let best = lastPlan.key === planKey ? lastPlan.best : null;
  if (!best) for (const t of tries) {
    for (const g of geos) {
      const cols = columnsOf(g), width = Math.min(...cols.map(c => c.w));
      const sizes = t.scales.map(scale => {
        const k = `${g.orient}|${width}|${scale}`;
        if (!memo.has(k)) memo.set(k, measureAll(ctx, T, data, winner, cols[0].w, width, scale, measure));
        return memo.get(k);
      });
      const shots = photos.slice(0, t.n).map(p => ({ ar: ratio(p), caption: !!photoCaption(ctx, T, p) }));
      const ids = shots.map((_, i) => i), byShape = ids.slice().sort((x, y) => shots[x].ar - shots[y].ar);
      const mixed = byShape.map((_, i) => (i % 2 ? byShape[byShape.length - 1 - (i >> 1)] : byShape[i >> 1]));
      const plan = solve({ regions: cols, scales: sizes, orders: ordersFor(data, t.full), photos: shots, photoOrders: shots.length > 2 ? [ids, mixed] : [ids] });
      if (plan && (!best || plan.score > best.plan.score)) best = { plan, g, cols, ...t };
    }
    if (best) break;
  }
  if (!best) { status.textContent = 'Zu viel für dieses Format: bitte ein größeres nehmen.'; return; }
  lastPlan = { key: planKey, best };
  const { plan, g, cols, n, full } = best;
  const px = { data, winner, photos };
  const regions = plan.cols.map((c, i) => h('div', { class: 'pb-region', style: `left:${cols[i].x}mm;top:${cols[i].y}mm;width:${cols[i].w}mm;height:${cols[i].h}mm` },
    c.items.map(it => { const x = itemEl(ctx, T, px, it, cols[i].w, plan.scale); x.style.position = 'absolute'; x.style.top = `${it.top}mm`; x.style.height = `${it.h}mm`; x.style.width = '100%'; return x; })));
  let style = document.getElementById('pb-page-style');
  if (!style) { style = document.createElement('style'); style.id = 'pb-page-style'; document.head.append(style); }
  style.textContent = `@page { size: A3 ${g.orient === 'hoch' ? 'portrait' : 'landscape'}; margin: 0; }`;
  const avail = Math.max(300, (sheets.parentElement?.clientWidth || 390) - 10);
  const k = Math.min(1, (avail / g.cols) / (g.sw / PX));
  render(sheets, g.sheets.map(s => {
    // each sheet gets only its own columns (a whole poster in every window made Chrome shrink a print once)
    const own = regions.filter((_, i) => cols[i].x >= s.x && cols[i].x < s.x + g.sx && cols[i].y >= s.y && cols[i].y < s.y + g.sy);
    const copy = h('div', { class: 'pb-poster sv-poster', style: `position:absolute;left:${-s.x}mm;top:${-s.y}mm;width:${g.W}mm;height:${g.H}mm;font-size:${4 * plan.scale}mm` }, own);
    const win = h('div', { class: 'pb-window sv-window', style: `width:${g.ww}mm;height:${g.wh}mm` }, copy, ...marks(g, s));
    const sheet = h('div', { class: 'pb-sheet' + (g.orient === 'quer' ? ' quer' : ''), style: `transform:scale(${k})` }, win);
    return h('div', { class: 'pb-sheetwrap', style: `width:${g.sw / PX * k}px;height:${g.sh / PX * k}px` }, sheet);
  }));
  sheets.style.gridTemplateColumns = `repeat(${g.cols}, max-content)`;
  const N = g.cols * g.rows, dropped = photos.length - n;
  status.textContent = `${state.format.toUpperCase()} ${g.W > g.H ? 'quer' : 'hoch'} aus ${N === 1 ? 'einem A3-Blatt' : `${N} A3-Blättern`} (${Math.round(g.W)} × ${Math.round(g.H)} mm)${full ? '' : ', ohne die Liste aller Ergebnisse (zu wenig Platz)'}${dropped ? `, ${dropped === 1 ? 'ein gewähltes Foto passt' : `${dropped} gewählte Fotos passen`} nicht mehr drauf` : ''}.`;
}

// ───────── content ─────────

const keyName = (ctx, T, key) => sideName(ctx, T.participants.find(p => p.key === key) || { key, name: key });
const sideOf = (T, key) => T.participants.find(p => p.key === key);
const idsOf = s => (s?.members ? s.members.map(m => m.id).filter(Boolean) : s?.id ? [s.id] : []);
const ratio = p => (p.width && p.height ? p.width / p.height : 4 / 3);
const winnerName = (ctx, m) => sideName(ctx, m[m.result.winner]);

/** The text blocks of this tournament: { id: () => element }, in a sensible order. */
function dayData(ctx, T, maxFacts) {
  const src = { games: ctx.baseModel.dataset.games, elo: ctx.baseModel.elo };
  const c = { name: key => keyName(ctx, T, key), id: id => ctx.names.get(id) ?? id, side: s => sideName(ctx, s), winner: T.winner, team: T.art === 'doppel' };
  const blocks = {}, groups = [], lists = [];
  const played = playedMatches(T), final = T.matches.find(m => m.label === 'Finale' && m.result && !m.result.wo);
  if (final) blocks.final = () => finalBlock(ctx, final);
  const tiles = factTiles(souvenirFacts(T, src), c, maxFacts);
  if (tiles.length) blocks.facts = () => factsBlock(tiles);
  const titles = playerTitles(T, src);
  if (titles.length > 1 && titles.length <= 20) blocks.titles = () => titlesBlock(ctx, T, titles, c);
  if (played.length) blocks.numbers = () => numbersBlock(T, dayNumbers(T));
  if (T.mode === 'gruppen') {
    T.tables.forEach((t, i) => { groups.push(`group${i}`); blocks[`group${i}`] = () => card(T.tables.length > 1 ? `Gruppe ${t.letter}` : 'Die Gruppe', groupTable(ctx, T, t), ACCENTS[t.group % ACCENTS.length], t.letter); });
  } else if (T.swiss) { groups.push('swiss'); blocks.swiss = () => card('Schweizer System', swissRounds(ctx, T), ACCENTS[1], 'CH'); }
  if (T.bracket.length > 1 || (T.bracket.length && !final)) { groups.push('ko'); blocks.ko = () => card('K.-o.-Runde', knockout(ctx, T), GOLD, cup()); }
  const all = played.concat(T.matches.filter(m => m.result?.wo)), per = all.length > 24 ? 16 : 24;
  for (let i = 0; i < all.length; i += per) {
    const id = `list${i}`, part = all.slice(i, i + per);
    lists.push(id);
    blocks[id] = () => card(i ? 'Alle Ergebnisse (Fortsetzung)' : 'Alle Ergebnisse', h('ol', { class: 'sv-results' }, part.map(m => resultLine(ctx, m))), ACCENTS[5], '#');
  }
  return { blocks, groups, lists };
}

/** A few good reading orders (the solver takes the one that fills the paper best). */
function ordersFor({ blocks, groups, lists }, full) {
  const L = full ? lists : [];
  return [['final', 'facts', 'titles', 'numbers', ...groups, ...L], ['facts', 'final', 'titles', ...groups, 'numbers', ...L],
    ['numbers', 'facts', 'titles', 'final', ...groups, ...L], ['final', ...groups, 'facts', 'titles', 'numbers', ...L],
    ['numbers', 'final', 'facts', ...groups, 'titles', ...L], ['facts', 'numbers', 'final', ...groups, ...L, 'titles']]
    .map(o => o.filter(id => blocks[id]));
}

/** Heights in mm of every block at one type size. */
function measureAll(ctx, T, data, winner, heroW, width, scale, measure) {
  const ids = Object.keys(data.blocks), els = ids.map(id => data.blocks[id]());
  const box = (el, w) => h('div', { style: `width:${w}mm` }, el);
  const gap = Math.max(4, 6 * Math.min(1.2, scale));
  const parts = [head(ctx, T, heroW, scale), podiumBlock(ctx, T, 'stack', heroW, scale)], ar = winner ? ratio(winner) : null;
  const sides = T.winner && ar ? SIDES.map(f => podiumBlock(ctx, T, 'side', (heroW - gap) * (1 - f), scale)) : [];
  const probe = h('div', { class: 'sv-cap' }, 'Foto');
  render(measure, h('div', { class: 'pb-poster sv-poster', style: `font-size:${4 * scale}mm` },
    parts.map(e => box(e, heroW)), sides.map((e, i) => box(e, (heroW - gap) * (1 - SIDES[i]))), box(probe, width), els.map(e => box(e, width))));
  const mm = e => (e ? e.getBoundingClientRect().height * PX : 0);
  return { scale, gap, capH: mm(probe), hero: { head: mm(parts[0]), stack: mm(parts[1]), ar: T.winner ? ar : null, sides: sides.map((e, i) => ({ f: SIDES[i], h: mm(e) })) },
    blocks: Object.fromEntries(ids.map((id, i) => [id, mm(els[i])])) };
}

function itemEl(ctx, T, { data, winner, photos }, it, w, scale) {
  const gap = Math.max(4, 6 * Math.min(1.2, scale));
  if (it.type === 'text') return h('div', { class: 'sv-item' }, data.blocks[it.id]());
  if (it.type === 'photos') {
    const sum = it.idx.reduce((s, i) => s + ratio(photos[i]), 0), room = w - gap * (it.idx.length - 1);
    return h('div', { class: 'sv-photorow', style: `gap:${gap}mm` }, it.idx.map(i => h('div', { style: `width:${(room * ratio(photos[i]) / sum).toFixed(2)}mm` }, photoFrame(ctx, photos[i], it.h - it.cap, photoCaption(ctx, T, photos[i])))));
  }
  const top = head(ctx, T, w, scale);
  if (it.kind === 'none') return h('div', { class: 'sv-hero', style: `gap:${gap}mm` }, top, podiumBlock(ctx, T, 'stack', w, scale));
  const pic = photoFrame(ctx, winner, it.ph, null);
  if (it.kind === 'stack') return h('div', { class: 'sv-hero', style: `gap:${gap}mm` }, top, pic, podiumBlock(ctx, T, 'stack', w, scale));
  return h('div', { class: 'sv-hero', style: `gap:${gap}mm` }, top,
    h('div', { class: 'sv-heroside', style: `gap:${gap}mm;height:${it.ph}mm` }, h('div', { style: `width:${it.pw}mm` }, pic), podiumBlock(ctx, T, 'side', w - gap - it.pw, scale)));
}

// ───────── the blocks ─────────

const card = (title, body, acc, badge = null, cls = '') => h('section', { class: `sv-card ${cls}`, style: accent(acc) }, title ? heading(title, badge) : null, h('div', { class: 'sv-body' }, body));

/** Confetti for the head (drawn in code); snowflakes in December and January. */
const confetti = date => {
  const month = date != null ? new Date(Date.UTC(1899, 11, 30) + Math.floor(date) * 864e5).getUTCMonth() : 5;
  const snow = month === 11 || month === 0;
  const cols = ['#F2B33D', '#F28C28', '#FFFFFF', '#8FD0B2', '#F4A6B2'];
  const parts = [];
  for (let i = 0; i < 46; i++) {
    const x = (i * 61.8) % 300, y = (i * 27.3) % 62, c = cols[i % cols.length], r = 1 + (i % 4) * 0.45;
    if (snow && i % 2) {
      const arms = [0, 60, 120].map(a => { const q = a * Math.PI / 180, dx = 1.9 * r * Math.cos(q), dy = 1.9 * r * Math.sin(q); return `M${x - dx} ${y - dy}L${x + dx} ${y + dy}`; }).join('');
      parts.push(['path', { d: arms, stroke: '#fff', 'stroke-width': 0.45, 'stroke-linecap': 'round' }]);
    } else parts.push(i % 3 ? ['rect', { x, y, width: 3, height: 1.5, rx: 0.4, fill: c, transform: `rotate(${(i * 47) % 180} ${x} ${y})` }] : ['circle', { cx: x, cy: y, r: 1.2, fill: c }]);
  }
  const el = svg('0 0 300 62', 'sv-confetti', parts);
  el.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  return el;
};

function head(ctx, T, width, scale) {
  const em = 4 * scale, qr = 8.6 * em, room = width - qr - 5 * em;
  const size = Math.min(7.5, room / (Math.max(8, T.name.length) * 0.56) / em);   // as large as the name allows
  const chips = [T.date != null ? fmt.date(T.date) : null, MODE_TEXT(T), `${T.participants.length} ${T.art === 'doppel' ? 'Teams' : 'Teilnehmer'}`];
  return h('section', { class: 'sv-head' },
    confetti(T.date),
    h('div', { class: 'sv-head-main' },
      h('h2', { style: `font-size:${size.toFixed(2)}em` }, T.name),
      h('div', { class: 'sv-head-sub' }, chips.filter(Boolean).join(' · ')),
      T.status === 'beendet' ? null : h('div', { class: 'sv-head-sub' }, `Stand ${fmt.date(ctx.now)}, ${fmt.time(ctx.now)} Uhr`)),
    h('div', { class: 'sv-head-qr' }, tournamentQr(ctx, `#/turnier?id=${encodeURIComponent(T.id)}`, T.name), h('div', { class: 'pb-qrcap' }, 'Alles in der App')));
}

/** The winner's name, the podium and the winner's way through the day. Below the Siegerfoto ('stack') or beside it ('side'). */
function podiumBlock(ctx, T, kind, width, scale) {
  if (!T.winner) return h('div');
  // the name as large as the card allows (a team beside the photo gets one line per person)
  const name = keyName(ctx, T, T.winner), lines = kind === 'side' ? name.split(' / ') : [name];
  const room = (kind === 'side' ? width : width * 0.58) / (4 * scale) - 2.4;
  const size = Math.max(1.6, Math.min(kind === 'side' ? 6 : 4.2, room / (Math.max(...lines.map(x => x.length)) * 0.6)));
  const step = (place, key, cls) => {
    const faces = idsOf(sideOf(T, key)).map(id => avatar(ctx, id, { size: 40 })).filter(Boolean);
    return h('div', { class: `sv-step ${cls}` },
      faces.length ? h('div', { class: 'sv-faces' }, faces) : null,
      h('div', { class: 'sv-step-name' }, keyName(ctx, T, key)),
      h('div', { class: 'sv-step-box' }, h('span', {}, `${place}.`)));
  };
  const third = (T.third || []).filter(Boolean);
  const podium = h('div', { class: 'sv-podium' + (third.length ? '' : ' two') },
    T.second ? step(2, T.second, 'silver') : h('div'),
    step(1, T.winner, 'gold'),
    third.length ? h('div', { class: 'sv-thirds' }, third.map(k => step(3, k, 'bronze'))) : null);
  const own = playedMatches(T).filter(m => m.a.key === T.winner || m.b.key === T.winner);
  const path = h('ol', { class: 'sv-path' }, own.map(m => {
    const me = m.a.key === T.winner ? 'a' : 'b', won = m.result.winner === me, [x, y] = me === 'a' ? [m.result.setsA, m.result.setsB] : [m.result.setsB, m.result.setsA];
    return h('li', { class: won ? 'won' : 'lost' }, h('b', {}, `${x}:${y}`), h('span', {}, `gegen ${sideName(ctx, me === 'a' ? m.b : m.a)}`), h('i', {}, m.label.replace('Spiel um ', '')));
  }));
  return h('section', { class: `sv-card sv-win ${kind}`, style: accent(GOLD) },
    h('div', { class: 'sv-win-main' }, h('div', { class: 'sv-win-t' }, cup(), T.done || T.status === 'beendet' ? 'Turniersieg' : 'In Führung'), h('div', { class: 'sv-win-name', style: `font-size:${size.toFixed(2)}em` }, lines.map((x, i) => h('div', {}, x, i < lines.length - 1 ? ' /' : ''))), podium),
    own.length ? h('div', { class: 'sv-win-path' }, h('div', { class: 'sv-win-t' }, 'Der Weg zum Titel'), path) : null);
}

/** A photo in a white frame: `height` in mm for the picture, the caption below it. */
function photoFrame(ctx, p, height, caption) {
  const url = ctx.photos.url(p.id, 'full') || ctx.photos.url(p.id, 'thumb');
  return h('figure', { class: 'sv-photo' },
    h('div', { class: 'sv-photo-frame', style: `height:${height.toFixed(2)}mm` }, url ? h('img', { src: url, alt: p.caption || '' }) : h('span', {}, 'Foto wird geladen …')),
    caption ? h('figcaption', { class: 'sv-cap' }, caption) : null);
}

function photoCaption(ctx, T, p) {
  const nr = p.kind === 'turnier_spiel' ? Number(String(p.ref).split('#')[1]) : null;
  const m = nr ? T.matches.find(x => x.nr === nr) : null;
  return [p.caption, m ? `${m.stage === 'ko' ? m.label : `Spiel ${m.nr}`}: ${sideName(ctx, m.a)} gegen ${sideName(ctx, m.b)}` : null].filter(Boolean).join(' · ') || null;
}

/** The final set by set, as a table tennis table seen from above: each side's points grow away from the net. */
function finalBlock(ctx, m) {
  const r = m.result, top = Math.max(...r.sets.flat());
  const side = (s, sets) => h('div', { class: 'sv-fin-side' + (r.winner === s ? ' won' : '') },
    h('span', { class: 'sv-faces' }, idsOf(m[s]).map(id => avatar(ctx, id, { size: 40 })).filter(Boolean)),
    h('span', { class: 'sv-fin-name' }, sideName(ctx, m[s])), h('b', {}, String(sets)));
  const bar = (v, won) => h('div', { class: 'sv-fin-bar' + (won ? ' won' : '') }, h('div', { class: 'sv-fin-fill', style: `height:${(100 * v / top).toFixed(1)}%` }, h('b', {}, String(v))));
  return h('section', { class: 'sv-card sv-final', style: accent(GOLD) },
    h('div', { class: 'sv-fin-t' }, 'Das Finale, Satz für Satz'),
    h('div', { class: 'sv-fin-grid' },
      h('div', { class: 'sv-fin-names' }, side('a', r.setsA), side('b', r.setsB)),
      h('div', { class: 'sv-table2' }, r.sets.map(([a, b], i) => h('div', { class: 'sv-fin-set' },
        bar(a, a > b), h('div', { class: 'sv-fin-net' }, h('span', {}, `Satz ${i + 1}`)), h('div', { class: 'sv-fin-down' }, bar(b, b > a)))))));
}

/** Tiles per row (at most) so that the rows come out even: 6 → 3, 8 → 4, 9 → 3. */
const perRow = (n, max) => { for (let k = max; k > 1; k--) if (n % k === 0) return k; return n < max ? n : 3; };
const TILE_ACC = [2, 4, 3, 1, 0, 5];
/** The highlights of the day as colourful tiles, some with a small drawing. */
function factsBlock(tiles) {
  const extra = t => (t.kind === 'upset' ? h('div', { class: 'sv-bar' }, h('i', { style: `width:${(100 * t.chance).toFixed(1)}%` }))
    : t.kind === 'comeback' ? h('div', { class: 'sv-dots' }, t.sets.map(won => h('i', { class: won ? 'won' : '' }))) : null);
  return card('Höhepunkte des Tages', h('div', { class: 'sv-tiles', style: `--per:${perRow(tiles.length, 4)}` }, tiles.map((t, i) => h('div', { class: 'sv-tile', style: accent(ACCENTS[TILE_ACC[i % TILE_ACC.length]]) },
    h('div', { class: 'sv-tile-t' }, t.title), h('div', { class: 'sv-tile-big' }, t.big), extra(t), h('div', { class: 'sv-tile-sub' }, t.sub)))), ACCENTS[2], '★', 'bare');
}

/** One title for everybody, each with the fact behind it. */
function titlesBlock(ctx, T, titles, c) {
  return card(c.team ? 'Für jedes Team ein Titel' : 'Für alle ein Titel', h('div', { class: 'sv-titles' + (c.team ? ' teams' : ''), style: `--per:${perRow(titles.length, 4)}` }, titles.map(t => {
    const x = titleText(t, c), faces = idsOf(sideOf(T, t.key)).map(id => avatar(ctx, id, { size: 40 })).filter(Boolean);
    return h('div', { class: 'sv-title' }, faces.length ? h('span', { class: 'sv-faces' }, faces) : null,
      h('div', {}, h('div', { class: 'sv-title-who' }, c.name(t.key)), h('div', { class: 'sv-title-name' }, x.name), h('div', { class: 'sv-title-sub' }, x.sub)));
  })), ACCENTS[3], '♛');
}

function numbersBlock(T, d) {
  const one = (v, a, b) => h('div', {}, h('b', {}, fmt.int(v)), h('span', {}, v === 1 ? a : b));
  return h('section', { class: 'sv-card sv-numbers' }, one(d.matches, 'Spiel', 'Spiele'), one(d.sets, 'Satz', 'Sätze'), one(d.points, 'Ballwechsel', 'Ballwechsel'), d.deuce ? one(d.deuce, 'Verlängerung', 'Verlängerungen') : null);
}

/** Table and results matrix in one, in the order of the places: sets against everybody, then the sums. */
function groupTable(ctx, T, t) {
  const ms = T.matches.filter(m => m.stage === 'gruppe' && m.group === t.group && m.result);
  const cell = (ki, kj) => {
    const m = ms.find(x => (x.a.key === ki && x.b.key === kj) || (x.a.key === kj && x.b.key === ki));
    if (!m) return h('td', { class: 'cell' });
    const me = m.a.key === ki ? 'a' : 'b', won = m.result.winner === me, [x, y] = me === 'a' ? [m.result.setsA, m.result.setsB] : [m.result.setsB, m.result.setsA];
    return h('td', { class: `cell ${won ? 'won' : 'lost'}` }, m.result.wo ? (won ? 'w. o.' : '–') : `${x}:${y}`);
  };
  return h('table', { class: 'sv-table' },
    h('tr', {}, h('th', {}), h('th', { class: 'name' }), t.rows.map(r => h('th', {}, `${r.place}.`)), h('th', {}, 'Siege'), h('th', {}, 'Sätze'), h('th', {}, 'Punkte')),
    t.rows.map(r => h('tr', { class: r.place <= t.advance ? 'up' : '' },
      h('td', { class: 'place' }, `${r.place}.`), h('td', { class: 'name' }, keyName(ctx, T, r.key)),
      t.rows.map(o => (o === r ? h('td', { class: 'cell self' }) : cell(r.key, o.key))),
      h('td', {}, `${r.wins}:${r.losses}`), h('td', {}, `${r.setsW}:${r.setsL}`), h('td', {}, `${r.ptsW}:${r.ptsL}`))));
}

const resultMini = (ctx, m) => {
  const r = m.result, aw = r?.winner === 'a', bw = r?.winner === 'b';
  return h('div', { class: 'sv-mini' + (m.label === 'Finale' ? ' final' : '') },
    h('div', { class: 'sv-mini-meta' }, `Spiel ${m.nr} · ${m.label}`),
    h('div', { class: 'sv-mini-side' + (aw ? ' won' : '') }, sideName(ctx, m.a), r ? h('b', {}, r.wo ? (aw ? 'w. o.' : '–') : String(r.setsA)) : null),
    h('div', { class: 'sv-mini-side' + (bw ? ' won' : '') }, sideName(ctx, m.b), r ? h('b', {}, r.wo ? (bw ? 'w. o.' : '–') : String(r.setsB)) : null),
    r && !r.wo ? h('div', { class: 'sv-mini-sets' }, setLine(r)) : null);
};

function swissRounds(ctx, T) {
  const byNr = new Map(T.matches.map(m => [m.nr, m]));
  return h('div', { class: 'sv-swiss' }, T.swiss.rounds.map(rd => h('div', {},
    h('h4', {}, `Runde ${rd.r}`),
    rd.pools.map(p => h('div', { class: 'sv-pool' }, h('b', {}, p.label), p.nrs.map(nr => resultMini(ctx, byNr.get(nr))))),
    rd.byes.length ? h('p', { class: 'pb-small' }, 'Freilos: ', rd.byes.map(k => keyName(ctx, T, k)).join(', ')) : null)));
}

function knockout(ctx, T) {
  const byNr = new Map(T.matches.map(m => [m.nr, m]));
  return h('div', { class: 'pb-ko sv-ko' }, T.bracket.map(r => h('div', { class: 'pb-ko-round' }, h('h4', {}, r.name),
    r.matches.map(nr => resultMini(ctx, byNr.get(nr))),
    r.third ? [h('h4', {}, 'Spiel um Platz 3'), resultMini(ctx, byNr.get(r.third))] : null)));
}

function resultLine(ctx, m) {
  const aw = m.result.winner === 'a';
  return h('li', {}, h('span', { class: 'sv-nr' }, String(m.nr)),
    h('span', { class: 'sv-who' }, h(aw ? 'b' : 'span', {}, sideName(ctx, m.a)), ' – ', h(aw ? 'span' : 'b', {}, sideName(ctx, m.b))),
    h('span', { class: 'sv-score' }, setLine(m.result)));
}
