// Spiele bearbeiten und Rückgängig (Phase 18d). The edit goes to the gatekeeper Fotos.gs (io/photos.js edit),
// which checks the rules and writes correction rows into `app_corrections`. Its answer is synchronous, so the
// app then reads the sheet once and shows the change. No DOM: ui/shell.js draws the notice.
//
//   createEdit({ store, client, refresh, later? })
//     → { send(ref, changes, { done }) → 'ok' | 'refused' | 'offline' | 'unavailable' }
//   UNDO_MS: how long the „Angekommen“ notice with „Rückgängig“ stays (app/after-entry.js)

export const UNDO_MS = 60000;
const DONE_MS = 8000;

/**
 * @param {{ store, client: { edit(ref, changes): Promise<void> } | null, refresh: () => Promise<any>, later?: (fn, ms) => any }} o
 */
export function createEdit({ store, client, refresh, later = (fn, ms) => setTimeout(fn, ms) }) {
  let busy = false;
  return {
    get busy() { return busy; },
    async send(ref, changes, { done = 'Gespeichert.', checking = 'Wird gespeichert …' } = {}) {
      if (!client || busy) return 'unavailable';
      busy = true;
      store.set({ notice: { kind: 'checking', text: checking } });
      try {
        await client.edit(ref, changes);
      } catch (e) {
        busy = false;
        if (e?.kind === 'offline') { store.set({ notice: { kind: 'offline' } }); return 'offline'; }
        store.set({ notice: { kind: 'refused', text: `Nicht geändert: ${e?.message || 'unbekannter Fehler'}` } });
        return 'refused';
      }
      try { await refresh(); } catch { /* the rows are written; the next refresh shows them */ }
      busy = false;
      const notice = { kind: 'done', text: done };
      store.set({ notice, fresh: null });
      later(() => { if (store.get().notice === notice) store.set({ notice: null }); }, DONE_MS);
      return 'ok';
    },
  };
}
