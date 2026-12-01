// Phase 18d: Spiele bearbeiten und Rückgängig.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../js/core/loader.js';
import { demoRaw, demoForms, DEMO_EMAIL, APP_CORRECTIONS_HEADER } from '../js/io/demo.js';
import { editAccess, editChanges, changeText, editGroups, editorName, accountPlayers } from '../js/core/edit.js';
import { createAfterEntry, isMine } from '../js/app/after-entry.js';
import { createEdit, UNDO_MS } from '../js/app/edit.js';
import { createStore, initialState } from '../js/app/store.js';
import { parseTime } from '../js/core/normalize.js';

const TZ = 'Europe/Vienna';
const nameOf = id => ({ a: 'Anna', b: 'Bernd', c: 'Clara', d: 'David', e: 'Elif' }[id] ?? id);

test('editChanges: swap, replace, replace on the other side with a swap, refusals', () => {
  const g = { winners: ['a'], losers: ['b'] };
  assert.deepEqual(editChanges(g, { winners: ['b'], losers: ['a'] }, nameOf).changes, [{ action: 'swap', wrong: '', right: '' }]);
  assert.deepEqual(editChanges(g, { winners: ['a'], losers: ['c'] }, nameOf).changes, [{ action: 'replace', wrong: 'Bernd', right: 'Clara' }]);
  // Anna really lost against Clara (not Bernd): replace and swap
  assert.deepEqual(editChanges(g, { winners: ['c'], losers: ['a'] }, nameOf).changes,
    [{ action: 'replace', wrong: 'Bernd', right: 'Clara' }, { action: 'swap', wrong: '', right: '' }]);
  assert.deepEqual(editChanges(g, { winners: ['c'], losers: ['d'] }, nameOf).changes,
    [{ action: 'replace', wrong: 'Anna', right: 'Clara' }, { action: 'replace', wrong: 'Bernd', right: 'David' }]);
  assert.equal(editChanges(g, g, nameOf).error, 'same');
  assert.equal(editChanges(g, { winners: ['a', 'c'], losers: ['b', 'd'] }, nameOf).error, 'shape');
  const d = { winners: ['a', 'b'], losers: ['c', 'd'] };
  assert.equal(editChanges(d, { winners: ['b', 'a'], losers: ['d', 'c'] }, nameOf).error, 'same');
  assert.deepEqual(editChanges(d, { winners: ['c', 'd'], losers: ['a', 'b'] }, nameOf).changes, [{ action: 'swap', wrong: '', right: '' }]);
  assert.deepEqual(editChanges(d, { winners: ['a', 'e'], losers: ['c', 'd'] }, nameOf).changes, [{ action: 'replace', wrong: 'Bernd', right: 'Elif' }]);
  assert.equal(editChanges(d, { winners: ['a', 'c'], losers: ['b', 'd'] }, nameOf).error, 'mixed');
  assert.equal(changeText([{ action: 'replace', wrong: 'Bernd', right: 'Clara' }, { action: 'swap' }]), 'Clara statt Bernd · Sieger und Verlierer getauscht');
  assert.equal(changeText([{ action: 'void' }]), 'Spiel gelöscht');
});

