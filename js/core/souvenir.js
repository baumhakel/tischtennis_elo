// Souvenir print (Phase 18c, section 7): the highlights of a finished tournament day, from its played matches.
// Pure (no DOM): `souvenirFacts(T, { games, elo })`. Walkovers never count.
//
// - closestSet: the set with the longest deuce (highest losing score in a set won by two points beyond 11)
// - comeback: the biggest deficit in sets a winner turned around (at least one set)
// - upset: the members' match the winner had the smallest Siegchance in (Elo before the match, < 50 %)
// - longest: the match with the most points
// - mostPoints: the side (player or team) with the most points over the day
// - eloDay: Elo-Punkte per member over the tournament's matches, best first
// Erinnerung 2 (22 Dec 2026):
// - odds: the chance to win all the matches the winner won, one after the other (product of the Siegchancen)
// - rematch: the final's sides had met before that day · paradox: a match won with fewer points than the loser made
// - swing: the biggest turn from one set to the next · clearest: the set with the lowest losing score
// - jump: the largest climb from the seed onto the podium · unbeaten: the winner lost no match
// `dayNumbers(T)`: matches, sets, points, sets beyond 11. `playerTitles(T, { games, elo })`: one title per player
// or team, each with the fact it stands on, assigned so that everybody gets one of their strongest.
// Erinnerung 2 (22 Dec 2026):
// - odds: the chance that the winner takes all the matches they won, one after the other (product of the Siegchancen)
// - rematch: the final's sides had met before that day
// - paradox: a match won with fewer points than the loser made
// - swing: the biggest turn from one set to the next · clearest: the set with the lowest losing score
// - jump: the largest climb from the seed onto the podium · unbeaten: the winner lost no match
// `dayNumbers(T)`: matches, sets, points, sets beyond 11. `playerTitles(T, { games, elo })`: one title per player
// or team, each with the fact it stands on; assigned so that everybody gets one of their strongest (Hungarian method).

/** Played, real matches (no w. o.), in order of play. */
export const playedMatches = T => T.matches.filter(m => m.result && !m.result.wo && m.result.sets?.length).sort((x, y) => x.result.t - y.result.t);

const pts = m => m.result.sets.reduce((s, [a, b]) => s + a + b, 0);

/** The winner's running deficit in sets: the largest number of sets they were behind at any point. */
export function deficit(r) {
  let a = 0, b = 0, worst = 0;
  for (const [x, y] of r.sets) {
    if (x > y) a++; else b++;
    worst = Math.max(worst, r.winner === 'a' ? b - a : a - b);
  }
  return worst;
}

export function souvenirFacts(T, { games = [], elo = null } = {}) {
  const ms = playedMatches(T);
  const out = { closestSet: null, comeback: null, upset: null, longest: null, mostPoints: null, eloDay: [] };
  for (const m of ms) {
    m.result.sets.forEach(([a, b], i) => {
      const lo = Math.min(a, b);
      if (Math.max(a, b) > (T.points || 11) && (!out.closestSet || lo > out.closestSet.lo)) out.closestSet = { m, set: i + 1, a, b, lo };
    });
    const d = deficit(m.result);
    if (d >= 1 && (!out.comeback || d > out.comeback.deficit)) out.comeback = { m, deficit: d };
    const p = pts(m);
    if (!out.longest || p > out.longest.points) out.longest = { m, points: p };
  }
  // points per side over the day
  const sum = new Map();
  for (const m of ms) m.result.sets.forEach(([a, b]) => {
    sum.set(m.a.key, (sum.get(m.a.key) || 0) + a);
    sum.set(m.b.key, (sum.get(m.b.key) || 0) + b);
  });
  for (const [key, points] of sum) if (!out.mostPoints || points > out.mostPoints.points) out.mostPoints = { key, points };
  // Elo: the tournament's games in the rating (members only)
  if (elo?.perGame) {
    const gain = new Map();
    games.forEach((g, i) => {
      if (g.tournament?.id !== T.id) return;
      const d = elo.perGame.delta[i], eW = elo.perGame.eW[i];
      if (!Number.isFinite(d)) return;
      for (const id of g.winners) gain.set(id, (gain.get(id) || 0) + d);
      for (const id of g.losers) gain.set(id, (gain.get(id) || 0) - d);
      const m = T.matches.find(x => x.nr === g.tournament.nr);
      if (m && Number.isFinite(eW) && eW < 0.5 && (!out.upset || eW < out.upset.chance)) out.upset = { m, chance: eW };
    });
    out.eloDay = [...gain].map(([id, delta]) => ({ id, delta })).sort((x, y) => y.delta - x.delta);
  }
  return Object.assign(out, storyFacts(T, ms, { games, elo }));
}

