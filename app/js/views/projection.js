/**
 * The projection's card on Portfolio (B, 18 Dec 2026, draft G): the picture and the three outcomes of the plan's monthly
 * amount over 20 years. It opens the investment planner, which took the place of the projection's own sheet (24 Dec
 * 2026). The returns are said beside the outcomes, so the raise of the monthly amount is not read as a return (B,
 * 18 Dec 2026: "is it really only 3-5%").
 *
 * @module app/views/projection
 */
import { h, s } from '../dom.js';
import { usd } from '../format.js';
import { bandPaths } from '../chart.js';
import { icon } from './icons.js';

/** @import { Result } from '../../../engine/types.js' */

/** A whole-dollar amount. @param {number} n */
const dollars = (n) => usd(n, 0);

const W = 353, PAD = 8;

/**
 * The card on Portfolio: the band, the middle line and the money put in, and the three outcomes. It opens the planner.
 * @param {Result} result
 * @param {() => void} onOpen  opens the planner
 * @returns {HTMLElement | null}
 */
export function projectionCard(result, onOpen) {
  const facts = result.proj_facts[0];
  if (!facts || result.projection.length < 2) return null;
  const b = bandPaths(result.projection, { width: W, height: 130, pad: PAD });
  const card = h('button', {
    type: 'button', class: 'proj-card', 'data-proj-card': '',
    'aria-label': `${facts.years}-year projection: low ${dollars(facts.end_low)}, middle ${dollars(facts.end_mid)}, high ${dollars(facts.end_high)}. Open the planner.`,
    onclick: onOpen,
  },
  h('span', { class: 'proj-head' }, h('b', { text: `${facts.years}-year projection` }), h('span', { class: 'go' }, icon('chevron', 18))),
  s('svg', { class: 'chart projection', viewBox: `0 0 ${W} 130`, 'aria-hidden': 'true', preserveAspectRatio: 'none' },
    s('path', { class: 'chart-band', d: b.band }), s('path', { class: 'chart-put-in', d: b.putIn }), s('path', { class: 'chart-line', d: b.mid })),
  h('span', { class: 'proj-three' }, [['Low', facts.end_low, 4], ['Middle', facts.end_mid, 7], ['High', facts.end_high, 10]].map(([name, v, rate]) => h('span', { 'data-outcome': String(name).toLowerCase() }, h('small', { text: `${name}, ${rate}%` }), h('b', { text: dollars(Number(v)) })))),
  h('span', { class: 'proj-note', text: `Steady returns of 4%, 7% and 10% a year. An illustration, not a forecast. The dashed line is the ${dollars(facts.put_in)} put in.` }));
  return h('section', { class: 'proj-block' }, card);
}