test('editAccess: players within the window, the Verwaltung always, only form entries', () => {
  const raw = demoRaw(TZ);
  const ds = load(raw);
  const clara = [...ds.players.values()].find(p => p.accounts.includes(DEMO_EMAIL)).id;
  const mine = ds.games.filter(g => g.source === 'spiele' && [...g.winners, ...g.losers].includes(clara)).at(-1);
  const other = ds.games.filter(g => g.source === 'spiele' && ![...g.winners, ...g.losers].includes(clara)).at(-1);
  const t0 = parseTime(mine.ref);
  // the demo account is in management_accounts: always
  assert.equal(editAccess(ds, mine, DEMO_EMAIL, t0 + 10).ok, true);
  assert.equal(editAccess(ds, other, DEMO_EMAIL, t0 + 10).manager, true);
  // as a plain player
  const plain = { ...ds, config: { ...ds.config, management_accounts: null } };
  assert.deepEqual(accountPlayers(ds.players, 'DEMO@beispiel.at'), [clara]);
  const a = editAccess(plain, mine, DEMO_EMAIL, t0 + 0.5);
  assert.equal(a.ok, true);
  assert.ok(Math.abs(a.until - (t0 + 1)) < 1e-9);
  assert.equal(editAccess(plain, mine, DEMO_EMAIL, t0 + 1.01).reason, 'late');
  assert.equal(editAccess(plain, other, DEMO_EMAIL, parseTime(other.ref)).reason, 'player');
  assert.equal(editAccess(plain, mine, '', t0).reason, 'account');
  assert.equal(editAccess(plain, ds.games.find(g => g.source === 'legacy'), DEMO_EMAIL, t0).reason, 'source');
  assert.equal(editAccess({ ...plain, config: { ...plain.config, photos_url: '' } }, mine, DEMO_EMAIL, t0).reason, 'setup');
  assert.equal(editAccess({ ...plain, config: { ...plain.config, edit_window_hours: 2 } }, mine, DEMO_EMAIL, t0 + 3 / 24).reason, 'late');
});

test('loader: app_corrections after corrections, with who and when; move is not allowed from the app', () => {
  const raw = demoRaw(TZ);
  const d0 = load(raw);
  // the demo's own app edit (a swap) is marked
  const demoEdited = d0.games.filter(g => g.edits);
  assert.equal(demoEdited.length, 1);
  assert.equal(demoEdited[0].corrected, true);
  assert.equal(demoEdited[0].edits[0].by, DEMO_EMAIL);

  const target = d0.games.filter(g => g.source === 'spiele' && !g.edits && !g.double).at(-3);
  const wrong = d0.players.get(target.losers[0]).name;
  const right = [...d0.players.values()].find(p => ![...target.winners, ...target.losers].includes(p.id)).name;
  const t = parseTime(target.ref) + 0.01;
  raw.app_corrections.push([t, target.ref, 'replace', wrong, right, 'x@y.at'], [t, target.ref, 'swap', '', '', 'x@y.at']);
  const d1 = load(raw);
  const g = d1.games.find(x => x.ref === target.ref);
  assert.equal(d1.players.get(g.winners[0]).name, right);
  assert.deepEqual(g.losers, target.winners);
  assert.equal(editGroups(g.edits).length, 1);
  assert.equal(editGroups(g.edits)[0].changes.length, 2);
  assert.equal(editorName(d1, 'x@y.at', nameOf), 'jemand');
  assert.equal(editorName(d1, DEMO_EMAIL, id => d1.players.get(id).name), 'Clara');
  assert.notEqual(d1.hash, d0.hash);

  // void deletes it
  raw.app_corrections.push([t + 0.01, target.ref, 'void', '', '', 'x@y.at']);
  const d2 = load(raw);
  assert.equal(d2.games.some(x => x.ref === target.ref), false);

  // move from the app: refused with a hint, nothing changes
  const r2 = demoRaw(TZ);
  const victim = load(r2).games.filter(x => x.source === 'spiele').at(-4);
  r2.app_corrections.push([1, victim.ref, 'move', '', '', 'x@y.at']);
  const d3 = load(r2);
  assert.ok(d3.issues.some(i => i.kind === 'bad_correction' && i.tab === 'app_corrections'));
  assert.equal(d3.games.find(x => x.ref === victim.ref).t, victim.t);

  // missing tab or missing columns: fine / an error issue, nothing applied
  assert.equal(load({ ...raw, app_corrections: [] }).games.filter(x => x.edits).length, 0);
  const bad = load({ ...raw, app_corrections: [['timestamp', 'game_ref'], [t, target.ref]] });
  assert.ok(bad.issues.some(i => i.kind === 'missing_column' && i.tab === 'app_corrections'));
});

