// Aushang (Phase 19, #/aushang?monat=2026-11): the monthly wall newspaper. A3 on one page, A2 from two A3 sheets,
// or A1 from four A3 sheets. A3 and A2 share one layout on the A-series ratio, drawn at A2 (420 × 594 mm) and scaled
// for A3 without reflowing. A1 packs the same sections into the four quarters (one per sheet), so nothing crosses a
// seam. Low ink, but readable from a step away (rework 1 Dec 2026): white paper, dark type, colour in type, lines,
// small marks and light tints; charts as line drawings. The facts come from core/poster.js, the sentences from
// views/poster-text.js.
//
// A2 seam: the poster has a deliberate break at its middle (between „Rangverlauf“ and the three graphs), so no text,
// row or chart is cut. The graphs take the room the lower half leaves (at least 22 em). The two halves print on A3 landscape, the lower one shifted by 8 mm (overlap) with a cut line,
// the upper one with a glue strip.
//
// Charts are drawn after the type is fitted, in units of the poster's type (10 units = 1 em), so labels keep their
// size relative to the text in every format.
import { h, render } from '../ui/dom.js';
import * as fmt from '../ui/format.js';
import { linkTo } from './common.js';
import { posterData, lastMonth, monthBounds } from '../core/poster.js';
import { MONTHS } from '../core/window.js';
import { serialToParts } from '../core/normalize.js';
import { storyText, lineText, recordTiles, lowTiles, flowText, numbersRow, riddleFacts, allTimeText, allTimeSub } from './poster-text.js';
import { badgeLabel, DEFS } from './badge-defs.js';
import { medal } from '../ui/medal.js';
import { configQr, appUrl } from '../ui/qr.js';
import { loadD3 } from '../ui/charts/d3.js';
import { forecastRows, chance, monthEndLabel } from './forecast-logic.js';
import { posterGeometry, marks, PX } from './print-tournament.js';

// The light theme's validated series palette (the poster is always light) and its marks.
export const SLOTS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const UP = '#1D7A52', DOWN = '#C2332B', MUTED = '#5F6863', LINE = '#7D8682', CONTEXT = '#A3ABA7', INK = '#1F1F1F', ORANGE = '#C2571A';
const W = 420, H = 594, M = 10, SEAM = 297, OVER = 8;                    // mm
// The lower A2 sheet shows the poster from SEAM − OVER − 6 (6 mm cut strip) to PAPER_END: the bottom of the drawn
// A2 page is not on paper at all. Everything stays ≥ 10 mm inside the paper (office printers can't print the edge).
const PAPER_END = SEAM - OVER - 6 + 297;                                   // 580
const TOP_BOX = [M, SEAM - 14], LOW_BOX = [SEAM + 8, PAPER_END - 16];     // the two halves (y from, y to)
const FOOT_Y = PAPER_END - 13;                                             // footer and the riddle's answer
const SLACK = 3;                                                           // mm kept free when fitting (print may wrap a line differently)
const BASE = 3.8;                                                          // mm, body type at A2
const FITS = [1, 0.95, 0.9, 0.86, 0.82, 0.78];                             // never smaller than 78 % (readability)

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
  for (const c of kids.flat()) if (c != null) e.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return e;
};

let format = 'a3';

/** Months that can be printed: the first month with games up to the current one, newest first. */
export function printableMonths(G, now) {
  if (!G.length) return [];
  const a = serialToParts(G[0].t), b = serialToParts(now);
  const out = [];
  for (let y = b.y, m = b.mo; y > a.y || (y === a.y && m >= a.mo); m === 1 ? (m = 12, y--) : m--) out.push({ year: y, month: m });
  return out;
}
const monthKey = x => `${x.year}-${String(x.month).padStart(2, '0')}`;
export function parseMonth(v) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(v || ''));
  return m && +m[2] >= 1 && +m[2] <= 12 ? { year: +m[1], month: +m[2] } : null;
}

export function mountPoster(el, ctx) {
  let key = null;
  const update = c => {
    const k = [c.params.monat, c.baseModel.dataset.hash, !!c.badges, !!c.forecast, format].join('|');
    if (k === key) return;
    key = k;
    page(el, c, () => { key = null; update(c); });
  };
  update(ctx);
  return { update, unmount() { document.getElementById('pp-page-style')?.remove(); } };
}

const CSS_VERSION = '2';                                                  // = --pp-css in css/app.css (.pp-sheets)
const WARN = ' Achtung: Etwas passt auch klein nicht ganz in seinen Bereich. Bitte einen anderen Monat oder ein größeres Format wählen und die Vorschau prüfen.';
const FORMATS = [['a3', 'A3'], ['a2', 'A2 aus zwei A3'], ['a1', 'A1 aus vier A3']];

function page(el, ctx, redo) {
  const base = ctx.baseModel, G = base.dataset.games;
  const months = printableMonths(G, ctx.now);
  const want = parseMonth(ctx.params.monat) || lastMonth(ctx.now);
  const label = x => `${MONTHS[x.month - 1]} ${x.year}`;
  const sel = h('select', { id: 'pp-month', 'aria-label': 'Monat', onchange: e => ctx.setParams({ monat: e.target.value }) },
    months.map(x => h('option', { value: monthKey(x), selected: monthKey(x) === monthKey(want) ? true : null }, label(x) + (monthBounds(x.year, x.month).to > ctx.now ? ' (läuft noch)' : ''))));
  const seg = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Format' }, FORMATS.map(([v, t]) =>
    h('label', {}, h('input', { type: 'radio', name: 'pp-format', value: v, checked: format === v ? true : null, onchange: () => { format = v; redo(); } }), h('span', {}, t))));
  const status = h('p', { class: 'muted small', 'aria-live': 'polite' }, 'Wird gesetzt …');
  const sheets = h('div', { class: 'pp-sheets' });
  render(el,
    h('div', { class: 'pb-intro' },
      h('p', {}, h('a', { class: 'inline-link', ...linkTo(ctx, 'ruhmeshalle') }, '‹ Ruhmeshalle')),
      h('h2', {}, 'Aushang drucken'),
      h('p', { class: 'small' }, 'Die Monatszeitung für die Platte. A3: ein Blatt. A2: zwei A3-Blätter quer. A1: vier A3-Blätter hoch. Bei mehreren Blättern den Rand mit der gestrichelten Linie abschneiden und auf den Klebestreifen des Nachbarblatts kleben. Drucken mit „Tatsächliche Größe“ / 100 %, Ränder „Keine“.'),
      h('div', { class: 'pb-tools' }, sel, seg, h('button', { type: 'button', onclick: () => window.print() }, 'Drucken')),
      status),
    sheets);
  // the poster's script and stylesheet must be of the same version (a cached old app.css garbles the layout)
  if (getComputedStyle(sheets).getPropertyValue('--pp-css').trim() !== CSS_VERSION) {
    status.textContent = 'Die Seite hat noch das alte Aussehen (Stylesheet) im Zwischenspeicher. Bitte neu laden: Strg + F5 (Mac: Cmd + Shift + R).';
    return;
  }
  if (!ctx.badges) { status.textContent = 'Abzeichen und Monatssieger werden noch berechnet …'; return; }
  const data = posterData(base, ctx.badges, { ...want, now: ctx.now, tournaments: ctx.tournaments?.list || [] });
  const measure = h('div', { class: 'pb-measure' });
  document.body.append(measure);
  const issue = `${label(want)}${data.issue >= 1 ? `, Ausgabe ${data.issue}` : ''}.`;
  Promise.all([loadD3().catch(() => null), document.fonts?.ready]).then(([d3]) => {
    try {
      if (format === 'a1') {
        const r = layoutA1(ctx, data, sheets, measure, d3);
        status.textContent = r ? `${issue} A1 aus vier A3-Blättern (hoch, zusammen ${Math.round(r.g.W)} × ${Math.round(r.g.H)} mm).${r.leak ? WARN : ''}`
          : 'Zu viel Inhalt für vier A3-Blätter. Bitte A2 oder A3 wählen.';
        return;
      }
      const { poster, scales, leak } = layoutHalves(ctx, data, measure, d3);
      paginate(poster, sheets);
      status.textContent = `${issue} ${format === 'a3' ? 'A3, ein Blatt.' : 'A2 aus zwei A3-Blättern (quer).'}${scales.some(x => x < 1) ? ` Schrift ${Math.round(Math.min(...scales) * 100)} %, damit alles Platz hat.` : ''}${leak ? WARN : ''}`;
    } catch (e) { status.textContent = `Der Aushang konnte nicht gesetzt werden: ${e.message}`; }
    finally { measure.remove(); }
  });
}

