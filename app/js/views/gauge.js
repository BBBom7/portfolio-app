/**
 * The dip gauge: three steps, Good, Very good and Exceptional, each with the drop it starts at. The steps the
 * drop has reached are filled: in ink in the light color scheme; in the dark one in the raised surface, with a
 * small check, and a ring around the current level. Never in brass, never in the color of a loss.
 *
 * @module app/views/gauge
 */
import { h } from '../dom.js';
import { icon } from './icons.js';
import { gauge } from '../chart.js';

/** @import { Dip } from '../../../engine/types.js' */

/** @param {number} n */
const pct = (n) => `${Number(n.toFixed(1))}%`;

/**
 * The line under the steps: the drop, its period, and where the next level starts.
 * @param {Pick<Dip, 't1' | 't2' | 't3' | 'set_by' | 'set_drop' | 'level'>} dip
 */
export function stepsLine(dip) {
  const g = gauge(dip);
  return `Down ${pct(dip.set_drop)} over ${g.period === '1 month' ? 'a month' : 'three months'}. ${g.next ? `Next level, ${g.next.name}, at ${pct(g.next.at)}.` : 'The deepest level.'}`;
}

/**
 * @param {Dip} dip
 * @returns {HTMLElement}
 */
export function dipSteps(dip) {
  const g = gauge(dip);
  return h('ol', {
    class: 'steps', role: 'img',
    'aria-label': `Down ${pct(dip.set_drop)} over ${g.period}. ${g.steps.map((s) => `${s.name} from ${pct(s.from)}, ${s.reached ? 'reached' : 'not reached'}`).join('. ')}.`,
  }, g.steps.map((s) => h('li', { role: 'none', class: 'step', 'data-step': s.name, 'data-reached': s.reached ? 'yes' : 'no', 'data-current': s.current ? 'yes' : null },
    h('strong', { text: s.name }), h('span', { class: 'step-from', text: `from ${pct(s.from)}` }),
    s.reached && h('span', { class: 'step-check' }, icon('check', 12)))));
}

/**
 * Why a dip suggests no extra, in a few words. The engine gives one flag for three cases: the cap brought the
 * top under the floor (the fund is near twice its target), nothing is owned yet (the cap is zero), or the
 * range itself is under the floor.
 * @param {Pick<Dip, 'capped' | 'cap_usd' | 'weight' | 'base_high'>} dip
 */
export function noExtraReason(dip) {
  if (dip.cap_usd === 0 && dip.weight === 0) return 'nothing is owned yet';
  if (dip.capped) return 'near twice its target';
  return 'the amount is too small';
}
