// Phase 18d: Spiele bearbeiten und Rückgängig.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from '../js/core/loader.js';
import { demoRaw, demoForms, DEMO_EMAIL, APP_CORRECTIONS_HEADER, appRow } from '../js/io/demo.js';
import { demoPhotoClient } from '../js/io/demo-photos.js';
import { editAccess, editDiff, validResult, setChange, checkSet, changeText, editGroups, editorName, accountPlayers } from '../js/core/edit.js';
import { pick, pickHint, editText, MAX_SIDE } from '../js/views/enter-logic.js';
import { createAfterEntry, isMine } from '../js/app/after-entry.js';
import { createEdit, UNDO_MS } from '../js/app/edit.js';
import { createStore, initialState } from '../js/app/store.js';
import { parseTime, formatRef } from '../js/core/normalize.js';

const TZ = 'Europe/Vienna';
const nameOf = id => ({ a: 'Anna', b: 'Bernd', c: 'Clara', d: 'David', e: 'Elif' }[id] ?? id);

test('editDiff: swap, replace, Einzel ↔ Doppel, teams mixed, time; validResult', () => {
  const g = { winners: ['a'], losers: ['b'], t: 100 };
  assert.deepEqual(editDiff(g, { winners: ['a'], losers: ['b'], t: 100 }), { same: true });
  assert.equal(editDiff(g, { winners: ['b'], losers: ['a'], t: 100 }).players, 'swap');
  const r = editDiff(g, { winners: ['a'], losers: ['c'], t: 100 });
  assert.equal(r.players, 'replace');
  assert.deepEqual(r.replaced, [['b', 'c']]);
  // Anna really lost against Clara (not Bernd): replace and swap
  const rs = editDiff(g, { winners: ['c'], losers: ['a'], t: 100 });
  assert.deepEqual([rs.players, rs.swapped, rs.replaced], ['replace', true, [['b', 'c']]]);
  const k = editDiff(g, { winners: ['a', 'c'], losers: ['b', 'd'], t: 100 });
  assert.deepEqual([k.players, k.kind], ['kind', 'doppel']);
  const d = { winners: ['a', 'b'], losers: ['c', 'd'], t: 100 };
  assert.equal(editDiff(d, { winners: ['a'], losers: ['c'], t: 100 }).kind, 'einzel');
  assert.equal(editDiff(d, { winners: ['b', 'a'], losers: ['d', 'c'], t: 100 }).same, true);
  assert.equal(editDiff(d, { winners: ['c', 'd'], losers: ['a', 'b'], t: 100 }).players, 'swap');
  assert.equal(editDiff(d, { winners: ['a', 'c'], losers: ['b', 'd'], t: 100 }).players, 'mixed');
  const t = editDiff(g, { winners: ['a'], losers: ['b'], t: 99.5 });
  assert.deepEqual([t.players, t.time], ['none', true]);
  assert.equal(validResult(['a'], ['b']), true);
  assert.equal(validResult(['a', 'c'], ['b']), false);
  assert.equal(validResult(['a', 'b'], ['b', 'c']), false);
  assert.equal(validResult([], []), false);
  assert.deepEqual(setChange(['a', 'c'], ['b', 'd'], '', nameOf), { action: 'set', winners: ['Anna', 'Clara'], losers: ['Bernd', 'David'], played_at: '' });
});