// ───────── A3 and A2: one page in two halves ─────────

/**
 * Builds the A2-sized poster, fits the type of each half (largest step that fits) and draws the charts. If a half
 * doesn't fit even at the smallest step, fewer badge groups are shown, then the Ruhmeshalle strip goes.
 */
function layoutHalves(ctx, D, measure, d3) {
  const max = ctx.baseModel.dataset.config.poster_max_badges || 12;
  const tries = [{ badges: max }, { badges: Math.min(max, 8) }, { badges: Math.min(max, 6) }, { badges: Math.min(max, 6), hall: false }, { badges: 4, hall: false }];
  let poster, scales;
  for (const opt of tries) {
    const S = sections(ctx, D, { ...opt, cols: D.players.length > 20 ? 6 : 5 });
    poster = halves(ctx, D, S);
    render(measure, poster);
    scales = fit(poster);
    if (!scales.ok) continue;
    drawCharts(ctx, D, poster, d3);
    // print may lay out a little differently: step down while anything sticks out of its half or its chart
    const halfs = [...poster.querySelectorAll('.pp-half')];
    let guard = 0;
    for (let i = halfs.findIndex(x => leaks(x)); i >= 0 && guard < 20; i = halfs.findIndex(x => leaks(x)), guard++) {
      const j = FITS.indexOf(scales.k[i]);
      if (j < 0 || j === FITS.length - 1) { scales.ok = false; break; }
      scales.k[i] = FITS[j + 1];
      halfs[i].style.fontSize = `${BASE * scales.k[i]}mm`;
      drawCharts(ctx, D, poster, d3);
    }
    if (scales.ok) break;
  }
  if (!scales.ok) drawCharts(ctx, D, poster, d3);                        // nothing fitted fully: draw the last try
  return { poster, scales: scales.k, leak: [...poster.querySelectorAll('.pp-half')].some(x => leaks(x)) };
}

/**
 * Does any text or mark stick out of its box? Text against the box (a half or an A1 quarter), marks in a chart
 * against their chart. Measured on the real glyphs in this browser, with its fonts.
 */
export function leaks(box) {
  const B = box.getBoundingClientRect(), tol = 0.5;
  const out = (r, R) => r.width + r.height > 0 && (r.left < R.left - tol || r.right > R.right + tol || r.top < R.top - tol || r.bottom > R.bottom + tol);
  const tw = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let t; (t = tw.nextNode());) {
    if (!t.textContent.trim() || t.parentElement.closest('svg')) continue;
    range.selectNodeContents(t);
    const fs = parseFloat(getComputedStyle(t.parentElement).fontSize) || 10;
    const outT = r => r.width > 0 && (r.left < B.left - tol || r.right > B.right + tol || r.top < B.top - fs * 0.3 || r.bottom > B.bottom + fs * 0.15);
    for (const r of range.getClientRects()) if (outT(r)) return true;      // (glyphs of big type may overshoot their line a little)
  }
  for (const svg of box.querySelectorAll('svg.pp-chart')) {
    const R = svg.getBoundingClientRect();
    for (const e of svg.querySelectorAll('text, circle')) if (out(e.getBoundingClientRect(), R)) return true;
  }
  return false;
}

/** Height the content of a half needs (the charts that fill the rest are measured at their minimum). */
function natural(half) {
  half.classList.add('pp-fitting');
  const top = half.getBoundingClientRect().top;
  const h_ = Math.max(...[...half.children].map(c => c.getBoundingClientRect().bottom - top));
  half.classList.remove('pp-fitting');
  return h_;
}

/** Shrinks the type of each half in steps until it fits its box. → { k: [scale per half], ok } */
function fit(poster) {
  let ok = true;
  const k = [...poster.querySelectorAll('.pp-half')].map(half => {
    let scale = 1, fits = false;
    for (const x of FITS) {
      scale = x;
      half.style.fontSize = `${BASE * x}mm`;
      if (natural(half) <= half.clientHeight - SLACK / PX) { fits = true; break; }
    }
    ok = ok && fits;
    return scale;
  });
  return { k, ok };
}

function halves(ctx, D, S) {
  const top = h('div', { class: 'pp-half pp-top', style: `top:${TOP_BOX[0]}mm;height:${TOP_BOX[1] - TOP_BOX[0]}mm` }, S.masthead, S.numbers, S.cards, S.bump);
  const low = h('div', { class: 'pp-half pp-low', style: `top:${LOW_BOX[0]}mm;height:${LOW_BOX[1] - LOW_BOX[0]}mm` },
    S.graphs, h('div', { class: 'pp-cols' }, h('div', {}, S.records, S.lows), h('div', {}, S.badges, S.tour)), S.hall,
    h('div', { class: 'pp-cols pp-end' }, S.outlook || h('div'), S.corner));
  return h('div', { class: 'pp-poster', style: `width:${W}mm;height:${H}mm` },
    h('div', { class: 'pp-seam', style: `top:${SEAM - 6}mm` }), top, low,
    S.answer ? h('div', { class: 'pp-answer', style: `top:${FOOT_Y}mm;right:10mm` }, S.answer) : null,
    h('div', { class: 'pp-foot', style: `top:${FOOT_Y}mm;left:10mm` }, S.foot));
}

