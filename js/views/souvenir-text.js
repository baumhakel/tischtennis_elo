// Erinnerung 2 (22 Dec 2026): the German sentences of the souvenir print, from core/souvenir.js data. No DOM.
//   factTiles(facts, c, max) → [{ kind, title, big, sub, … }] most telling first   titleText(t, c) → { name, sub }
//   c = { name: key → display name, id: player id → name, side: match side → name, winner: key, team: bool }
import * as fmt from '../ui/format.js';

const opp = s => (s === 'a' ? 'b' : 'a');
const times = n => `${fmt.int(n)} ${n === 1 ? 'Spiel' : 'Spiele'}`;
const pair = ([x, y]) => `${x}:${y}`;
const setsFor = (m, s) => (s === 'a' ? `${m.result.setsA}:${m.result.setsB}` : `${m.result.setsB}:${m.result.setsA}`);
/** A small chance: „3 %“, below one percent „1 : 240“. */
const chance = p => (p >= 0.01 ? fmt.pct(p) : `1 : ${fmt.int(Math.round(1 / p / 10) * 10)}`);

export function factTiles(f, c, max = 9) {
  const out = [];
  const v = (one, many) => (c.team ? many : one);
  const win = m => c.side(m[m.result.winner]), lose = m => c.side(m[opp(m.result.winner)]);
  const where = m => (m.stage === 'ko' ? `im ${m.label}` : `in Spiel ${m.nr}`);
  const add = (kind, title, big, sub, extra = {}) => out.push({ kind, title, big, sub, ...extra });
  if (f.odds && f.odds.chance < 0.3) add('odds', 'Kein Selbstläufer', chance(f.odds.chance), `So groß war die Chance von ${c.name(c.winner)} auf alle ${f.odds.n} Siege zusammen.`);
  if (f.rematch) {
    const { first, final, turned } = f.rematch, w = final.result.winner, key = final[w].key;
    const s1 = setsFor(first, first.a.key === key ? 'a' : 'b'), s2 = setsFor(final, w);
    add('rematch', turned ? 'Revanche im Finale' : 'Doppelt hält besser', `${s1} → ${s2}`, turned
      ? `${win(first)} ${v('gewann', 'gewannen')} noch Spiel ${first.nr}, im Finale ${v('dreht', 'drehen')} ${win(final)} den Spieß um.`
      : `${win(final)} ${v('schlägt', 'schlagen')} ${lose(final)} erst in Spiel ${first.nr} und dann noch einmal im Finale.`);
  }
  if (f.paradox) add('paradox', 'Weniger Punkte, trotzdem gewonnen', `${f.paradox.won}:${f.paradox.lost}`, `Punkte ${where(f.paradox.m)}: ${win(f.paradox.m)} ${v('gewinnt', 'gewinnen')} gegen ${lose(f.paradox.m)}.`);
  if (f.upset) add('upset', 'Größte Überraschung', fmt.pct(f.upset.chance), `Siegchance von ${win(f.upset.m)} gegen ${lose(f.upset.m)}, und trotzdem gewonnen.`, { chance: f.upset.chance });
  if (f.comeback) add('comeback', 'Größte Aufholjagd', f.comeback.deficit === 1 ? 'nach Rückstand' : `${f.comeback.deficit} Sätze zurück`,
    `${win(f.comeback.m)} ${v('dreht', 'drehen')} das Spiel gegen ${lose(f.comeback.m)}.`, { sets: f.comeback.m.result.sets.map(([a, b]) => (a > b) === (f.comeback.m.result.winner === 'a')) });
  if (f.closestSet) add('closest', 'Nervenkrimi', `${Math.max(f.closestSet.a, f.closestSet.b)}:${f.closestSet.lo}`, `Satz ${f.closestSet.set} zwischen ${c.side(f.closestSet.m.a)} und ${c.side(f.closestSet.m.b)}, der engste des Tages.`);
  if (f.swing && f.swing.turn >= 8) add('swing', 'Achterbahn', `${pair(f.swing.from)} → ${pair(f.swing.to)}`, `Von einem Satz zum nächsten, aus Sicht von ${win(f.swing.m)} gegen ${lose(f.swing.m)}.`);
  if (f.unbeaten) add('unbeaten', 'Ungeschlagen', `${f.unbeaten.n} von ${f.unbeaten.n}`, `${c.name(c.winner)} ${v('gewinnt', 'gewinnen')} jedes einzelne Spiel.`);
  if (f.jump) add('jump', 'Über sich hinausgewachsen', `${f.jump.seed}. → ${f.jump.place}.`, `${c.name(f.jump.key)}: Setzplatz ${f.jump.seed}, am Ende Platz ${f.jump.place}.`);
  if (f.longest) add('longest', 'Marathon', `${fmt.int(f.longest.points)}`, `Ballwechsel in ${f.longest.m.result.sets.length} Sätzen: ${c.side(f.longest.m.a)} gegen ${c.side(f.longest.m.b)}.`);
  if (f.clearest && f.clearest.lo <= 5) add('clearest', 'Kurzer Prozess', `${f.clearest.hi}:${f.clearest.lo}`, `${c.side(f.clearest.m[f.clearest.side])}, Satz ${f.clearest.set} ${where(f.clearest.m)}.`);
  const best = f.eloDay[0];
  if (best?.delta > 0) add('elo', 'Elo-Punkte des Tages', fmt.signed(best.delta), `${c.id(best.id)}${f.eloDay[1]?.delta > 0 ? `, dahinter ${c.id(f.eloDay[1].id)} mit ${fmt.signed(f.eloDay[1].delta)}` : ''}.`);
  if (f.mostPoints) add('points', 'Meiste Punkte des Tages', fmt.int(f.mostPoints.points), `${c.name(f.mostPoints.key)}.`);
  return out.slice(0, max);
}