const other = s => (s === 'a' ? 'b' : 'a');
const scoreOf = (m, s) => m.result.sets.map(([a, b]) => (s === 'a' ? [a, b] : [b, a]));

/** Match number → { chance: the winner's Siegchance before the match, delta } for the matches that count for Elo. */
function ratedMatches(T, { games = [], elo = null }) {
  const out = new Map();
  if (!elo?.perGame) return out;
  games.forEach((g, i) => {
    if (g.tournament?.id !== T.id) return;
    const chance = elo.perGame.eW[i], delta = elo.perGame.delta[i];
    if (Number.isFinite(chance)) out.set(g.tournament.nr, { chance, delta });
  });
  return out;
}

function storyFacts(T, ms, src) {
  const out = { odds: null, rematch: null, paradox: null, swing: null, clearest: null, jump: null, unbeaten: null };
  const rated = ratedMatches(T, src);
  for (const m of ms) {
    const w = m.result.winner, mine = scoreOf(m, w);
    const won = mine.reduce((s, x) => s + x[0], 0), lost = mine.reduce((s, x) => s + x[1], 0);
    if (won < lost && (!out.paradox || lost - won > out.paradox.lost - out.paradox.won)) out.paradox = { m, won, lost };
    mine.forEach(([x, y], i) => {
      const lo = Math.min(x, y);
      if (!out.clearest || lo < out.clearest.lo) out.clearest = { m, set: i + 1, lo, hi: Math.max(x, y), side: x > y ? w : other(w) };
      if (!i) return;
      const [px, py] = mine[i - 1], turn = Math.abs((x - y) - (px - py));
      if ((x > y) !== (px > py) && (!out.swing || turn > out.swing.turn)) out.swing = { m, set: i + 1, from: [px, py], to: [x, y], turn };
    });
  }
  const final = ms.find(m => m.label === 'Finale');
  if (final) {
    const pair = [final.a.key, final.b.key];
    const first = ms.find(m => m !== final && pair.includes(m.a.key) && pair.includes(m.b.key));
    if (first) out.rematch = { first, final, turned: first[first.result.winner].key !== final[final.result.winner].key };
  }
  if (T.winner) {
    const own = ms.filter(m => m.a.key === T.winner || m.b.key === T.winner);
    const wins = own.filter(m => m[m.result.winner].key === T.winner);
    if (wins.length >= 3 && wins.length === own.length) out.unbeaten = { n: wins.length };
    if (wins.length >= 2 && wins.every(m => rated.has(m.nr))) out.odds = { n: wins.length, chance: wins.reduce((p, m) => p * rated.get(m.nr).chance, 1) };
    for (const [key, place] of [[T.winner, 1], [T.second, 2], ...(T.third?.length === 1 ? [[T.third[0], 3]] : [])]) {
      const seed = T.participants?.find(p => p.key === key)?.seed;
      if (seed - place >= 2 && (!out.jump || seed - place > out.jump.seed - out.jump.place)) out.jump = { key, seed, place };
    }
  }
  return out;
}

export function dayNumbers(T) {
  const ms = playedMatches(T), sets = ms.flatMap(m => m.result.sets);
  return { matches: ms.length, sets: sets.length, points: sets.reduce((s, [a, b]) => s + a + b, 0),
    deuce: sets.filter(([a, b]) => Math.max(a, b) > (T.points || 11)).length };
}