function pageStyle(css) {
  let style = document.getElementById('pp-page-style');
  if (!style) { style = document.createElement('style'); style.id = 'pp-page-style'; document.head.append(style); }
  style.textContent = css;
}

function paginate(poster, sheets) {
  const px = 96 / 25.4;
  const avail = Math.max(300, (sheets.parentElement?.clientWidth || 390) - 10);
  sheets.style.gridTemplateColumns = '';
  if (format === 'a3') {
    pageStyle('@page { size: A3 portrait; margin: 0; }');
    const k = Math.min(1, avail / (297 * px));
    const copy = poster.cloneNode(true);
    copy.style.transform = `scale(${297 / W})`;
    const sheet = h('div', { class: 'pp-sheet', style: `width:297mm;height:420mm;transform:scale(${k})` }, copy);
    render(sheets, h('div', { class: 'pb-sheetwrap', style: `width:${297 * px * k}px;height:${420 * px * k}px` }, sheet));
    return;
  }
  pageStyle('@page { size: A3 landscape; margin: 0; }');
  const k = Math.min(1, avail / (420 * px));
  const sheet = (offset, top, marks_) => {
    const copy = poster.cloneNode(true);
    copy.style.top = `${top - offset}mm`;
    const pg = h('div', { class: 'pp-sheet', style: `width:420mm;height:297mm;transform:scale(${k})` }, copy, marks_);
    return h('div', { class: 'pb-sheetwrap', style: `width:${420 * px * k}px;height:${297 * px * k}px` }, pg);
  };
  const glue = [h('div', { class: 'pb-mark pb-glue', style: `left:0;top:${SEAM - OVER}mm;width:420mm;height:${OVER}mm` }),
    h('div', { class: 'pb-marktext', style: `left:210mm;top:${SEAM - OVER - 4}mm;transform:translateX(-50%)` }, 'Klebestreifen: Blatt 2 hier anlegen'),
    h('div', { class: 'pb-pageno', style: 'right:10mm;top:6mm' }, '1 / 2')];
  const cut = [h('div', { class: 'pb-mark', style: 'left:0;top:6mm;width:420mm;height:0;border-top:0.3mm dashed #1D5E46' }),
    h('div', { class: 'pb-marktext', style: 'left:210mm;top:1.5mm;transform:translateX(-50%)' }, '✂ hier abschneiden'),
    h('div', { class: 'pb-pageno', style: 'right:10mm;bottom:6mm' }, '2 / 2')];
  render(sheets, sheet(0, 0, glue), sheet(SEAM - OVER, 6, cut));
}

// ───────── A1: four A3 sheets, the sections packed into the quarters ─────────

const A1_SIZES = [7.2, 6.8, 6.4, 6, 5.6, 5.3, 5, 4.7, 4.4, 4.1, 3.8];     // mm, body type (largest that fits)

function layoutA1(ctx, D, sheets, measure, d3) {
  const g = posterGeometry('hoch');
  const width = Math.min(...g.regions.map(r => r.w));
  const order = ['head', 'cards', 'bump', 'graph1', 'graph2', 'graph3', 'records', 'lows', 'tour', 'badges', 'hall', 'outlook', 'corner'];
  const FOOT = 9;                                                          // mm kept free at the bottom of the last quarter
  const caps = g.regions.map((r, i) => r.h - (i === g.regions.length - 1 ? FOOT : 0));
  let built = null;
  for (const fs of A1_SIZES) {
    const cols = Math.max(3, Math.min(6, Math.round(width / (fs * 15))));
    const S = sections(ctx, D, { badges: ctx.baseModel.dataset.config.poster_max_badges || 12, cols, a1: true });
    S.head = h('div', { class: 'pp-a1-head' }, S.masthead, S.numbers);    // the masthead keeps its numbers
    const blocks = order.map(k => S[k]).filter(Boolean);
    render(measure, h('div', { class: 'pp-poster pp-a1', style: `position:relative;font-size:${fs}mm` }, blocks.map(b => h('div', { style: `width:${width}mm` }, b))));
    const packed = packQuarters(blocks.map(b => b.getBoundingClientRect().height * PX + SLACK), caps, fs * 1.6);
    if (!packed) continue;
    const poster = h('div', { class: 'pp-poster pp-a1', style: `width:${g.W}mm;height:${g.H}mm;font-size:${fs}mm` });
    const regions = g.regions.map(r => h('div', { class: 'pp-region', style: `left:${r.x}mm;top:${r.y}mm;width:${r.w}mm;height:${r.h}mm` }));
    blocks.forEach((b, i) => {
      const p = packed[i];
      b.style.position = 'absolute'; b.style.top = `${p.top}mm`; b.style.left = '0'; b.style.width = '100%';
      regions[p.region].append(b);
    });
    const last = g.regions.length - 1;
    regions[last].append(
      h('div', { class: 'pp-foot', style: `left:0;bottom:0;font-size:${fs * 0.7}mm` }, S.foot),
      S.answer ? h('div', { class: 'pp-answer', style: `right:0;bottom:0;font-size:${fs * 0.7}mm` }, S.answer) : null);
    poster.append(...regions);
    render(measure, poster);
    drawCharts(ctx, D, poster, d3);
    built = { fs, regions, leak: regions.some(r => leaks(r)) };
    if (!built.leak) break;                                                // else one size smaller
  }
  if (!built) return null;
  const { fs, regions, leak } = built;
  pageStyle('@page { size: A3 portrait; margin: 0; }');
  const avail = Math.max(300, (sheets.parentElement?.clientWidth || 390) - 10);
  const k = Math.min(1, (avail / 2 - 10) / (g.sw / PX));
  // each sheet gets only its own quarter (an element far wider than the page makes Chrome shrink the print)
  render(sheets, g.sheets.map(sh => {
    const win = h('div', { class: 'pb-window', style: `width:${g.ww}mm;height:${g.wh}mm` });
    const ri = sh.c * g.rows + sh.r, r = g.regions[ri];
    const page_ = h('div', { class: 'pp-poster pp-a1', style: `width:${g.ww}mm;height:${g.wh}mm;font-size:${fs}mm` });
    const copy = regions[ri].cloneNode(true);
    copy.style.left = `${r.x - sh.x}mm`; copy.style.top = `${r.y - sh.y}mm`;
    page_.append(copy);
    win.append(page_, ...marks(g, sh));
    return h('div', { class: 'pb-sheetwrap', style: `width:${g.sw / PX * k}px;height:${g.sh / PX * k}px` },
      h('div', { class: 'pb-sheet', style: `transform:scale(${k})` }, win));
  }));
  sheets.style.gridTemplateColumns = 'repeat(2, max-content)';
  return { g, fs, leak };
}