test('demo gatekeeper: an edit becomes app_corrections rows', async () => {
  const box = demoForms(TZ);
  const raw = box.apply(demoRaw(TZ));
  const ds = load(raw);
  const g = ds.games.filter(x => x.source === 'spiele').at(-2);
  box.addEdit(g.ref, [{ action: 'void', wrong: '', right: '' }]);
  const after = load(box.apply(demoRaw(TZ)));
  assert.equal(after.games.some(x => x.ref === g.ref), false);
  assert.deepEqual(APP_CORRECTIONS_HEADER, ['timestamp', 'game_ref', 'action', 'wrong_player', 'right_player', 'by']);
});

test('Rückgängig: offered only for the one game this app sent, and the notice stays longer', async () => {
  assert.equal(isMine({ winners: ['a'], losers: ['b'] }, [{ winners: ['a'], losers: ['b'] }]), true);
  assert.equal(isMine({ winners: ['a', 'c'], losers: ['b', 'd'] }, [{ winners: ['c', 'a'], losers: ['d', 'b'] }]), true);
  assert.equal(isMine({ winners: ['a'], losers: ['b'] }, [{ winners: ['b'], losers: ['a'] }]), false);
  assert.equal(isMine({ winners: ['a'], losers: ['b'] }, [{ winners: ['a'], losers: ['b'] }, { winners: ['c'], losers: ['d'] }]), false);
  assert.equal(isMine(null, [{ winners: ['a'], losers: ['b'] }]), false);

  const raw = demoRaw(TZ);
  const ds0 = load(raw);
  const store = createStore({ ...initialState() });
  store.set({ data: { model: { dataset: ds0 } } });
  const timers = [];
  const ae = createAfterEntry({ store, hasToken: () => true, undoable: () => true, later: (fn, ms) => timers.push({ fn, ms }),
    refresh: async () => {
      raw.spiele.push([raw.spiele.at(-1)[0] + 0.001, 'Anna', '', 'Bernd', '']);
      store.set({ data: { model: { dataset: load(raw) } } });
      return true;
    } });
  const anna = [...ds0.players.values()].find(p => p.name === 'Anna').id, bernd = [...ds0.players.values()].find(p => p.name === 'Bernd').id;
  ae.sending({ winners: [anna], losers: [bernd] });
  ae.sent();
  await timers.shift().fn();
  const n = store.get().notice;
  assert.equal(n.kind, 'arrived');
  assert.equal(n.undo, true);
  assert.deepEqual(timers.map(x => x.ms).sort((a, b) => a - b), [8000, UNDO_MS]);
});

test('createEdit: ok → refresh and „done“; a refusal shows the reason; offline', async () => {
  const store = createStore({ ...initialState() });
  let refreshed = 0;
  const calls = [];
  const ok = createEdit({ store, refresh: async () => { refreshed++; }, later: () => {}, client: { edit: async (ref, ch) => { calls.push([ref, ch]); } } });
  assert.equal(await ok.send('2026-12-01 10:00:00', [{ action: 'void' }], { done: 'Weg.' }), 'ok');
  assert.equal(refreshed, 1);
  assert.deepEqual(store.get().notice, { kind: 'done', text: 'Weg.' });
  const no = createEdit({ store, refresh: async () => {}, client: { edit: async () => { const e = new Error('Die 24 Stunden sind vorbei.'); e.kind = 'forbidden'; throw e; } } });
  assert.equal(await no.send('x', []), 'refused');
  assert.equal(store.get().notice.text, 'Nicht geändert: Die 24 Stunden sind vorbei.');
  const off = createEdit({ store, refresh: async () => {}, client: { edit: async () => { const e = new Error('x'); e.kind = 'offline'; throw e; } } });
  assert.equal(await off.send('x', []), 'offline');
  assert.equal(store.get().notice.kind, 'offline');
  assert.equal(await createEdit({ store, refresh: async () => {}, client: null }).send('x', []), 'unavailable');
});
