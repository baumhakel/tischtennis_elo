// Spiel bearbeiten (Phase 18d, #/bearbeiten?ref=<game_ref>): the players of a game (within edit_window_hours of
// the entry) and the Verwaltung fix a wrongly entered result themselves. The game is shown as chips like on
// „Ergebnis eintragen“. A change becomes correction rows (core/edit.js editChanges), sent through the gatekeeper
// Fotos.gs into `app_corrections`. „Spiel löschen“ sends a void. Teams mixed differently and Einzel ↔ Doppel
// can't be a correction: delete and enter again. The picks live in this module for the session (not in the URL).
import { h, render } from '../ui/dom.js';
import * as fmt from '../ui/format.js';
import { openSheet } from '../ui/sheet.js';
import { viewHead } from './common.js';
import { findGame } from './game-query.js';
import { linkTo } from './games.js';
import { pick, complete, resultSentence } from './enter-logic.js';
import { editChanges, changeText } from '../core/edit.js';
import { avatar } from '../ui/avatar.js';

const session = { ref: null, s: null, sending: false };

export default {
  id: 'bearbeiten',
  title: 'Spiel bearbeiten',
  mount(el, ctx) {
    let last = ctx;
    const update = c => { last = c; render(el, page(c, () => update(last))); };
    update(ctx);
    return { update, unmount() {} };
  },
};

const hoursText = cfg => { const n = Number(cfg.edit_window_hours); return n === 1 ? 'eine Stunde' : `${fmt.int(n)} Stunden`; };
const info = cfg => [
  `Wer in einem Spiel mitgespielt hat, kann es bis ${hoursText(cfg)} nach dem Eintragen hier korrigieren: Sieger und Verlierer tauschen, einen falschen Spieler ersetzen oder das Spiel löschen. Die Verwaltung kann das immer.`,
  'Das eingetragene Spiel selbst bleibt dabei unverändert. Die Änderung wird als Korrektur gespeichert, mit deinem Namen. Elo-Werte, Plätze und Abzeichen werden danach neu berechnet.',
];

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
  const when = `${fmt.date(x.t)}, ${fmt.time(x.t)} Uhr`;
  const gameLink = h('a', { class: 'inline-link', ...linkTo(ctx, 'spiel', { ref: x.ref }) }, `${resultSentence(x.winners, x.losers, name)} (${when})`);
  const access = ctx.actions.editAccess ? ctx.actions.editAccess(x) : { ok: false, reason: 'setup' };
  if (!access.ok) return [head, h('p', { class: 'lead' }, gameLink), h('p', {}, deniedText(access, ds.config)), reportLink(ctx, x)];

  if (session.ref !== x.ref) { session.ref = x.ref; session.s = { W: [...x.winners], L: [...x.losers] }; }
  const size = x.winners.length;
  const set = fn => { fn(); rerender(); };

  // the game's players first (also inactive ones), then the active players by name
  const inGame = [...x.winners, ...x.losers];
  const others = [...ds.players.values()].filter(p => p.active && !inGame.includes(p.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'de')).map(p => p.id);
  const order = [...inGame, ...others];

  const group = (side, label) => {
    const mine = session.s[side], other = session.s[side === 'W' ? 'L' : 'W'];
    return h('section', { class: 'pick-group' },
      h('h3', {}, label, h('span', { class: 'muted small' }, ` · ${mine.length} von ${size}`)),
      h('div', { class: 'pick-chips', role: 'group', 'aria-label': label }, order.map(id => h('button', {
        type: 'button', class: 'chip pick' + (mine.includes(id) ? ' on' : '') + (other.includes(id) ? ' elsewhere' : ''),
        'aria-pressed': String(mine.includes(id)),
        onclick: () => set(() => { session.s = pick(session.s, side, id, size); }),
      }, avatar(ctx, id, { size: 24 }), name(id), id === ctx.me.id ? h('span', { class: 'muted' }, ' (ich)') : null))));
  };

  const ready = complete(session.s, size);
  const diff = ready ? editChanges(x, { winners: session.s.W, losers: session.s.L }, name) : null;
  const status = !ready
    ? h('p', { class: 'muted' }, size === 2 ? 'Wähle je zwei Spieler für Sieger und Verlierer.' : 'Wähle den Sieger und den Verlierer.')
    : diff.error === 'same' ? h('p', { class: 'muted' }, 'Noch nichts geändert. Tippe auf die Spieler, um das Ergebnis zu korrigieren.')
    : diff.error ? h('p', { class: 'hint' }, 'So lässt sich das Spiel nicht korrigieren, weil die Teams anders gemischt sind. Bitte das Spiel löschen und neu eintragen.')
    : h('section', { class: 'preview' }, h('h2', {}, resultSentence(session.s.W, session.s.L, name)), h('p', { class: 'small' }, changeText(diff.changes)));

  const send = async (changes, done, after) => {
    session.sending = true; rerender();
    const r = await ctx.actions.editGame(x.ref, changes, done);
    session.sending = false;
    if (r === 'ok') { session.ref = null; after(); } else rerender();
  };

  const save = () => openSheet({
    title: `${resultSentence(session.s.W, session.s.L, name)} · speichern?`,
    body: [h('p', {}, `${changeText(diff.changes)}. Elo-Werte, Plätze und Abzeichen werden neu berechnet.`)],
    actions: [{ label: 'Abbrechen' }, { label: 'Speichern', primary: true, onclick: () => {
      send(diff.changes, `Gespeichert: ${resultSentence(session.s.W, session.s.L, name)}.`, () => ctx.navigate('spiel', { ref: x.ref }));
    } }],
  });

  const remove = () => openSheet({
    title: 'Spiel löschen?',
    body: [h('p', {}, `${resultSentence(x.winners, x.losers, name)} (${when}) wird gelöscht und zählt nicht mehr. Wiederherstellen kann es nur die Verwaltung.`)],
    actions: [{ label: 'Abbrechen' }, { label: 'Löschen', primary: true, onclick: () => {
      send([{ action: 'void', wrong: '', right: '' }], 'Das Spiel ist gelöscht.', () => ctx.navigate('spiele'));
    } }],
  });

  return [
    head,
    h('p', { class: 'lead' }, 'Eingetragen: ', gameLink),
    group('W', 'Gewonnen'),
    group('L', 'Verloren'),
    // the most common mistake, in one tap
    h('div', { class: 'menu-actions' }, h('button', { type: 'button', class: 'secondary', disabled: !ready || session.sending ? true : null,
      onclick: () => set(() => { session.s = { W: session.s.L, L: session.s.W }; }) }, 'Sieger und Verlierer tauschen')),
    status,
    h('div', { class: 'menu-actions enter-actions' },
      h('button', { type: 'button', disabled: !diff?.changes || session.sending ? true : null, onclick: save },
        session.sending ? 'Wird gespeichert …' : 'Speichern …'),
      h('button', { type: 'button', class: 'secondary danger', disabled: session.sending ? true : null, onclick: remove }, 'Spiel löschen …')),
    h('p', { class: 'muted small' },
      `${size === 2 ? 'Einzel statt Doppel' : 'Doppel statt Einzel'}? Dann das Spiel löschen und neu eintragen. `,
      access.until != null ? `Änderbar bis ${fmt.date(access.until)}, ${fmt.time(access.until)} Uhr.` : 'Als Verwaltung jederzeit änderbar.'),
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