/**
 * Packs blocks (heights in mm) into the quarters: largest first into the first quarter with room, the first block
 * (the masthead) pinned to the first quarter; inside a quarter the blocks keep their reading order, and the room left
 * over is shared out between them (up to one and a half gaps each), so the quarters look filled. → [{ region, top }] or null.
 */
export function packQuarters(heights, caps, gap) {
  const bins = caps.map(() => []), used = caps.map(() => 0);
  const put = (i, r) => { used[r] += (bins[r].length ? gap : 0) + heights[i]; bins[r].push(i); };
  const fits = (i, r) => used[r] + (bins[r].length ? gap : 0) + heights[i] <= caps[r];
  if (!heights.length || heights[0] > caps[0]) return null;
  put(0, 0);
  const rest = heights.map((x, i) => i).slice(1).sort((i, j) => heights[j] - heights[i] || i - j);
  for (const i of rest) {
    const r = caps.findIndex((c, k) => fits(i, k));
    if (r < 0) return null;
    put(i, r);
  }
  const out = [];
  bins.forEach((list, r) => {
    list.sort((x, y) => x - y);
    const free = caps[r] - used[r], extra = list.length > 1 ? Math.min(free / (list.length - 1), gap * 1.5) : 0;
    let y = 0;
    for (const i of list) { out[i] = { region: r, top: y }; y += heights[i] + gap + extra; }
  });
  return out;
}

// ───────── the sections ─────────

/**
 * Every section of the poster as an element (null when it has no content), plus the footer text and the riddle's
 * answer. opt: { badges: max badge groups, hall: false to leave the strip out, cols: card columns, a1 }
 */
