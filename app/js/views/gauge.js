/**
 * The dip gauge: the drop that set a dip's level, as a bar against the three thresholds. Drawn in the text
 * color, never in brass or in the color of a loss.
 *
 * @module app/views/gauge
 */
import { h } from '../dom.js';
import { gauge } from '../chart.js';
import { usd } from '../format.js';

/** @import { Dip } from '../../../engine/types.js' */

const MINUS = '\u2212';
/** @param {number} n */
const pct = (n) => `${Number(n.toFixed(1))}%`;

/**
 * @param {Dip} dip
 * @returns {HTMLElement}
 */
export function dipGauge(dip) {
  const g = gauge(dip), [good, veryGood, exceptional] = g.thresholds;
  return h('div', {
    class: 'gauge', role: 'img', vars: { '--fill': `${g.fill}%` },
    'aria-label': `Down ${pct(dip.set_drop)} over ${g.period}. Good from ${pct(good)}, very good from ${pct(veryGood)}, exceptional from ${pct(exceptional)}.`,
  },
  h('span', { class: 'gauge-track' }),
  h('span', { class: 'gauge-fill' }),
  g.ticks.map((at) => h('span', { class: 'gauge-tick', vars: { '--at': `${at}%` } })));
}

/**
 * What a dip suggests, in a few words.
 * @param {Dip} dip
 */
export const extraLine = (dip) => (dip.no_extra ? 'No extra: near twice its target' : `Extra up to ${usd(dip.range_high, 0)}`);

/**
 * A dip as a small card: the fund, its level, the drop that set it, the gauge, and the extra it suggests.
 *
 * @param {Dip} dip
 * @param {object} [o]
 * @param {string} [o.href]         where a tap goes
 * @param {Node | null} [o.badge]   the fund's badge
 * @returns {HTMLElement}
 */
export function dipCard(dip, { href, badge } = {}) {
  const g = gauge(dip);
  return h(href ? 'a' : 'div', { class: 'card dip-card', href, 'data-dip': dip.ticker },
    h('div', { class: 'fund-id' }, badge,
      h('span', { class: 'fund-names' }, h('strong', { text: dip.ticker }), h('span', { class: 'dip-level', text: dip.level_name }))),
    h('p', { class: 'dip-drop' }, h('span', { class: 'figure', text: `${MINUS}${pct(dip.set_drop)}` }), h('span', { class: 'quiet', text: g.period })),
    dipGauge(dip),
    h('p', { class: 'quiet small', text: extraLine(dip) }));
}