/** A personal title and the fact behind it. */
export function titleText({ title, day: d }, c) {
  const name = c.name;
  switch (title) {
    case 'favoritenschreck': return { name: 'Favoritenschreck', sub: `Sieg gegen ${name(d.upset.foe)} mit ${fmt.pct(d.upset.chance)} Siegchance` };
    case 'stehauf': return { name: 'Stehaufmännchen', sub: d.behind === 1 ? 'nach Satzrückstand noch gewonnen' : `${d.behind} Mal nach Satzrückstand noch gewonnen` };
    case 'nerven': return { name: 'Nerven aus Stahl', sub: `${d.deuceW} von ${d.deuceN} ${d.deuceN === 1 ? 'Satz' : 'Sätzen'} in der Verlängerung geholt` };
    case 'weisseweste': return { name: 'Weiße Weste', sub: `${d.clean} Siege ohne Satzverlust` };
    case 'entscheider': return { name: 'Eiskalt am Ende', sub: `${d.decW} von ${d.decN} ${d.decN === 1 ? 'Entscheidungssatz' : 'Entscheidungssätzen'} gewonnen` };
    case 'kurzerprozess': return { name: 'Kurzer Prozess', sub: `ein Satz mit ${d.best.x}:${d.best.y}` };
    case 'achterbahn': return { name: 'Achterbahn', sub: `erst ${pair(d.swing.from)}, dann ${pair(d.swing.to)} gegen ${name(d.swing.foe)}` };
    case 'blitzstart': return { name: 'Blitzstart', sub: `${d.firstW} von ${d.n} ersten Sätzen gewonnen` };
    case 'elo': return { name: 'Elo-Schatzkiste', sub: `${fmt.signed(d.elo)} Elo-Punkte an einem Tag` };
    case 'kaempfer': return { name: 'Kämpferherz', sub: `ein ${d.close.x}:${d.close.y} gegen ${name(d.close.foe)}, um jeden Ball gekämpft` };
    case 'mauer': return { name: 'Die Mauer', sub: `${fmt.dec1(d.against / d.sets)} Gegenpunkte pro Satz` };
    case 'punkte': return { name: 'Punktemaschine', sub: `${fmt.dec1(d.points / d.sets)} Punkte pro Satz` };
    case 'dauerbrenner': return { name: 'Dauerbrenner', sub: `${fmt.int(d.points + d.against)} Ballwechsel in ${d.n} ${d.n === 1 ? 'Spiel' : 'Spielen'}` };
    case 'olympia': return { name: 'Olympischer Gedanke', sub: `Dabei sein ist alles${d.close ? `, und stark beim ${d.close.x}:${d.close.y} gegen ${name(d.close.foe)}` : ''}` };
    default: return { name: 'Voller Einsatz', sub: `${times(d.n)}, ${fmt.int(d.points)} Punkte` };
  }
}
