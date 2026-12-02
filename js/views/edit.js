// Spiel bearbeiten (Phase 18d, reworked 2 Dec 2026; #/bearbeiten?ref=<game_ref>): the players of a game (within
// edit_window_hours of the entry) and the Verwaltung fix a wrongly entered result themselves. The players are
// picked with the same chips as on „Ergebnis eintragen“ (one or two per side, so Einzel ↔ Doppel works), and the
// played time can be changed with a separate day and time field (hidden until „Zeit ändern“, so the day is never
// changed by accident). Saving sends one `set` row with the whole result (core/edit.js setChange) through the
// gatekeeper Fotos.gs into `app_corrections`. „Spiel löschen“ sends a void. The picks live in this module for the
// session (not in the URL).
import { h, render } from '../ui/dom.js';
import * as fmt from '../ui/format.js';
import { openSheet } from '../ui/sheet.js';
import { viewHead } from './common.js';
import { findGame } from './game-query.js';
import { linkTo } from './games.js';
import { pickHint, resultSentence, editText } from './enter-logic.js';
import { pickGroups } from './pick-ui.js';
import { editDiff, setChange, enteredAt } from '../core/edit.js';
import { formatRef, parseTime, roundSerial } from '../core/normalize.js';

const session = { ref: null, s: null, day: '', clock: '', timeOpen: false, sending: false };

export default {
  id: 'bearbeiten',
  title: 'Spiel bearbeiten',
  mount(el, ctx) {
    let last = ctx, waiting = false;
    // a re-render while a date or time picker is open would close it: wait until the field loses focus
    const busy = () => { const a = document.activeElement; return !!a && a.tagName === 'INPUT' && el.contains(a); };
    const update = c => {
      last = c;
      if (busy()) { waiting = true; return; }
      waiting = false;
      render(el, page(c, () => update(last)));
    };
    const onBlur = () => setTimeout(() => { if (waiting) update(last); }, 0);
    el.addEventListener('focusout', onBlur);
    update(ctx);
    return { update, unmount() { el.removeEventListener('focusout', onBlur); } };
  },
};

const hoursText = cfg => { const n = Number(cfg.edit_window_hours); return n === 1 ? 'eine Stunde' : `${fmt.int(n)} Stunden`; };
const info = cfg => [
  `Wer in einem Spiel mitgespielt hat, kann es bis ${hoursText(cfg)} nach dem Eintragen hier korrigieren: andere Sieger oder Verlierer (je einer für ein Einzel, je zwei für ein Doppel), eine andere Zeit oder das Spiel löschen. Die Verwaltung kann das immer.`,
  'Das eingetragene Spiel selbst bleibt dabei unverändert. Die Änderung wird als Korrektur gespeichert, mit deinem Namen. Elo-Werte, Plätze und Abzeichen werden danach neu berechnet. Ein Spiel mit geänderter Zeit gilt als nachgetragen und zählt nicht für die Abzeichen nach Uhrzeit.',
];

const dayOf = t => formatRef(t).slice(0, 10);     // „2026-12-02“, as the date field wants it
const clockOf = t => formatRef(t).slice(11, 16);  // „14:03“

