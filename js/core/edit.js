// Spiele bearbeiten (Phase 18d). Pure: no DOM, no network.
//
// An edit made in the app becomes one row in the tab `app_corrections`, written by the gatekeeper Fotos.gs after
// the same checks as here: `set` with the whole result (winners, losers, played_at; since 2 Dec 2026), or `void`.
// Older app rows (swap, replace) are still read. The raw game rows are never changed.
//
//   editAccess(dataset, game, email, now) → { ok: true, manager, until } | { ok: false, reason, until? }
//       reason: 'setup' (no photos_url) · 'source' (not a form entry) · 'account' (not signed in)
//             · 'player' (didn't play in it) · 'late' (more than edit_window_hours after the entry)
//   editDiff(before, after)            → { same } | { players, swapped, replaced, kind, time } (texts: views/enter-logic.js)
//   setChange(W, L, playedAt, nameOf)  → the set row the app sends · checkSet(change, entered, idOf) → null | reason
//   changeText(changes)                → text of older swap / replace rows (game page)
import { parseTime, norm, clean } from './normalize.js';

export const MAX_CHANGES = 4;

/** IDs of the players whose google_accounts contain this e-mail. */
export function accountPlayers(players, email) {
  const mail = norm(email);
  if (!mail) return [];
  return [...players.values()].filter(p => (p.accounts || []).includes(mail)).map(p => p.id);
}

/** Is the e-mail in management_accounts? (same rule as app/forms.js canManage and Fotos.gs) */
export function isManager(config, email) {
  const list = config?.management_accounts;
  const mail = norm(email);
  return !!mail && Array.isArray(list) && list.some(x => norm(x) === mail);
}

/** When the game was entered (its Zeitstempel), as a sheet serial. */
export const enteredAt = game => parseTime(game.ref);

/**
 * May the signed-in account edit this game now? Players of the game within edit_window_hours of the entry,
 * the Verwaltung always. Only form entries (`Spiele`): Altdaten and tournament matches are fixed elsewhere.
 */
export function editAccess(dataset, game, email, now) {
  const cfg = dataset.config;
  if (!cfg.photos_url) return { ok: false, reason: 'setup' };
  if (!game || game.source !== 'spiele') return { ok: false, reason: 'source' };
  if (!norm(email)) return { ok: false, reason: 'account' };
  const hours = Number(cfg.edit_window_hours) >= 0 ? Number(cfg.edit_window_hours) : 24;
  const until = enteredAt(game) + hours / 24;
  if (isManager(cfg, email)) return { ok: true, manager: true, until: null };
  const mine = accountPlayers(dataset.players, email);
  if (![...game.winners, ...game.losers].some(id => mine.includes(id))) return { ok: false, reason: 'player' };
  if (!(now <= until)) return { ok: false, reason: 'late', until };
  return { ok: true, manager: false, until };
}

/**
 * What an edit changes (since 2 Dec 2026 an edit is one `set` row with the whole result). `before` and `after` are
 * { winners, losers, t } (player IDs, played time as a sheet serial).
 *   { same: true }  nothing changed
 *   { players: 'none' | 'swap' | 'replace' | 'kind' | 'mixed', swapped, replaced: [[out, in], …], kind, time }
 *   players: 'swap' / 'replace' as far as the change can be read that way (replace possibly with a swap),
 *   'kind' = Einzel ↔ Doppel (kind = the new one), 'mixed' = the same number of players, teams put together
 *   differently. time = the played time changed.
 */