function sections(ctx, D, opt) {
  const cfg = ctx.baseModel.dataset.config;
  const monthName = MONTHS[D.month - 1];
  const T = { names: ctx.names, monthName, cfg };
  const name = id => ctx.names.get(id) ?? id;
  const slotOf = new Map(D.bump.series.filter(x => x.slot != null).map(x => [x.id, SLOTS[x.slot]]));
  const mast = mastheadText(cfg, D);
  const [head, ...teasers] = D.stories;
  const story = storyText(head, T);
  const S = {};

  // 1. masthead and headline
  S.masthead = h('header', { class: 'pp-mast' },
    h('div', { class: 'pp-mast-main' },
      h('div', { class: 'pp-title' }, mast.title),
      h('div', { class: 'pp-subtitle' }, [mast.issue, `Die Monatszeitung der Tischtennisplatte · ${monthName} ${D.year}`].filter(Boolean).join(' · ')),
      h('h1', { class: 'pp-headline' }, story.title),
      h('p', { class: 'pp-dek' }, story.sub, D.running ? ' (Der Monat läuft noch: Stand heute.)' : '')),
    teasers.length ? h('aside', { class: 'pp-teasers' }, h('div', { class: 'pp-kicker' }, 'Außerdem'),
      teasers.slice(0, 3).map(t => { const x = storyText(t, T); return h('div', { class: 'pp-teaser' }, h('strong', {}, x.title), h('span', {}, x.sub)); })) : null);

  // 2. numbers
  S.numbers = h('section', { class: 'pp-numbers' }, h('h2', {}, 'Der Monat in Zahlen'),
    h('div', { class: 'pp-numrow' }, numbersRow(D.numbers, T).map(x => h('div', { class: 'pp-num' }, h('b', {}, x.value), h('span', {}, x.label)))));

  // 3. one card per active player
  S.cards = h('section', { class: 'pp-cards-sec' }, h('h2', {}, 'Alle Spieler'),
    h('div', { class: 'pp-cards', style: `grid-template-columns:repeat(${opt.cols}, minmax(0, 1fr))` }, D.players.map(p => card(ctx, p, T, slotOf.get(p.id)))));

  // 4. three graphs: Begegnungen, Fleiß gegen Erfolg, Elo-Fluss
  const busiest = D.network.busiest, unmet = D.network.unmet;
  const panel = (title, cls, caption) => h('div', { class: 'pp-panel' }, h('h3', {}, title),
    h('div', { class: 'pp-panel-box' }, s('svg', { class: `pp-chart ${cls}`, viewBox: '0 0 100 60' })), h('p', { class: 'pp-caption' }, caption));
  // (on A1 the panel is a grid: title and caption beside the chart)
  const panels = [
      panel('Begegnungen', 'pp-net-svg', [
        busiest ? `${fmt.int(Math.round(busiest.n))} Mal ${name(busiest.a)} gegen ${name(busiest.b)}. ` : '',
        unmet ? `${name(unmet.a)} und ${name(unmet.b)} ${unmet.ever ? 'haben noch nie gegeneinander gespielt' : `haben im ${monthName} nicht gegeneinander gespielt`}. Wer fordert? ` : '',
        'Je dicker die Linie, desto öfter. Rand grün: Elo gewonnen, rot: verloren.'].join('')),
      panel('Fleiß gegen Erfolg', 'pp-scatter-svg', `Spiele im ${monthName} (nach rechts) und Elo-Änderung (nach oben). Wer oben rechts steht, hat viel gespielt und viel geholt.`),
      panel('Wohin flossen die Elo-Punkte?', 'pp-flow-svg', [flowText(D.flow, T), 'Pfeil: vom Verlierer zum Gewinner, je dicker, desto mehr Punkte (unterm Strich im Monat).'].filter(Boolean).join(' '))];
  if (opt.a1) {                     // A1: each graph its own block (chart left, text right), packed like the rest
    S.graph1 = h('section', { class: 'pp-graphs a1' }, h('h2', {}, 'Wer gegen wen'), panels[0]);
    S.graph2 = h('section', { class: 'pp-graphs a1' }, panels[1]);
    S.graph3 = h('section', { class: 'pp-graphs a1' }, panels[2]);
  } else S.graphs = h('section', { class: 'pp-graphs' }, h('h2', {}, 'Wer gegen wen'), h('div', { class: 'pp-panels' }, panels));

  // 5. Rangverlauf
  S.bump = D.bump.days.length >= 2 && D.bump.series.length >= 2 ? h('section', { class: 'pp-bump' }, h('h2', {}, 'Rangverlauf'),
    h('div', { class: 'pp-bump-box', style: `min-height:${(Math.max(2, D.bump.size) * 1.05 + 2.2).toFixed(2)}em` }, s('svg', { class: 'pp-chart pp-bump-svg', viewBox: '0 0 100 30' })),
    h('p', { class: 'pp-caption' }, `Platz am Ende jedes Tages im ${monthName}. Farbig: Platz 1 und die größten Bewegungen.`)) : null;

  // 6. records, and their dark side
  const tiles = (list, cls) => h('div', { class: 'pp-rec-grid' }, list.map(t => h('div', { class: 'pp-rec ' + cls }, h('span', { class: 'pp-rec-label' }, t.label), h('b', {}, t.value),
    h('span', { class: 'pp-rec-who' }, t.who), t.when ? h('span', { class: 'pp-rec-when' }, t.when) : null)));
  const rec = recordTiles(D.records, T);
  S.records = rec.length ? h('section', { class: 'pp-records' }, h('h2', {}, 'Rekorde des Monats'), tiles(rec, ''),
    D.allTime.length ? h('div', { class: 'pp-alltime' }, h('strong', {}, 'Allzeit-Rekord gebrochen!'),
      D.allTime.map(r => h('div', {}, `${allTimeText(r, T)}. ${allTimeSub(r)}`))) : null) : null;
  const low = lowTiles(D.lows, T);
  S.lows = low.length ? h('section', { class: 'pp-lows' }, h('h2', {}, 'Pech und Pannen'), tiles(low, 'low')) : null;

  // tournament of the month (December: the Christmas tournament)
  S.tour = D.tournament ? tournamentBlock(ctx, D.tournament) : null;

  // 7. badges
  const max = opt.badges;
  const byBadge = new Map();
  for (const b of D.badges) { const k = `${b.badge}|${b.level}`; if (!byBadge.has(k)) byBadge.set(k, { ...b, ids: [] }); if (!byBadge.get(k).ids.includes(b.id)) byBadge.get(k).ids.push(b.id); }
  const groups = [...byBadge.values()].sort((x, y) => y.level - x.level || y.ids.length - x.ids.length);
  S.badges = groups.length ? h('section', { class: 'pp-badges' }, h('h2', {}, 'Abzeichen'),
    h('div', { class: 'pp-badge-grid' }, groups.slice(0, max).map(b => h('div', { class: 'pp-badge' },
      medal(DEFS[b.badge]?.motif || 'ball', DEFS[b.badge] && b.level ? b.level : -1, { size: 28 }),
      h('div', {}, h('strong', {}, badgeLabel(cfg, b.badge, b.level)), h('span', {}, b.ids.map(name).join(', ')))))),
    groups.length > max ? h('p', { class: 'pp-caption' }, `… und ${groups.length - max} weitere. Alle in der App unter Abzeichen.`) : null) : null;

  // 8. Ruhmeshalle strip
  S.hall = D.hall.length && opt.hall !== false ? h('section', { class: 'pp-hall' }, h('h2', {}, `Ruhmeshalle ${D.year}`),
    h('div', { class: 'pp-hall-row' }, D.hall.map(m => h('div', { class: 'pp-hall-m' + (m.from === D.from ? ' now' : '') },
      h('span', { class: 'pp-hall-mon' }, MONTHS[serialToParts(m.from).mo - 1]),
      h('span', {}, h('i', {}, 'Aufsteiger '), m.riser ? `${name(m.riser.id)} ${fmt.signed(m.riser.gain)}` : '–'),
      h('span', {}, h('i', {}, 'Platz 1 '), m.leader ? name(m.leader) : '–'))))) : null;

  // 9. Ausblick (Prognose), only when there is one
  const F = ctx.mode === 'alle' ? ctx.forecast : null;
  const rows = F?.res && F.input.lambda > 0 ? forecastRows(F).slice(0, 3) : [];
  S.outlook = rows.length ? h('section', { class: 'pp-outlook' }, h('h2', {}, 'Ausblick'),
    h('p', { class: 'pp-caption' }, `Chance auf Platz 1 am ${monthEndLabel(F.end)} (Prognose der App):`),
    rows.map(r => h('div', { class: 'pp-fc' }, h('span', {}, name(r.id)), h('span', { class: 'pp-fc-bar' }, h('i', { style: `width:${Math.round(r.p1 * 100)}%` })), h('b', {}, chance(r.p1)))),
    F.spot && F.spot.swing >= 0.05 ? h('p', { class: 'pp-spot' }, h('strong', {}, 'Spitzenspiel: '), `${name(F.spot.a)} gegen ${name(F.spot.b)}. Kein anderes Einzel bewegt die Prognose so stark.`) : null) : null;

  // 10. corner for guests and the riddle
  const riddle = D.riddle;
  S.corner = h('section', { class: 'pp-corner' },
    h('div', { class: 'pp-new' },
      configQr(cfg, appUrl('#/'), 'Tischtennis Elo'),
      h('div', {}, h('h2', {}, 'Neu hier? So geht’s'),
        h('ol', {}, h('li', {}, 'Spielen, gegen wen du willst.'), h('li', {}, 'Ergebnis eintragen: QR-Code am anderen Aushang scannen.'), h('li', {}, 'In der App deinen Elo-Wert und Platz ansehen (Code links).')))),
    riddle ? h('div', { class: 'pp-riddle' }, h('h2', {}, 'Wer bin ich?'), h('ul', {}, riddleFacts(riddle).map(f => h('li', {}, f)))) : null);
  S.answer = riddle ? `Auflösung: ${name(riddle.id)}` : null;
  S.foot = [mast.title, mast.issue, `gedruckt ${fmt.date(ctx.now)}`].filter(Boolean).join(' · ');
  return S;
}

/**
 * The masthead from config: poster_masthead (the name, e.g. „Top Spin“) and poster_issue (the issue line, e.g.
 * „Ausgabe {monat}/{jahr}“ → „Ausgabe 11/26“). Placeholders: {monat} 11 · {jahr} 26 · {jahr4} 2026 · {nr} the
 * running number (from November 2026) · {monatsname} November. An empty poster_issue leaves the line out.
 */
export function mastheadText(cfg, D) {
  const fill = t => String(t || '').replace(/\{(monat|jahr4|jahr|nr|monatsname)\}/g, (_, k) => ({
    monat: String(D.month).padStart(2, '0'), jahr: String(D.year).slice(2), jahr4: String(D.year),
    nr: String(Math.max(1, D.issue)), monatsname: MONTHS[D.month - 1] })[k]);
  return { title: fill(cfg.poster_masthead || 'Top Spin').trim(), issue: fill(cfg.poster_issue ?? 'Ausgabe {monat}/{jahr}').trim() };
}

