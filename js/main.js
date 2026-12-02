// Boot: wires the modules together. The only file that knows about all of them.
import { CLIENT_ID, SPREADSHEET_ID, SHEET_TIMEZONE, APP_VERSION } from './config.js';
import { nowSerial, clean } from './core/normalize.js';
import { resolveFilters, visible, resolveFocus } from './core/filters.js';
import { createAuth } from './io/auth.js';
import { batchGet } from './io/sheets.js';
import { loadCache, saveCache, clearCache } from './io/cache.js';
import { demoRaw, demoAuth, demoForms } from './io/demo.js';
import { createStore, initialState } from './app/store.js';
import { parseHash, formatHash } from './app/url.js';
import { createPipeline } from './app/pipeline.js';
import { createAfterEntry } from './app/after-entry.js';
import { createSubmit, formTransport, demoTransport } from './app/submit.js';
import { createPhotos } from './app/photos.js';
import { createEdit } from './app/edit.js';
import { editAccess } from './core/edit.js';
import { photoClient } from './io/photos.js';
import { readPhotos, writePhoto, deletePhotos, prunePhotos } from './io/photo-cache.js';
import { demoPhotoClient } from './io/demo-photos.js';
import { createInstall } from './app/install.js';
import { createUsage } from './app/usage.js';
import { createRouter } from './app/router.js';
import { createShell } from './ui/shell.js';
import { modelFor } from './app/modes.js';
import { windowModel } from './app/window.js';
import { windowRange } from './core/window.js';
import { viewById } from './views/index.js';
import { loadMe, saveMe, resolveMe } from './app/me.js';
import { scheduleAchievements, peekAchievements } from './app/achievements.js';
import { scheduleForecast, peekForecast } from './app/forecast.js';
import { scheduleLab } from './app/lab.js';
import { visibleTournaments } from './app/tournaments.js';

const demoParam = new URLSearchParams(location.search).get('demo');
const demo = demoParam !== null;
// Phase 18: a tournament with status „test“ is only shown with ?turniertest (trying the day out beforehand)
const turnierTest = new URLSearchParams(location.search).has('turniertest');
const now = () => nowSerial(SHEET_TIMEZONE);

// ── dependencies (demo mode swaps Google and the cache for stand-ins) ──
const auth = demo ? demoAuth() : createAuth({ clientId: CLIENT_ID });
// demo: what was „sent“ from the app is added to the made-up data (io/demo.js demoForms)
const demoBox = demo ? demoForms(SHEET_TIMEZONE) : null;
const fetchRaw = demo
  ? async () => demoBox.apply(demoRaw(SHEET_TIMEZONE, demoParam))
  : token => batchGet({ token, spreadsheetId: SPREADSHEET_ID });
let memo = null;
const cache = demo
  ? { load: async () => memo, save: async e => { memo = e; return true; } }
  : { load: loadCache, save: saveCache };

// ── state, with the URL as the source of view, params and filters ──
const store = createStore({ ...initialState(), ...parseHash(location.hash), auth: auth.state(), me: loadMe() });
const pipeline = createPipeline({ store, auth, fetchRaw, cache, now });
// after entering a result: refresh on return and say whether the game arrived (app/after-entry.js)
const install = createInstall({ store });
// usage counting (app/usage.js): only once the Nutzung form is set in config, and not when switched off here
let storage;
try { storage = window.localStorage; storage.getItem('x'); } catch { const m = new Map(); storage = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; }
const usage = createUsage({ storage, version: APP_VERSION, onChange: u => store.set({ usage: u }) });   // early: the browser may offer installing right away
// Phase 18d: may the signed-in account change this game now? (core/edit.js; Fotos.gs checks the same again)
const access = game => {
  const ds = store.get().data.model?.dataset;
  return ds ? editAccess(ds, game, store.get().auth.email, now()) : { ok: false, reason: 'setup' };
};
const afterEntry = createAfterEntry({ store, refresh: () => pipeline.refresh(), hasToken: () => !!auth.getToken(),
  undoable: refs => { const g = store.get().data.model?.dataset.games.find(x => x.ref === refs[0]); return !!g && access(g).ok; } });
// entering in the app (Phase 18a): results and reports as form responses, Verwaltung via the pre-filled form
const submit = createSubmit({ store, afterEntry, storage, transport: demo ? demoTransport(demoBox) : formTransport() });
// photos (Phase 18b): images cached forever on the device
const currentDataset = () => store.get().data.model?.dataset || null;
// the web app of Fotos.gs (demo: drawn in the browser). Phase 18d: game edits and „Rückgängig“ go through it too
const photoBackend = demo ? demoPhotoClient(demoBox, currentDataset)
  : photoClient({ url: () => currentDataset()?.config.photos_url, token: () => auth.getToken() });
