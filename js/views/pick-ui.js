// The player chips of „Ergebnis eintragen“ and „Spiel bearbeiten“ (since 2 Dec 2026 without Einzel / Doppel):
// two groups, Gewonnen and Verloren, one or two players each. A tap picks a player, a second tap removes them,
// a player on the other side moves over, a third pick on a full side drops its earliest pick
// (views/enter-logic.js pick). Whether the result is complete: pickHint.
import { h } from '../ui/dom.js';
import { avatar } from '../ui/avatar.js';
import { pick, MAX_SIDE } from './enter-logic.js';

/**
 * @param {object} ctx
 * @param {{ W: string[], L: string[] }} s   the current picks
 * @param {string[]} order                   the chips, in this order
 * @param {(s) => void} onChange             gets the new picks
 * @param {(id: string) => string} name
 */
export function pickGroups(ctx, s, order, onChange, name) {
  const group = (side, label) => {
    const mine = s[side], other = s[side === 'W' ? 'L' : 'W'];
    return h('section', { class: 'pick-group' },
      h('h3', {}, label),
      h('div', { class: 'pick-chips', role: 'group', 'aria-label': label }, order.map(id => h('button', {
        type: 'button', class: 'chip pick' + (mine.includes(id) ? ' on' : '') + (other.includes(id) ? ' elsewhere' : ''),
        'aria-pressed': String(mine.includes(id)),
        onclick: () => onChange(pick(s, side, id, MAX_SIDE)),
      }, avatar(ctx, id, { size: 24 }), name(id), id === ctx.me.id ? h('span', { class: 'muted' }, ' (ich)') : null))));
  };
  return [group('W', 'Gewonnen'), group('L', 'Verloren')];
}