function card(ctx, p, T, color) {
  const name = ctx.names.get(p.id) ?? p.id;
  const move = p.place == null || p.placeStart == null ? (p.new ? 'neu' : '') : p.placeStart > p.place ? `▲ ${p.placeStart - p.place}` : p.placeStart < p.place ? `▼ ${p.place - p.placeStart}` : '=';
  const img = ctx.photos?.faces ? ctx.photos.avatarUrl(p.id) : null;
  return h('div', { class: 'pp-card' + (p.place === 1 ? ' first' : '') + (p.games ? '' : ' pause'), style: color ? `--slot:${color}` : null },
    h('div', { class: 'pp-card-head' },
      h('span', { class: 'pp-place' }, p.place ? `${p.place}.` : '–'),
      img ? h('img', { class: 'pp-face', src: img, alt: '' }) : null,
      h('span', { class: 'pp-name' }, name),
      h('span', { class: 'pp-move ' + (move.startsWith('▲') ? 'up' : move.startsWith('▼') ? 'down' : '') }, move)),
    h('div', { class: 'pp-card-elo' }, h('b', {}, fmt.elo(p.rating)), p.games ? h('span', { class: p.delta > 0.5 ? 'up' : p.delta < -0.5 ? 'down' : '' }, fmt.signed(p.delta)) : null,
      p.provisional ? h('span', { class: 'pp-prov' }, 'vorläufig') : null),
    p.spark.length >= 2 ? spark(p.spark, color) : h('div', { class: 'pp-spark-empty' }),
    p.games ? h('div', { class: 'pp-card-stats' }, `${p.games} Spiele · ${p.wins}:${p.losses}`) : null,
    h('div', { class: 'pp-line' }, lineText(p.line, T)));
}

function spark(values, color) {
  const n = values.length, lo = Math.min(...values), hi = Math.max(...values), span = Math.max(hi - lo, 1);
  const pts = values.map((v, i) => `${(i / (n - 1) * 100).toFixed(2)},${(18 - (v - lo) / span * 16).toFixed(2)}`).join(' ');
  return s('svg', { class: 'pp-spark', viewBox: '0 0 100 20', preserveAspectRatio: 'none' },
    s('polyline', { points: pts, fill: 'none', stroke: color || '#3F4743', 'stroke-width': color ? 2 : 1.4, 'vector-effect': 'non-scaling-stroke', 'stroke-linejoin': 'round' }));
}

// ───────── charts (drawn after the type is fitted; 10 units = 1 em) ─────────

function drawCharts(ctx, D, root, d3) {
  const name = id => ctx.names.get(id) ?? id;
  const slotOf = new Map(D.bump.series.filter(x => x.slot != null).map(x => [x.id, SLOTS[x.slot]]));
  const box = cls => {
    const svg = root.querySelector(`.${cls}`);
    if (!svg) return null;
    const r = svg.getBoundingClientRect(), fs = parseFloat(getComputedStyle(svg).fontSize) || 14;
    const vw = Math.max(40, r.width / fs * 10), vh = Math.max(30, r.height / fs * 10);
    svg.setAttribute('viewBox', `0 0 ${vw.toFixed(1)} ${vh.toFixed(1)}`);
    // label widths measured with this browser's font (bold, the wider cut), in chart units
    const probe = s('text', { class: 'pp-lab hi', x: 0, y: -100 });
    svg.replaceChildren(probe);
    const cache = new Map();
    textW = t => { t = String(t); if (!cache.has(t)) { probe.textContent = t; cache.set(t, probe.getComputedTextLength() + 1); } return cache.get(t); };
    return { svg, vw, vh };
  };
  const B = box('pp-bump-svg'); if (B) bumpChart(B, D, slotOf, name);
  const N = box('pp-net-svg'); if (N) networkChart(N, D, d3, name);
  const X = box('pp-scatter-svg'); if (X) scatterChart(X, D, slotOf, name);
  const F = box('pp-flow-svg'); if (F) flowChart(F, D, name);
}

// labels stay dark (light slot colours as text would be hard to read on paper); the marks carry the colour
const label = (x, y, t, o = {}) => s('text', { x: x.toFixed(1), y: y.toFixed(1), class: 'pp-lab' + (o.cls ? ' ' + o.cls : ''), 'text-anchor': o.anchor }, t);
let textW = t => String(t).length * 4.9;                                   // set per chart by drawCharts (measured)