function page(ctx, rerender) {
  const ds = ctx.baseModel.dataset;
  const ref = ctx.params.ref;
  const head = viewHead('Spiel bearbeiten', null, { back: true, info: info(ds.config) });
  const i = ref ? findGame(ds, ref) : -1;
  if (i < 0) {
    return [head, h('p', { class: 'error' }, 'Dieses Spiel gibt es in den geladenen Daten nicht (mehr).'),
      h('p', {}, h('a', { class: 'inline-link', ...linkTo(ctx, 'spiele', {}) }, 'Zu den letzten Spielen'))];
  }
  const x = ds.games[i];
  const name = id => ctx.names.get(id) ?? ds.players.get(id)?.name ?? id;
  const when = t => `${fmt.date(t)}, ${fmt.time(t)} Uhr`;
  const gameLink = h('a', { class: 'inline-link', ...linkTo(ctx, 'spiel', { ref: x.ref }) }, `${resultSentence(x.winners, x.losers, name)} (${when(x.t)})`);
  const access = ctx.actions.editAccess ? ctx.actions.editAccess(x) : { ok: false, reason: 'setup' };
  if (!access.ok) return [head, h('p', { class: 'lead' }, gameLink), h('p', {}, deniedText(access, ds.config)), reportLink(ctx, x)];

  if (session.ref !== x.ref) {
    Object.assign(session, { ref: x.ref, s: { W: [...x.winners], L: [...x.losers] }, day: dayOf(x.t), clock: clockOf(x.t), timeOpen: false });
  }
  const set = fn => { fn(); rerender(); };

  // the game's players first (also inactive ones), then the active players by name
  const inGame = [...x.winners, ...x.losers];
  const others = [...ds.players.values()].filter(p => p.active && !inGame.includes(p.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'de')).map(p => p.id);
  const order = [...inGame, ...others];

  // the time: unchanged fields keep the game's time; the minute of the entry means „the time of the entry“
  const entered = enteredAt(x);
  const timeTouched = session.day !== dayOf(x.t) || session.clock !== clockOf(x.t);
  const picked = timeTouched ? parseTime(`${session.day} ${session.clock}:00`) : x.t;
  const atEntry = timeTouched && session.day === dayOf(entered) && session.clock === clockOf(entered);
  const newT = !timeTouched ? x.t : atEntry ? entered : picked == null ? null : roundSerial(picked);
  const timeProblem = !timeTouched ? null
    : newT == null ? 'Bitte Tag und Uhrzeit angeben.'
    : newT > entered + 1e-9 ? `Die Zeit liegt nach dem Eintrag (${when(entered)}). Ein Spiel kann nur vorher gespielt worden sein.`
    : null;
  // what the row says: '' = the time of the entry; a moved game keeps its time unless it is changed
  const playedAt = !timeTouched ? (x.moved ? formatRef(x.t) : '') : atEntry ? '' : `${session.day} ${session.clock}:00`;

  const hint = pickHint(session.s);
  const after = { winners: session.s.W, losers: session.s.L, t: newT ?? x.t };
  const diff = !hint && !timeProblem ? editDiff(x, after) : null;
  const canSave = !!diff && !diff.same && !session.sending;
  const sentence = resultSentence(session.s.W, session.s.L, name);

  const status = hint || timeProblem ? [timeProblem ? h('p', { class: 'hint' }, timeProblem) : null, hint ? h('p', { class: 'muted' }, hint) : null]
    : diff.same ? h('p', { class: 'muted' }, 'Noch nichts geändert. Tippe auf die Spieler oder ändere die Zeit.')
    : h('section', { class: 'preview' }, h('h2', {}, sentence), h('p', { class: 'small' }, editText(diff, x, after, name)));

  const timeBox = h('section', { class: 'edit-time' },
    h('h3', {}, 'Gespielt'),
    session.timeOpen
      ? h('div', { class: 'edit-time-fields' },
        h('label', { class: 'form-field' }, h('span', { class: 'label' }, 'Tag'),
          h('input', { type: 'date', value: session.day, max: dayOf(entered), required: true,
            onchange: e => set(() => { session.day = e.target.value; }) })),
        h('label', { class: 'form-field' }, h('span', { class: 'label' }, 'Uhrzeit'),
          h('input', { type: 'time', value: session.clock, step: 60, required: true,
            onchange: e => set(() => { session.clock = e.target.value; }) })))
      : h('div', { class: 'edit-time-row' }, h('span', {}, when(x.t)),
        h('button', { type: 'button', class: 'secondary', onclick: () => set(() => { session.timeOpen = true; }) }, 'Zeit ändern')),
    x.moved || timeTouched ? h('p', { class: 'muted small' }, `Eingetragen ${when(entered)}.`) : null);

  const send = async (changes, done, afterOk) => {
    session.sending = true; rerender();
    const r = await ctx.actions.editGame(x.ref, changes, done);
    session.sending = false;
    if (r === 'ok') { session.ref = null; afterOk(); } else rerender();
  };

  const save = () => openSheet({
    title: `${sentence} · speichern?`,
    body: [h('p', {}, `${editText(diff, x, after, name)}. Elo-Werte, Plätze und Abzeichen werden neu berechnet.`)],
    actions: [{ label: 'Abbrechen' }, { label: 'Speichern', primary: true, onclick: () => {
      send([setChange(session.s.W, session.s.L, playedAt, name)], `Gespeichert: ${sentence}.`, () => ctx.navigate('spiel', { ref: x.ref }));
    } }],
  });

  const remove = () => openSheet({
    title: 'Spiel löschen?',
    body: [h('p', {}, `${resultSentence(x.winners, x.losers, name)} (${when(x.t)}) wird gelöscht und zählt nicht mehr. Wiederherstellen kann es nur die Verwaltung.`)],
    actions: [{ label: 'Abbrechen' }, { label: 'Löschen', primary: true, onclick: () => {
      send([{ action: 'void' }], 'Das Spiel ist gelöscht.', () => ctx.navigate('spiele'));
    } }],
  });

  return [
    head,
    h('p', { class: 'lead' }, 'Eingetragen: ', gameLink),
    pickGroups(ctx, session.s, order, s => set(() => { session.s = s; }), name),
    // the most common mistake, in one tap
    h('div', { class: 'menu-actions' }, h('button', { type: 'button', class: 'secondary', disabled: hint || session.sending ? true : null,
      onclick: () => set(() => { session.s = { W: session.s.L, L: session.s.W }; }) }, 'Sieger und Verlierer tauschen')),
    timeBox,
    status,
    h('div', { class: 'menu-actions enter-actions' },
      h('button', { type: 'button', disabled: canSave ? null : true, onclick: save },
        session.sending ? 'Wird gespeichert …' : 'Speichern …'),
      h('button', { type: 'button', class: 'secondary danger', disabled: session.sending ? true : null, onclick: remove }, 'Spiel löschen …')),
    h('p', { class: 'muted small' },
      access.until != null ? `Änderbar bis ${when(access.until)}.` : 'Als Verwaltung jederzeit änderbar.'),
  ];
}

function deniedText(a, cfg) {
  if (a.reason === 'late') return `Die ${hoursText(cfg)} zum Bearbeiten sind vorbei (bis ${fmt.date(a.until)}, ${fmt.time(a.until)} Uhr). Ein Fehler lässt sich jetzt über „Problem melden“ korrigieren.`;
  if (a.reason === 'player') return 'Bearbeiten kann ein Spiel nur, wer mitgespielt hat (mit seinem eigenen Google-Konto angemeldet), oder die Verwaltung. Ein Fehler lässt sich über „Problem melden“ korrigieren.';
  if (a.reason === 'source') return 'Nur Spiele aus dem Ergebnis-Formular lassen sich hier bearbeiten. Altdaten und Turnierspiele korrigiert die Verwaltung.';
  if (a.reason === 'account') return 'Zum Bearbeiten bitte mit Google anmelden.';
  return 'Das Bearbeiten in der App ist noch nicht eingerichtet. Ein Fehler lässt sich über „Problem melden“ korrigieren.';
}

function reportLink(ctx, x) {
  return h('p', {}, h('a', { class: 'button-link', ...linkTo(ctx, 'melden', { spiel: x.ref }) }, 'Fehler in diesem Spiel melden'));
}
