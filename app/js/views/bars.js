/**
 * Target bars: a weight drawn against its target, with the gap said in dollars.
 *
 * @module app/views/bars
 */
import { fundId } from './pill.js';
import { h } from '../dom.js';
import { targetBar } from '../chart.js';
import { usd, weight } from '../format.js';
import { explain } from './figure.js';

/** @import { Behind } from './figure.js' */

/**
 * The gap between a holding and its target, in words. Positive means under the target.
 * @param {number | null | undefined} gapUsd
 */
export function gapText(gapUsd) {
  if (typeof gapUsd !== 'number' || !Number.isFinite(gapUsd)) return '';
  if (Math.abs(gapUsd) < 0.5) return 'On target';
  return `${usd(Math.abs(gapUsd), 0)} ${gapUsd > 0 ? 'under' : 'over'} target`;
}

/**
 * Which side of its target a holding is on, as its gap's tag is drawn: under the target, the side the monthly
 * money goes to, stands out; over and on target are quiet.
 * @param {number | null | undefined} gapUsd
 * @returns {'under' | 'over' | 'on' | null}
 */
export function gapSide(gapUsd) {
  if (typeof gapUsd !== 'number' || !Number.isFinite(gapUsd)) return null;
  if (Math.abs(gapUsd) < 0.5) return 'on';
  return gapUsd > 0 ? 'under' : 'over';
}

/**
 * @param {object} o
 * @param {string} o.name            the fund or the sleeve
 * @param {string} [o.detail]        a second, quieter line
 * @param {number} o.weight          percent of the portfolio
 * @param {number} o.target          percent of the portfolio
 * @param {number | null} [o.gapUsd] dollars under (positive) or over (negative) the target
 * @param {number} o.scale           the weight a full bar stands for, the same for every row in the list
 * @param {Node | null} [o.pill]        a fund's pill, which then stands for its name
 * @param {string} [o.id]            a name the tests can find the row by
 * @param {string} [o.extra]         one more line under the bar: shares, value and gain
 * @param {boolean} [o.holding]      the row is a fund
 * @param {() => Behind} [o.behind]  what a tap on the row opens
 * @returns {HTMLElement}
 */
export function targetRow({ name, detail, weight: w, target, gapUsd, scale, pill, id, extra, holding, behind }) {
  const bar = targetBar({ weight: w, target }, scale), gap = gapText(gapUsd);
  const inside = [
    h('span', { class: 'target-head' },
      pill ? fundId(pill, detail) : h('span', { class: 'fund-id' }, h('span', { class: 'fund-names' }, h('strong', { text: name }), detail && h('span', { class: 'quiet small', text: detail }))),
      h('span', { class: 'target-figures' }, h('strong', { text: weight(w) }), h('span', { class: 'quiet small', text: `Target ${weight(target)}` }))),
    h('span', { class: 'target-bar', role: 'img', 'aria-label': `${weight(w)} of the portfolio, against a target of ${weight(target)}.`, vars: { '--fill': `${bar.fill}%`, '--mark': `${bar.mark}%` } },
      h('span', { class: 'bar-track' }), h('span', { class: 'bar-fill' }), h('span', { class: 'bar-mark' })),
    gap && h('span', { class: 'gap-tag', 'data-gap': gapSide(gapUsd), text: gap }),
    extra && h('span', { class: 'quiet small', 'data-extra': '', text: extra }),
  ];
  return h('li', { class: 'target-row', 'data-row': id ?? name, 'data-holding': holding ? (id ?? name) : null },
    behind
      ? h('button', { type: 'button', class: 'row-button', 'aria-haspopup': 'dialog', onclick: (/** @type {Event} */ e) => explain(behind(), /** @type {HTMLElement} */ (e.currentTarget)) }, inside)
      : h('div', { class: 'row-button' }, inside));
}

/**
 * The weight a full bar stands for: a little more than the largest weight or target in the list.
 * @param {Array<{ weight: number, target: number }>} rows
 */
export const barScale = (rows) => Math.max(0, ...rows.flatMap((r) => [r.weight, r.target])) * 1.1;