const edit = createEdit({ store, client: photoBackend, refresh: () => pipeline.refresh() });
const photos = createPhotos({
  store, storage, nowSerial: now, refresh: () => pipeline.refresh(),
  client: photoBackend,
  cache: demo
    ? (() => { const m = new Map(); return { read: async ks => new Map(ks.filter(k => m.has(k)).map(k => [k, m.get(k)])), write: async (k, b) => { m.set(k, b); }, remove: async ks => ks.forEach(k => m.delete(k)), prune: async () => 0 }; })()
    : { read: readPhotos, write: writePhoto, remove: deletePhotos, prune: prunePhotos },
});

const actions = {
  /** filters (optional): patch of the global filters, e.g. { focus: [...] } to highlight players. */
  navigate(view, params = {}, filters = null) {
    shell?.closeMenu();
    store.set({ view, params, replaceParams: true, ...(filters ? { filters } : {}) });
    document.getElementById('view')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  },
  setParams: patch => store.set({ params: patch }),
  setFilters: patch => store.set({ filters: patch }),
  /** „Ich“ on this device (app/me.js): stored in localStorage only. */
  setMe(me) { saveMe(me); store.set({ me }); },
  async signIn() {
    try { await auth.signIn(); await pipeline.refresh(); }
    catch (e) {
      if (e?.kind !== 'popup_closed') store.set({ data: { error: e?.message || 'Anmeldung fehlgeschlagen.' } });
    }
  },
  refresh: () => (auth.getToken() ? pipeline.refresh() : actions.signIn()),
  install: () => { usage.count('aktion:installieren'); install.prompt(); },
  setUsageOff: off => usage.setOff(off),
  sendResult: (winners, losers) => submit.result(winners, losers),
  recentResult: (winners, losers) => submit.recentResult(winners, losers),
  sendSupport: answers => submit.support(answers),
  sendTournament: (id, match, sets) => submit.tournament(id, match, sets),   // Phase 18
  managementUrl: (action, fields) => submit.managementUrl(action, fields),
  managementOpened: (action, fields) => submit.managementOpened(action, fields),
  managementDemo: (action, fields) => submit.managementDemo(action, fields),
  uploadPhoto: o => photos.upload(o),
  /** A short message in the notice above the bottom bar (photos uploaded, deleted …). */
  notify(text) {
    const notice = { kind: 'sent', text };
    store.set({ notice });
    setTimeout(() => { if (store.get().notice === notice) store.set({ notice: null }); }, 6000);
  },
  removePhoto: id => photos.remove(id),
  /** Phase 18d: may the signed-in account change this game now? → core/edit.js editAccess */
  editAccess: game => access(game),
  /** Phase 18d: changes = [{ action: 'set', winners, losers, played_at }] or [{ action: 'void' }] → 'ok' | 'refused' | 'offline' | 'unavailable' */
  editGame: (ref, changes, done) => edit.send(ref, changes, { done }),
  /** Phase 18d: „Rückgängig“ in the notice after a result arrived: deletes that game. */
  async undo(ref) {
    const g = store.get().data.model?.dataset.games.find(x => x.ref === ref);
    if (!g) return 'unavailable';
    const r = await edit.send(ref, [{ action: 'void' }],
      { done: 'Rückgängig gemacht, das Spiel ist gelöscht.', checking: 'Wird rückgängig gemacht …' });
    if (r === 'ok') submit.forget(g.winners, g.losers);
    return r;
  },
  setWinnerPhoto: (id, tournament) => photos.setWinner(id, tournament),   // Phase 18
  setFaces: on => photos.setFaces(on),
  facesOn: () => photos.faces(),
  noticeRetry: () => afterEntry.retry(),
  noticeDismiss: () => afterEntry.dismiss(),
  signOut() { auth.signOut(); store.set({ data: { needsSignIn: true } }); },
  async clearCache() {
    await clearCache();
    memo = null;
    store.set({ data: { error: null } });
    pipeline.refresh();
  },
};

let shell = null;
shell = createShell(document.getElementById('app'), { store, actions });

const router = createRouter({
  store,
  el: shell.viewEl,
  renderEmpty: shell.renderEmpty,
  renderEmptyWindow: shell.renderEmptyWindow,
  makeCtx(state) {
    const base = state.data.model;
    if (!base) return null;
    const filters = resolveFilters(state.filters, base.dataset.config);
    const full = modelFor(base, filters.mode);          // views only ever see the current mode's model
    const def = viewById(state.view);
    const range = def?.zeit ? windowRange(filters.range, full.stats.now) : null;
    const model = range ? windowModel(full, range) : full;   // Zeitraum: the games in the window (core/window.js)
    const t = model.stats.now;
    const names = new Map([...model.dataset.players.values()].map(p => [p.id, clean(p.name)]));
    const vis = visible(model.dataset, model.elo, filters, t);
    const me = resolveMe(state.me, base.dataset.players, state.auth.email);
    return {
      badges: peekAchievements(base),                       // null until computed in the background
      forecast: peekForecast(full),                         // Prognose of this mode, null until ready
      badgeSeen: me.id && me.id in bootSeen ? bootSeen[me.id] : Infinity,   // „neu“ = earned after this
      state, model, baseModel: base, fullModel: full, mode: filters.mode, filters, params: state.params, now: t, names,
      window: range ? { ...range, empty: model.dataset.games.length === 0 } : null,
      visible: vis, me, fresh: new Set(state.fresh || []),
      photos: photos.view(base.dataset, state),             // Phase 18b: photos and faces (app/photos.js)
      tournaments: visibleTournaments(base.dataset, turnierTest),   // Phase 18: { list, active }
      focus: resolveFocus(filters, model.elo, vis, model.dataset.config, me.id),
      navigate: actions.navigate, setParams: actions.setParams, setFilters: actions.setFilters, actions,
    };
  },
});

