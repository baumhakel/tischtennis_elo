// Spiele bearbeiten (Phase 18d). Pure: no DOM, no network.
//
// An edit made in the app becomes correction rows (void, swap, replace) in the tab `app_corrections`, written by
// the gatekeeper Fotos.gs after the same checks as here. The raw game rows are never changed.
//
//   editAccess(dataset, game, email, now) → { ok: true, manager, until } | { ok: false, reason, until? }
//       reason: 'setup' (no photos_url) · 'source' (not a form entry) · 'account' (not signed in)
//             · 'player' (didn't play in it) · 'late' (more than edit_window_hours after the entry)
//   editChanges(before, after, nameOf) → { changes: [{ action, wrong, right }] } | { error: 'same' | 'shape' | 'mixed' }
//   changeText(changes, nameOf)        → „Clara statt Bernd, Sieger und Verlierer getauscht“ (for confirmations)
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
 * The correction rows that turn `before` into `after` ({ winners, losers } as player IDs, same size).
 * Players who stay must stay on their side (or all of them change sides: then one swap). A new player takes the
 * place of a removed one on the same side (replace, by display name). Anything else (teams mixed differently,
 * Einzel ↔ Doppel) can't be a correction: delete and enter again.
 */
export function editChanges(before, after, nameOf) {
  const n = before.winners.length;
  if (after.winners.length !== n || after.losers.length !== n || before.losers.length !== n) return { error: 'shape' };
  const all = ids => new Set(ids);
  const oldAll = [...before.winners, ...before.losers], newAll = [...after.winners, ...after.losers];
  if (all(newAll).size !== newAll.length) return { error: 'shape' };
  const sameSide = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  if (sameSide(before.winners, after.winners) && sameSide(before.losers, after.losers)) return { error: 'same' };

  const tryIt = swap => {
    // after the swap, the old winners stand where the new losers are
    const [W, L] = swap ? [before.losers, before.winners] : [before.winners, before.losers];
    const pairs = [];
    for (const [from, to] of [[W, after.winners], [L, after.losers]]) {
      const kept = from.filter(id => newAll.includes(id));
      if (!kept.every(id => to.includes(id))) return null;
      const out = from.filter(id => !newAll.includes(id)), add = to.filter(id => !oldAll.includes(id));
      if (out.length !== add.length) return null;
      out.forEach((id, i) => pairs.push([id, add[i]]));
    }
    return [...pairs.map(([w, r]) => ({ action: 'replace', wrong: nameOf(w), right: nameOf(r) })),
      ...(swap ? [{ action: 'swap', wrong: '', right: '' }] : [])];
  };
  const changes = tryIt(false) || tryIt(true);
  return changes ? { changes } : { error: 'mixed' };
}

/**
 * A game's app edits (loader: game.edits = [{ by, at, action, wrong, right }]) grouped per request (same account
 * and time): [{ by, at, changes }], oldest first.
 */
export function editGroups(edits) {
  const out = [];
  for (const e of edits || []) {
    const last = out.at(-1);
    if (last && last.by === e.by && last.at === e.at) last.changes.push(e);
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

/** „Clara statt Bernd · Sieger und Verlierer getauscht“ / „Spiel gelöscht“. */
export function changeText(changes) {
  if (changes.some(c => c.action === 'void')) return 'Spiel gelöscht';
  return changes.map(c => (c.action === 'swap' ? 'Sieger und Verlierer getauscht' : `${clean(c.right)} statt ${clean(c.wrong)}`)).join(' · ');
}
