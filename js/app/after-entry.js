// After entering something (Phase 17, generalised in Phase 18a). The app reads the sheet again and says whether
// the entry arrived. Three ways in:
//   opened()             a link to the Ergebnis form was tapped: check when the app is visible again
//   sent()               the app sent a result itself (io/forms.js): check after FIRST_MS and once more after RETRY_MS
//   manage(request, how) a Verwaltung action: how = 'opened' (pre-filled form in the browser, check on return)
//                        or 'sent' (demo: checked like sent()). Arrival = a new row in management_log for that action.
// A new game is marked briefly in Letzte Spiele and announced in a small notice. If nothing arrived:
// „Noch nicht angekommen“ with „Aktualisieren“. No DOM: main.js wires the events, ui/shell.js draws the notice.
// Phase 18d: when the signed-in account may edit the one new game (undoable), the notice offers „Rückgängig“ and
// stays UNDO_MS instead of FRESH_MS (app/edit.js does the undo).
//
//   state.notice = null | { kind: 'arrived', refs, undo? } | { kind: 'missing', text? } | { kind: 'checking', text? }
//                | { kind: 'done', text } | { kind: 'refused', text }   (Verwaltung)
//                | { kind: 'sent', text } | { kind: 'offline' }        (set by app/submit.js)
//   state.fresh  = null | [game_ref…]     games to mark in the lists, cleared after FRESH_MS
import { reasonText } from '../core/manage.js';
import { UNDO_MS } from './edit.js';

export const WAIT_MS = 30 * 60 * 1000;     // a form opened longer ago than this is forgotten
export const FRESH_MS = 8000;              // how long a new game (or a done notice) stays
export const FIRST_MS = 1500;              // sent from the app: first look at the sheet after this …
export const RETRY_MS = 4000;              // … and once more after this if it isn't there yet

/** Games in `games` whose game_ref was not in `before` (form entries only: Altdaten never arrive by form). */
export function arrivedGames(before, games) {
  return games.filter(g => g.source === 'spiele' && !before.has(g.ref));
}

/**
 * Did a tournament result arrive? request = { tournament, nr }, before = Set of 'row' numbers of result rows known
 * when it was sent. → { ok, text } or null (nothing new yet). A new row that is not valid → the reason.
 */
export function tournamentOutcome(request, ds, before) {
  const T = ds?.tournaments?.find(t => t.id === request.tournament);
  const fresh = (T?.entries || []).filter(e => e.nr === request.nr && !before.has(e.row)).at(-1);
  if (!fresh) return null;
  const m = T.matches?.find(x => x.nr === request.nr);
  if (m?.result?.row === fresh.row) return { ok: true, text: `Spiel ${request.nr} ist eingetragen.`, tournament: T.id, nr: request.nr };
  const issue = T.issues.find(i => i.row === fresh.row);
  return { ok: false, text: `Angekommen, aber nicht gewertet: ${issue ? issue.text.replace(/^Spiel \d+: /, '') : 'unbekannter Grund'}` };
}

/** Phase 18d: exactly one new game, and it is the result this app sent ({ winners, losers }, any order within a side). */
export function isMine(result, fresh) {
  if (!result || fresh.length !== 1) return false;
  const g = fresh[0], same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  return same(g.winners, result.winners) && same(g.losers, result.losers);
}

const tournamentRows = ds => new Set((ds?.tournaments || []).flatMap(t => (t.entries || []).map(e => e.row)));

/**
 * What a Verwaltung action did, from the log rows written since it was sent: { ok, text } or null (nothing yet).
 * request = { action, done } (done = the text for success, core/manage.js doneText).
 */
export function manageOutcome(request, newRows) {
  const row = newRows.filter(r => r.action === request.action).at(-1);
  if (!row) return null;
  return /^ok$/i.test(row.status) ? { ok: true, text: request.done } : { ok: false, text: `Nicht geändert: ${reasonText(row.status)}` };
}

/**
 * @param {{ store, refresh: () => Promise<boolean>, hasToken: () => boolean, undoable?: (refs: string[]) => boolean,
 *           clock?: () => number, later?: (fn, ms) => any }} o
 */