test('picker: one or two per side, hints, texts', () => {
  let s = { W: ['me'], L: [] };
  assert.equal(pickHint(s), 'Wähle, wer verloren hat.');
  s = pick(s, 'L', 'b', MAX_SIDE);
  assert.equal(pickHint(s), null);
  s = pick(s, 'W', 'c', MAX_SIDE);                  // a partner: now Doppel, a loser is missing
  assert.equal(pickHint(s), 'Bei den Verlierern fehlt noch jemand.');
  s = pick(s, 'L', 'd', MAX_SIDE);
  assert.equal(pickHint(s), null);
  s = pick(s, 'W', 'e', MAX_SIDE);                  // a third winner drops the earliest pick
  assert.deepEqual(s.W, ['c', 'e']);
  s = pick(s, 'W', 'e', MAX_SIDE);                  // a second tap removes
  assert.deepEqual(s.W, ['c']);
  assert.equal(pickHint(s), 'Bei den Siegern fehlt noch jemand.');
  assert.match(pickHint({ W: [], L: [] }), /Für ein Doppel je zwei/);
  const before = { winners: ['a'], losers: ['b'], t: 46000.5 };
  const after = { winners: ['c'], losers: ['a'], t: 46000.49 };
  assert.match(editText(editDiff(before, after), before, after, nameOf), /^Clara statt Bernd · Sieger und Verlierer getauscht · gespielt \d\d:\d\d statt 12:00 Uhr$/);
  const k = { winners: ['a', 'c'], losers: ['b', 'd'], t: 45999.5 };
  assert.match(editText(editDiff(before, k), before, k, nameOf), /^Doppel statt Einzel · gespielt \d\d\.\d\d\.\d{4}, 12:00 statt/);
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

test('loader: set rows (whole result, Einzel ↔ Doppel, time), newest wins, older swap / replace rows still read', () => {
  const raw = demoRaw(TZ);
  const d0 = load(raw);
  // the demo's own app edit (a set row that swaps) is marked
  const demoEdited = d0.games.filter(g => g.edits);
  assert.equal(demoEdited.length, 1);
  assert.equal(demoEdited[0].edits[0].action, 'set');
  assert.equal(demoEdited[0].edits[0].by, DEMO_EMAIL);
  assert.deepEqual(demoEdited[0].edits[0].from.winners, demoEdited[0].losers);

  const name = id => d0.players.get(id).name;
  const target = d0.games.filter(g => g.source === 'spiele' && !g.edits && !g.double && !g.moved).at(-3);
  const free = [...d0.players.values()].filter(p => ![...target.winners, ...target.losers].includes(p.id)).map(p => p.name);
  const t = parseTime(target.ref) + 0.01;
  const W = [name(target.winners[0]), free[0]], L = [name(target.losers[0]), free[1]];
  // Einzel → Doppel, played an hour before the entry
  const played = formatRef(parseTime(target.ref) - 1 / 24);
  raw.app_corrections.push(appRow(t, target.ref, { action: 'set', winners: W, losers: L, played_at: played }, 'x@y.at'));
  const d1 = load(raw);
  const g = d1.games.find(x => x.ref === target.ref);
  assert.equal(g.double, true);
  assert.deepEqual(g.winners.map(id => d1.players.get(id).name), W);
  assert.equal(g.moved, true);
  assert.equal(formatRef(g.t), played);
  assert.equal(g.edits.length, 1);
  assert.deepEqual(g.edits[0].from.winners, target.winners);
  assert.ok(Math.abs(g.edits[0].to.t - parseTime(played)) < 1e-9);
  assert.equal(editorName(d1, 'x@y.at', nameOf), 'jemand');
  assert.notEqual(d1.hash, d0.hash);

  // a newer set row wins: back to Einzel, swapped, time of the entry (cancels the move)
  raw.app_corrections.push(appRow(t + 0.01, target.ref, { action: 'set', winners: [name(target.losers[0])], losers: [name(target.winners[0])], played_at: '' }, DEMO_EMAIL));
  const d2 = load(raw);
  const g2 = d2.games.find(x => x.ref === target.ref);
  assert.deepEqual([g2.winners, g2.losers, g2.double, !!g2.moved], [target.losers, target.winners, false, false]);
  assert.equal(g2.edits.length, 2);
  assert.ok(Math.abs(g2.edits[1].from.t - parseTime(played)) < 1e-9);
  assert.equal(editGroups(g2.edits).length, 2);

  // bad set rows: an issue, the game stays as it was
  for (const bad of [{ winners: W, losers: [L[0]] }, { winners: ['Niemand'], losers: [L[0]] }, { winners: [W[0]], losers: [W[0]] }]) {
    const r = demoRaw(TZ);
    r.app_corrections.push(appRow(t, target.ref, { action: 'set', ...bad, played_at: '' }));
    const d = load(r);
    assert.ok(d.issues.some(i => i.kind === 'bad_set'), JSON.stringify(bad));
    assert.deepEqual(d.games.find(x => x.ref === target.ref).winners, target.winners);
  }
  // a time after the entry: an issue, the game keeps the time of the entry
  const late = demoRaw(TZ);
  late.app_corrections.push(appRow(t, target.ref, { action: 'set', winners: [name(target.winners[0])], losers: [name(target.losers[0])], played_at: formatRef(parseTime(target.ref) + 0.1) }));
  const dl = load(late);
  assert.ok(dl.issues.some(i => i.kind === 'bad_move'));
  assert.equal(dl.games.find(x => x.ref === target.ref).t, target.t);

  // void deletes it
  raw.app_corrections.push(appRow(t + 0.02, target.ref, { action: 'void' }));
  assert.equal(load(raw).games.some(x => x.ref === target.ref), false);

  // older app rows (Phase 18d layout) still work: replace and swap
  const old = demoRaw(TZ);
  const right = free[0];
  old.app_corrections = [['timestamp', 'game_ref', 'action', 'wrong_player', 'right_player', 'by'],
    [t, target.ref, 'replace', name(target.losers[0]), right, 'x@y.at'], [t, target.ref, 'swap', '', '', 'x@y.at']];
  const dold = load(old);
  const go = dold.games.find(x => x.ref === target.ref);
  assert.equal(dold.players.get(go.winners[0]).name, right);
  assert.deepEqual(go.losers, target.winners);
  assert.equal(editGroups(go.edits).length, 1);
  assert.equal(changeText(editGroups(go.edits)[0].changes), `${right} statt ${name(target.losers[0])} · Sieger und Verlierer getauscht`);

  // move from the app: refused with a hint, nothing changes
  const r2 = demoRaw(TZ);
  const victim = load(r2).games.filter(x => x.source === 'spiele').at(-4);
  r2.app_corrections.push(appRow(1, victim.ref, { action: 'move' }));
  const d3 = load(r2);
  assert.ok(d3.issues.some(i => i.kind === 'bad_correction' && i.tab === 'app_corrections'));
  assert.equal(d3.games.find(x => x.ref === victim.ref).t, victim.t);

  // missing tab or missing columns: fine / an error issue, nothing applied
  assert.equal(load({ ...raw, app_corrections: [] }).games.filter(x => x.edits).length, 0);
  const bad = load({ ...raw, app_corrections: [['timestamp', 'game_ref'], [t, target.ref]] });
  assert.ok(bad.issues.some(i => i.kind === 'missing_column' && i.tab === 'app_corrections'));
  // a set row without the winners / losers columns
  const noCols = load({ ...raw, app_corrections: [['timestamp', 'game_ref', 'action', 'by'], [t, target.ref, 'set', 'x@y.at']] });
  assert.ok(noCols.issues.some(i => i.kind === 'bad_set'));
});

test('demo gatekeeper: a set row and a void; the checks of Fotos.gs', async () => {
  const box = demoForms(TZ);
  const ds = load(box.apply(demoRaw(TZ)));
  const g = ds.games.filter(x => x.source === 'spiele' && !x.double).at(-2);
  const nm = id => ds.players.get(id).name;
  const client = demoPhotoClient(box, () => ds);
  // later than the entry: refused
  const after = formatRef(parseTime(g.ref) + 0.01);
  await assert.rejects(client.edit(g.ref, [setChange(g.losers, g.winners, after, nm)]), /nach dem Eintrag/);
  await assert.rejects(client.edit(g.ref, [{ action: 'set', winners: [nm(g.winners[0])], losers: [] }]), /gleich viele/);
  await client.edit(g.ref, [setChange(g.losers, g.winners, '', nm)]);
  const d1 = load(box.apply(demoRaw(TZ)));
  assert.deepEqual(d1.games.find(x => x.ref === g.ref).winners, g.losers);
  box.addEdit(g.ref, [{ action: 'void' }]);
  const d2 = load(box.apply(demoRaw(TZ)));
  assert.equal(d2.games.some(x => x.ref === g.ref), false);
  assert.deepEqual(APP_CORRECTIONS_HEADER.slice(-3), ['winners', 'losers', 'played_at']);
  const idOf = n => [...ds.players.values()].find(p => p.name === n)?.id;
  assert.equal(checkSet({ winners: ['Anna'], losers: ['Bernd'], played_at: '' }, 1, idOf), null);
  assert.match(checkSet({ winners: ['Anna'], losers: ['Niemand'] }, 1, idOf), /kein bekannter Spieler/);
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