/** What one side did over the day (own view: [mine, theirs] per set). */
function sideDay(T, key, ms, rated) {
  const own = ms.filter(m => m.a.key === key || m.b.key === key);
  const d = { key, n: own.length, won: 0, points: 0, against: 0, sets: 0, deuceW: 0, deuceN: 0, firstW: 0, decN: 0, decW: 0, behind: 0, clean: 0, elo: 0,
    upset: null, best: null, close: null, swing: null };
  for (const m of own) {
    const me = m.a.key === key ? 'a' : 'b', win = m.result.winner === me, foe = m[other(me)].key, sets = scoreOf(m, me);
    if (win) { d.won++; if (deficit(m.result) > 0) d.behind++; if (sets.every(([x, y]) => x > y)) d.clean++; }
    if (sets[0][0] > sets[0][1]) d.firstW++;
    if (m.bestOf > 1 && sets.length === m.bestOf) { d.decN++; if (win) d.decW++; }
    const r = rated.get(m.nr);
    if (r) { d.elo += win ? r.delta : -r.delta; if (win && r.chance < 0.5 && (!d.upset || r.chance < d.upset.chance)) d.upset = { chance: r.chance, foe }; }
    sets.forEach(([x, y], i) => {
      d.points += x; d.against += y; d.sets++;
      if (Math.max(x, y) > (T.points || 11)) { d.deuceN++; if (x > y) d.deuceW++; }
      if (x > y && (!d.best || y < d.best.y)) d.best = { x, y, foe };
      if (x < y && (!d.close || x > d.close.x)) d.close = { x, y, foe };
      if (i && (x > y) !== (sets[i - 1][0] > sets[i - 1][1])) {
        const turn = Math.abs((x - y) - (sets[i - 1][0] - sets[i - 1][1]));
        if (!d.swing || turn > d.swing.turn) d.swing = { from: sets[i - 1], to: [x, y], turn, foe };
      }
    });
  }
  return d;
}

// title → how strong a side's claim is (null = not theirs). Order = which one is nicer when two fit equally well.
const TITLES = [
  ['favoritenschreck', d => (d.upset ? 1 - d.upset.chance : null)],
  ['stehauf', d => d.behind || null],
  ['nerven', d => (d.deuceW ? d.deuceW + d.deuceW / d.deuceN / 10 : null)],
  ['weisseweste', d => (d.clean >= 2 ? d.clean : null)],
  ['entscheider', d => (d.decW ? d.decW + d.decW / d.decN / 10 : null)],
  ['kurzerprozess', d => (d.best && d.best.y <= 5 ? 11 - d.best.y : null)],
  ['achterbahn', d => (d.swing && d.swing.turn >= 8 ? d.swing.turn : null)],
  ['blitzstart', d => (d.firstW >= 2 ? d.firstW / d.n + d.firstW / 100 : null)],
  ['elo', d => (d.elo >= 5 ? d.elo : null)],
  ['kaempfer', d => (d.close && d.close.x >= 9 ? d.close.x : null)],
  ['mauer', d => (d.against / d.sets < 9 ? -d.against / d.sets : null), true],
  ['punkte', d => (d.points / d.sets >= 8 ? d.points / d.sets : null), true],
  ['dauerbrenner', d => d.points + d.against, true],
];

/** → [{ key, title, day }] in the order of the participants; `title` = 'einsatz' or 'olympia' (no win) when nothing else fits. */
export function playerTitles(T, src = {}) {
  const ms = playedMatches(T), rated = ratedMatches(T, src);
  const days = (T.participants || []).map(p => sideDay(T, p.key, ms, rated)).filter(d => d.n);
  if (!days.length) return [];
  // „Dauerbrenner“ & co. only for the better half: a title must never sound like a joke at someone's expense
  const half = Math.ceil(days.length / 2);
  const claims = TITLES.map(([, f]) => days.map(f)).map((c, t) => (TITLES[t][2] ? c.map(x => (x != null && c.filter(y => y != null && y > x).length < half ? x : null)) : c));
  // cost: the rank of the claim among everybody's (0 = strongest), a little for the plainer titles, a lot for none
  const cost = days.map((_, i) => [
    ...claims.map((c, t) => (c[i] == null ? 1e3 : c.filter(x => x != null && x > c[i] + 1e-9).length + t * 0.06)),
    ...days.map(() => 50)]);
  const pick = assign(cost);
  return days.map((day, i) => ({ key: day.key, title: TITLES[pick[i]]?.[0] ?? (day.won ? 'einsatz' : 'olympia'), day }));
}

/** Assignment problem (Hungarian method, rows ≤ columns): the column per row with the smallest total cost. */
export function assign(cost) {
  const n = cost.length, m = cost[0].length;
  const u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), row = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    row[0] = i;
    let j0 = 0;
    const min = Array(m + 1).fill(Infinity), used = Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = row[j0];
      let delta = Infinity, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < min[j]) { min[j] = c; way[j] = j0; }
        if (min[j] < delta) { delta = min[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) if (used[j]) { u[row[j]] += delta; v[j] -= delta; } else min[j] -= delta;
      j0 = j1;
    } while (row[j0]);
    do { const j1 = way[j0]; row[j0] = row[j1]; j0 = j1; } while (j0);
  }
  const out = Array(n);
  for (let j = 1; j <= m; j++) if (row[j]) out[row[j] - 1] = j - 1;
  return out;
}