// URL ↔ state: a view change adds a history entry (back button), filter/param changes replace it.
let writing = false;
store.subscribe((s, prev) => {
  const hash = formatHash(s);
  if (hash === location.hash || (hash === '#/dashboard' && !location.hash)) return;
  writing = true;
  // inApp marks entries the app pushed itself, so „‹ Zurück“ knows whether history.back() stays in the app
  if (s.view !== prev.view) history.pushState({ inApp: true }, '', hash); else history.replaceState(history.state, '', hash);
  writing = false;
});
window.addEventListener('hashchange', () => { if (!writing) store.set({ ...parseHash(location.hash), replaceParams: true }); });
window.addEventListener('popstate', () => store.set({ ...parseHash(location.hash), replaceParams: true }));

// ── Abzeichen: computed in the background once the data is shown (app/achievements.js) ──
// „neu“ marker: what was seen when the app started (per player); the first time nothing is „neu“.
const bootSeen = { ...(store.get().me.seen?.badges || {}) };
function markSeen() {
  const s = store.get(), base = s.data.model, A = peekAchievements(base);
  if (!A) return;
  const me = resolveMe(s.me, base.dataset.players, s.auth.email);
  if (!me.id) return;
  const t = A.players.get(me.id)?.earned.at(-1)?.t ?? 0;
  const seen = s.me.seen?.badges || {};
  if (!(me.id in bootSeen)) bootSeen[me.id] = seen[me.id] ?? t;
  if (seen[me.id] !== t) actions.setMe({ ...s.me, seen: { ...s.me.seen, badges: { ...seen, [me.id]: t } } });
}
store.subscribe((s, prev) => {
  if (s.data.model && s.data.model !== prev.data.model) {
    scheduleAchievements(s.data.model, base => {
      if (store.get().data.model === base) store.set({ data: { badgesFor: base } });
      markSeen();
    });
  } else if (s.me !== prev.me || s.auth.email !== prev.auth.email) markSeen();
  // photos: every profile picture in one go after the data is shown, and the device cache kept in size
  if (s.data.model && s.data.model !== prev.data.model) {
    const ds = s.data.model.dataset;
    (window.requestIdleCallback || (fn => setTimeout(fn, 200)))(() => { photos.prefetchAvatars(ds); photos.prune(ds); });
  }
  // Prognose of the current mode, in a worker (app/forecast.js); also after a mode change
  if (s.data.model && (s.data.model !== prev.data.model || s.filters.mode !== prev.filters.mode)) {
    const base = s.data.model;
    const full = modelFor(base, resolveFilters(s.filters, base.dataset.config).mode);
    scheduleForecast(full, marker => { if (store.get().data.model === base) store.set({ data: { forecastFor: marker } }); });
  }
  // Labor bootstrap: only while the Labor page is open (app/lab.js; no-op once started for this model)
  if (s.data.model && s.view === 'labor') {
    const base = s.data.model;
    const full = modelFor(base, resolveFilters(s.filters, base.dataset.config).mode);
    scheduleLab(full, marker => { if (store.get().data.model === base) store.set({ data: { labFor: marker } }); });
  }
});

// auth state into the store
auth.onChange(a => store.set({ auth: a }));

// reload when the app comes back to the foreground and the data is older than auto_refresh_seconds
// (links to the Ergebnis form carry data-form="ergebnis"; after one was tapped, the return refreshes at once)
document.addEventListener('click', e => {
  const form = e.target.closest?.('a[data-form]')?.dataset.form;
  if (!form) return;
  usage.count('aktion:formular-' + form);
  if (form === 'ergebnis') afterEntry.opened();
}, true);
// usage: every view opened, plus the actions other modules announce with a „tt-usage“ event (share, Tisch preview)
document.addEventListener('tt-usage', e => usage.count('aktion:' + e.detail));
usage.count(store.get().view);
let usageCfg = null;
store.subscribe((s, prev) => {
  if (s.view !== prev.view) usage.count(s.view);
  const cfg = s.data.model?.dataset.config;
  if (cfg && cfg !== usageCfg) { usageCfg = cfg; usage.configure(cfg); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  usage.flush();
  if (afterEntry.onVisible()) return;
  if (!auth.getToken()) return;
  const cfg = store.get().data.model?.dataset.config;
  pipeline.refreshIfStale(cfg ? cfg.auto_refresh_seconds : 0);
});

router.start();
auth.init();
pipeline.boot();