export function editDiff(before, after) {
  const time = Math.abs((after.t ?? before.t) - before.t) > 1e-9;
  const sameSide = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const playersSame = sameSide(before.winners, after.winners) && sameSide(before.losers, after.losers);
  if (playersSame && !time) return { same: true };
  const out = { players: 'none', swapped: false, replaced: [], kind: null, time };
  if (playersSame) return out;
  const n = before.winners.length;
  if (after.winners.length !== n || after.losers.length !== n) return { ...out, players: 'kind', kind: after.winners.length > 1 ? 'doppel' : 'einzel' };
  const oldAll = [...before.winners, ...before.losers], newAll = [...after.winners, ...after.losers];
  const tryIt = swap => {
    // after the swap, the old winners stand where the new losers are
    const [W, L] = swap ? [before.losers, before.winners] : [before.winners, before.losers];
    const pairs = [];
    for (const [from, to] of [[W, after.winners], [L, after.losers]]) {
      const kept = from.filter(id => newAll.includes(id));
      if (!kept.every(id => to.includes(id))) return null;
      const gone = from.filter(id => !newAll.includes(id)), add = to.filter(id => !oldAll.includes(id));
      if (gone.length !== add.length) return null;
      gone.forEach((id, i) => pairs.push([id, add[i]]));
    }
    return pairs;
  };
  for (const swap of [false, true]) {
    const pairs = tryIt(swap);
    if (pairs) return { ...out, players: pairs.length ? 'replace' : 'swap', swapped: swap, replaced: pairs };
  }
  return { ...out, players: 'mixed' };
}

/** A valid result: 1 against 1 or 2 against 2, nobody twice. */
export function validResult(W, L) {
  const all = [...W, ...L];
  return W.length === L.length && (W.length === 1 || W.length === 2) && new Set(all).size === all.length;
}

/**
 * The row the app sends for an edit: { action: 'set', winners: [names], losers: [names], played_at }.
 * played_at: '' = the time of the entry, else „yyyy-mm-dd hh:mm:ss“ (wall-clock, not later than the entry).
 */
export const setChange = (W, L, playedAt, nameOf) => ({ action: 'set', winners: W.map(nameOf), losers: L.map(nameOf), played_at: playedAt || '' });

/**
 * The checks Fotos.gs makes on a set row (also used by the demo): names known, 1:1 or 2:2, nobody twice, the time
 * readable and not after the entry. → null or the reason in German.
 */
export function checkSet(change, enteredSerial, idOf) {
  const W = change.winners || [], L = change.losers || [];
  const unknown = [...W, ...L].find(n => !idOf(n));
  if (unknown) return `„${unknown}“ ist kein bekannter Spieler.`;
  if (!validResult(W.map(idOf), L.map(idOf))) return 'Es braucht einen oder zwei Sieger und gleich viele Verlierer, niemand doppelt.';
  if (change.played_at) {
    const t = parseTime(change.played_at);
    if (t == null) return 'Die Zeit ist nicht lesbar.';
    if (t > enteredSerial + 1e-9) return 'Die Zeit liegt nach dem Eintrag.';
  }
  return null;
}

/**
 * A game's app edits (loader: game.edits = [{ by, at, action, wrong, right }]) grouped per request (same account
 * and time): [{ by, at, changes }], oldest first.
 */
export function editGroups(edits) {
  const out = [];
  for (const e of edits || []) {
    const last = out.at(-1);
    // older swap / replace rows of one request share account and time; a set row stands alone
    if (last && e.action !== 'set' && last.changes[0].action !== 'set' && last.by === e.by && last.at === e.at) last.changes.push(e);
    else out.push({ by: e.by, at: e.at, changes: [e] });
  }
  return out;
}

/** Who made an edit, for the game page: the player of that account, „Verwaltung“, or „jemand“. */
export function editorName(dataset, email, nameOf) {
  const ids = accountPlayers(dataset.players, email);
  if (ids.length) return nameOf(ids[0]);
  return isManager(dataset.config, email) ? 'Verwaltung' : 'jemand';
}

/** Older app rows: „Clara statt Bernd · Sieger und Verlierer getauscht“ / „Spiel gelöscht“. */
export function changeText(changes) {
  if (changes.some(c => c.action === 'void')) return 'Spiel gelöscht';
  return changes.map(c => (c.action === 'swap' ? 'Sieger und Verlierer getauscht' : `${clean(c.right)} statt ${clean(c.wrong)}`)).join(' · ');
}