export function createAfterEntry({ store, refresh, hasToken, undoable = () => false, clock = Date.now, later = setTimeout }) {
  let pending = null;   // { at, before: Set<game_ref>, logLen, request? }

  function capture(request = null) {
    const ds = store.get().data.model?.dataset;
    if (!ds) return false;
    pending = { at: clock(), before: new Set(ds.games.map(g => g.ref)), logLen: (ds.log || []).length, request,
      tourRows: request?.tournament ? tournamentRows(ds) : null };
    return true;
  }

  const finish = (notice, fresh = null) => {
    pending = null;
    store.set({ notice, ...(fresh ? { fresh } : {}) });
    if (notice.kind === 'refused') return;   // a refusal stays until it is closed
    later(() => {
      const s = store.get();
      if (fresh && s.fresh === fresh) store.set({ fresh: null });
      if (!notice.undo && (s.notice === notice || (fresh && s.notice?.refs === fresh))) store.set({ notice: null });
    }, FRESH_MS);
    if (notice.undo) later(() => { if (store.get().notice?.refs === fresh) store.set({ notice: null }); }, UNDO_MS);
  };

  /** Did it arrive? Announces it if so. final: say „missing“ if not. */
  function check(final = true) {
    if (!pending) { store.set({ notice: null }); return false; }
    const ds = store.get().data.model?.dataset;
    if (pending.request?.tournament) {
      const out = tournamentOutcome(pending.request, ds, pending.tourRows);
      if (out) { finish({ kind: out.ok ? 'done' : 'refused', text: out.text }); return true; }
      if (final) store.set({ notice: { kind: 'missing', text: 'Das Turnierergebnis ist noch nicht angekommen.' } });
      return false;
    }
    if (pending.request) {
      const out = ds ? manageOutcome(pending.request, (ds.log || []).slice(pending.logLen)) : null;
      if (out) { finish({ kind: out.ok ? 'done' : 'refused', text: out.text }); return true; }
      if (final) store.set({ notice: { kind: 'missing', text: 'Noch keine Änderung angekommen.' } });
      return false;
    }
    const fresh = arrivedGames(pending.before, ds?.games || []);
    if (fresh.length) {
      const refs = fresh.map(g => g.ref);
      // only when the app sent it (pending.sent): a game entered in the form is no „Rückgängig“ of the app
      finish({ kind: 'arrived', refs, ...(isMine(pending.result, fresh) && undoable(refs) ? { undo: true } : {}) }, refs);
      return true;
    }
    if (final) store.set({ notice: { kind: 'missing' } });
    return false;
  }

  async function reload() {
    store.set({ notice: { kind: 'checking' } });
    await refresh();
    check();
  }

  /** Sent from the app: look after FIRST_MS, and once more after RETRY_MS. */
  function watchSent(text) {
    store.set({ notice: { kind: 'checking', text } });
    let tries = 0;
    const step = async () => {
      if (!pending) return;
      await refresh();
      if (!pending) return;
      if (!check(++tries >= 2) && tries < 2) later(step, RETRY_MS);
    };
    later(step, FIRST_MS);
  }

  return {
    get pending() { return pending; },
    /** A link to the Ergebnis form was tapped. */
    opened() {
      if (!capture()) return;
      if (store.get().notice?.kind === 'missing') store.set({ notice: null });
    },
    /** The app is about to send a result itself (call before sending: the games known now are the „before“). */
    sending(result = null) { const ok = capture(); if (ok && result) pending.result = result; return ok; },
    /** The app is about to send a tournament result ({ tournament, nr }). */
    tournamentSending(request) { return capture(request); },
    /** The result was sent: check the sheet shortly. */
    sent() { if (pending) watchSent('Gesendet · wird geprüft …'); },
    /** Sending failed: forget it. */
    failed() { pending = null; },
    /** A Verwaltung action: 'opened' = pre-filled form in the browser (checked on return), 'sent' = sent by the app (demo). */
    manage(request, how = 'opened') {
      if (!capture(request)) return;
      if (how === 'sent') watchSent('Wird geprüft …');
      else if (store.get().notice?.kind === 'missing') store.set({ notice: null });
    },
    /** The app is visible again. Returns true when it took care of the refresh (so the usual one can skip). */
    onVisible() {
      if (!pending) return false;
      if (clock() - pending.at > WAIT_MS) { pending = null; store.set({ notice: null }); return false; }
      if (!hasToken()) return false;
      reload();
      return true;
    },
    /** „Aktualisieren“ in the notice. */
    retry() { if (pending) reload(); },
    dismiss() { pending = null; store.set({ notice: null }); },
  };
}