/** Bump chart: Platz per day, thin grey lines, the highlighted ones in their slot colour with names. */
function bumpChart({ svg, vw, vh }, D, slotOf, name) {
  const days = D.bump.days, N = Math.max(2, D.bump.size);
  const longest = Math.max(...D.bump.series.map(x => textW(name(x.id))));
  const padL = 14, padR = Math.min(vw * 0.3, longest + 8), padT = 6, padB = 15;
  const x = i => padL + i / (days.length - 1) * (vw - padL - padR);
  const y = pl => padT + (pl - 1) / Math.max(1, N - 1) * (vh - padT - padB);
  const kids = [];
  for (let pl = 1; pl <= N; pl++) kids.push(s('text', { x: 1, y: (y(pl) + 3).toFixed(1), class: 'pp-ax' }, String(pl)));
  days.forEach((d, i) => { const day = serialToParts(d).d; if (day === 1 || day % 7 === 1) kids.push(s('text', { x: x(i).toFixed(1), y: (vh - 3).toFixed(1), class: 'pp-ax', 'text-anchor': 'middle' }, `${day}.`)); });
  const order = D.bump.series.slice().sort((a, b) => (a.slot != null) - (b.slot != null));
  for (const ser of order) {
    let d = '', pen = false, last = null;
    ser.places.forEach((pl, i) => {
      if (pl == null) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(2)} ${y(pl).toFixed(2)}`; pen = true; last = { i, pl };
    });
    if (!d) continue;
    const c = slotOf.get(ser.id);
    kids.push(s('path', { d, fill: 'none', stroke: c || CONTEXT, 'stroke-width': c ? 2.6 : 1.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    if (last) kids.push(label(x(last.i) + 3, y(last.pl) + 3, name(ser.id), { cls: c ? 'hi' : '' }));
  }
  svg.replaceChildren(...kids);
}

/** The network of the month: d3-force with its fixed start (same month → same picture), run to rest. */
function networkChart({ svg, vw, vh }, D, d3, name) {
  const nodes = D.network.nodes.map(n => ({ ...n }));
  const byId = new Map(nodes.map(n => [n.id, n]));
  const links = D.network.edges.filter(e => byId.has(e.a) && byId.has(e.b)).map(e => ({ source: e.a, target: e.b, n: e.n }));
  const linked = new Set(links.flatMap(l => [l.source, l.target]));
  const maxN = Math.max(1, ...links.map(l => l.n)), maxG = Math.max(1, ...nodes.map(n => n.games));
  const r = n => 3.5 + 6 * Math.sqrt(n.games / maxG);
  if (d3) {
    const sim = d3.forceSimulation(nodes)
      .force('link', d3.forceLink(links).id(n => n.id).distance(l => 55 - 30 * l.n / maxN).strength(l => 0.25 + 0.5 * l.n / maxN))
      .force('charge', d3.forceManyBody().strength(-160))
      .force('x', d3.forceX(0).strength(n => (linked.has(n.id) ? 0.06 : 0.01)))
      .force('y', d3.forceY(0).strength(n => (linked.has(n.id) ? 0.06 : 0.01)))
      .force('collide', d3.forceCollide(12))
      .force('ring', d3.forceRadial(110, 0, 0).strength(n => (linked.has(n.id) ? 0 : 0.4)))
      .stop();
    for (let i = 0; i < 400; i++) sim.tick();
  } else nodes.forEach((n, i) => { const a = i / nodes.length * 2 * Math.PI; n.x = Math.cos(a) * 100; n.y = Math.sin(a) * 60; });
  const xs = nodes.map(n => n.x), ys = nodes.map(n => n.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const labW = Math.max(...nodes.map(n => textW(name(n.id))));
  const kx = (vw - 14 - labW) / Math.max(1, x1 - x0), ky = (vh - 20) / Math.max(1, y1 - y0);
  const px = n => 10 + (n.x - x0) * kx, py = n => 10 + (n.y - y0) * ky;
  const kids = [];
  for (const l of links) {
    const a = typeof l.source === 'object' ? l.source : byId.get(l.source), b = typeof l.target === 'object' ? l.target : byId.get(l.target);
    kids.push(s('line', { x1: px(a).toFixed(1), y1: py(a).toFixed(1), x2: px(b).toFixed(1), y2: py(b).toFixed(1), stroke: LINE, 'stroke-width': (0.6 + 3.6 * l.n / maxN).toFixed(2), 'stroke-linecap': 'round' }));
  }
  for (const n of nodes) {
    const c = n.games === 0 ? CONTEXT : n.delta > 0.5 ? UP : n.delta < -0.5 ? DOWN : MUTED;
    kids.push(s('circle', { cx: px(n).toFixed(1), cy: py(n).toFixed(1), r: r(n).toFixed(1), fill: '#fff', stroke: c, 'stroke-width': 2.2 }));
    kids.push(label(px(n) + r(n) + 2, py(n) + 3, name(n.id), { cls: n.games ? '' : 'faint' }));
  }
  svg.replaceChildren(...kids);
}

/**
 * Fleiß gegen Erfolg: games in the month (x) against the Elo change (y), every player with a game a labelled
 * dot. Labels avoid each other greedily (right of the dot, else left, else shifted down/up).
 */
function scatterChart({ svg, vw, vh }, D, slotOf, name) {
  const P = D.players.filter(p => p.games);
  if (!P.length) { svg.replaceChildren(); return; }
  const maxG = Math.max(...P.map(p => p.games)), m = Math.max(10, ...P.map(p => Math.abs(p.delta))) * 1.1;
  const gStep = niceStep(Math.max(4, maxG - Math.min(...P.map(p => p.games))));
  const g0 = Math.max(0, Math.floor((Math.min(...P.map(p => p.games)) - 1) / gStep) * gStep), g1 = maxG + gStep * 0.4;
  const padL = 26, padR = 8, padT = 6, padB = 16;
  const x = g => padL + (g - g0) / (g1 - g0) * (vw - padL - padR), y = d => padT + (m - d) / (2 * m) * (vh - padT - padB);
  const kids = [];
  // axes: the zero line and ticks
  kids.push(s('line', { x1: padL, x2: vw - padR, y1: y(0).toFixed(1), y2: y(0).toFixed(1), stroke: LINE, 'stroke-width': 1 }));
  kids.push(s('line', { x1: padL, x2: padL, y1: padT, y2: (vh - padB).toFixed(1), stroke: CONTEXT, 'stroke-width': 0.8 }));
  const step = niceStep(m);
  for (let v = -Math.floor(m / step) * step; v <= m; v += step) {
    kids.push(s('text', { x: padL - 2, y: (y(v) + 3).toFixed(1), class: 'pp-ax', 'text-anchor': 'end' }, v ? fmt.signed(v) : '0'));
  }
  for (let g = g0; g <= maxG; g += gStep) kids.push(s('text', { x: x(g).toFixed(1), y: (vh - 4).toFixed(1), class: 'pp-ax', 'text-anchor': 'middle' }, String(g)));
  // quadrant words, faint, in the corners
  const q = (t, xx, yy, anchor) => s('text', { x: xx.toFixed(1), y: yy.toFixed(1), class: 'pp-quad', 'text-anchor': anchor }, t);
  kids.push(q(QUAD[0], vw - padR, padT + 7, 'end'), q(QUAD[1], vw - padR, vh - padB - 3, 'end'),
    q(QUAD[2], padL + 3, padT + 7, 'start'), q(QUAD[3], padL + 3, vh - padB - 3, 'start'));
  // dots, then labels that avoid each other and the dots
  const boxes = P.map(p => ({ x: x(p.games), y: y(p.delta), r: 3.2 }));
  const qw = t => t.length * 4.4 + 4;                                     // the quadrant words keep their room
  const placed = [
    { x0: vw - padR - qw(QUAD[0]), x1: vw - padR, y0: padT, y1: padT + 9 }, { x0: vw - padR - qw(QUAD[1]), x1: vw - padR, y0: vh - padB - 10, y1: vh - padB - 1 },
    { x0: padL, x1: padL + qw(QUAD[2]), y0: padT, y1: padT + 9 }, { x0: padL, x1: padL + qw(QUAD[3]), y0: vh - padB - 10, y1: vh - padB - 1 }];
  const hit = b => placed.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0) ||
    boxes.some(d => d.x > b.x0 - d.r && d.x < b.x1 + d.r && d.y > b.y0 - d.r && d.y < b.y1 + d.r);
  const order = P.map((p, i) => i).sort((i, j) => (slotOf.has(P[j].id) - slotOf.has(P[i].id)) || P[j].games - P[i].games);
  const labels = [];
  for (const i of order) {
    const p = P[i], d = boxes[i], t = name(p.id), w = textW(t), hgt = 9;
    let best = null;
    search: for (const dy of [0, 5, -5, 10, -10, 15, -15, 20, -20]) for (const side of [1, -1]) {
      const x0 = side > 0 ? d.x + 5.5 : d.x - 5.5 - w, b = { x0, x1: x0 + w, y0: d.y - hgt / 2 + dy, y1: d.y + hgt / 2 + dy, side, dy, dot: d };
      if (b.x0 < padL || b.x1 > vw || b.y0 < 0 || b.y1 > vh - padB + 4) continue;
      if (!hit(b)) { best = b; break search; }
    }
    if (!best) continue;                                                   // no room: the dot speaks for itself
    placed.push(best); labels.push({ p, b: best });
  }
  for (const [i, p] of P.entries()) {
    const c = slotOf.get(p.id) || (p.delta > 0.5 ? UP : p.delta < -0.5 ? DOWN : MUTED);
    kids.push(s('circle', { cx: boxes[i].x.toFixed(1), cy: boxes[i].y.toFixed(1), r: 3.2, fill: '#fff', stroke: c, 'stroke-width': 2 }));
  }
  for (const { p, b } of labels) {
    if (b.dy) kids.push(s('line', { x1: b.dot.x.toFixed(1), y1: b.dot.y.toFixed(1), x2: (b.side > 0 ? b.x0 - 0.5 : b.x1 + 0.5).toFixed(1), y2: ((b.y0 + b.y1) / 2).toFixed(1), stroke: LINE, 'stroke-width': 0.8 }));
    kids.push(label(b.x0, (b.y0 + b.y1) / 2 + 3, name(p.id), { cls: slotOf.has(p.id) ? 'hi' : '' }));
  }
  svg.replaceChildren(...kids);
}

const QUAD = ['fleißig und erfolgreich', 'fleißig, aber glücklos', 'wenig gespielt, gut gepunktet', 'kalt erwischt'];
const niceStep = m => { const raw = m / 2.5, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; };

/**
 * Wohin flossen die Elo-Punkte: players on an ellipse in the order of their Platz (1 on top, clockwise), a curved
 * arrow from the one who gave points to the one who took them, width by points. The Ringtausch in orange.
 */
function flowChart({ svg, vw, vh }, D, name) {
  const E = D.flow.edges;
  const ids = D.players.filter(p => E.some(e => e.from === p.id || e.to === p.id)).map(p => p.id);
  if (ids.length < 2) { svg.replaceChildren(label(vw / 2, vh / 2, 'Keine Punkte gewandert.', { anchor: 'middle', cls: 'faint' })); return; }
  const labW = Math.max(...ids.map(id => textW(name(id))));
  const cx = vw / 2, cy = vh / 2, rx = Math.max(15, vw / 2 - labW - 6), ry = Math.max(15, vh / 2 - 12);
  const pos = new Map(ids.map((id, i) => { const a = -Math.PI / 2 + i / ids.length * 2 * Math.PI; return [id, { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a), a }]; }));
  const ring = new Set();
  if (D.flow.ring) { const [a, b, c] = D.flow.ring; ring.add(`${a}|${b}`).add(`${b}|${c}`).add(`${c}|${a}`); }
  const maxP = Math.max(1, ...E.map(e => e.pts));
  const shown = E.filter((e, i) => ring.has(`${e.from}|${e.to}`) || (i < Math.max(8, Math.round(ids.length * 1.5)) && e.pts >= Math.max(1, maxP * 0.15)));
  const marker = (id, c) => s('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, markerUnits: 'userSpaceOnUse', orient: 'auto' },
    s('path', { d: 'M0 0L10 5L0 10z', fill: c }));
  const uid = `pp-arr-${Math.random().toString(36).slice(2, 8)}`;
  const kids = [s('defs', {}, marker(`${uid}-g`, LINE), marker(`${uid}-o`, ORANGE))];
  const R = 4;
  const edges = shown.slice().sort((a, b) => ring.has(`${a.from}|${a.to}`) - ring.has(`${b.from}|${b.to}`) || a.pts - b.pts);
  for (const e of edges) {
    const a = pos.get(e.from), b = pos.get(e.to), hot = ring.has(`${e.from}|${e.to}`);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const qx = mx + (cx - mx) * 0.35, qy = my + (cy - my) * 0.35;      // bend towards the middle
    const end = (p, q) => { const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1; return { x: p.x + dx / l * (R + 1.5), y: p.y + dy / l * (R + 1.5) }; };
    const s0 = end(a, { x: qx, y: qy }), s1 = end(b, { x: qx, y: qy });
    kids.push(s('path', { d: `M${s0.x.toFixed(1)} ${s0.y.toFixed(1)}Q${qx.toFixed(1)} ${qy.toFixed(1)} ${s1.x.toFixed(1)} ${s1.y.toFixed(1)}`, fill: 'none',
      stroke: hot ? ORANGE : LINE, 'stroke-width': (0.6 + 3.4 * e.pts / maxP).toFixed(2), 'stroke-linecap': 'round', 'marker-end': `url(#${uid}-${hot ? 'o' : 'g'})` }));
  }
  for (const id of ids) {
    const p = pos.get(id), d = D.players.find(x => x.id === id)?.delta || 0;
    const c = d > 0.5 ? UP : d < -0.5 ? DOWN : MUTED;
    kids.push(s('circle', { cx: p.x.toFixed(1), cy: p.y.toFixed(1), r: R, fill: '#fff', stroke: c, 'stroke-width': 2 }));
    const right = Math.cos(p.a) >= -0.01;
    kids.push(label(p.x + (right ? R + 2 : -R - 2), p.y + 3 + Math.sin(p.a) * 3, name(id), { anchor: right ? 'start' : 'end', cls: D.flow.ring?.includes(id) ? 'hi' : '' }));
  }
  svg.replaceChildren(...kids);
}

function tournamentBlock(ctx, t) {
  const img = t.photo && ctx.photos?.on ? ctx.photos.url(t.photo, 'thumb') : null;
  const side = x => (x ? x.name : '?');
  const f = t.final;
  return h('section', { class: 'pp-tour' }, h('h2', {}, t.name),
    h('div', { class: 'pp-tour-row' },
      img ? h('img', { class: 'pp-tour-img', src: img, alt: `Siegerfoto ${t.name}` }) : null,
      h('div', {},
        h('p', { class: 'pp-tour-win' }, h('span', { class: 'pp-cup' }, '1.'), side(t.winner)),
        t.second ? h('p', {}, h('span', { class: 'pp-cup' }, '2.'), side(t.second)) : null,
        t.third.length ? h('p', {}, h('span', { class: 'pp-cup' }, '3.'), t.third.map(side).join(', ')) : null,
        f ? h('p', { class: 'pp-caption' }, `Finale: ${f.a.name} gegen ${f.b.name} ${f.result.setsA}:${f.result.setsB} (${f.result.sets.map(x => x.join(':')).join(', ')})`) : null,
        h('p', { class: 'pp-caption' }, `${fmt.date(t.date)} · ${t.participants} Teilnehmer`))));
}
