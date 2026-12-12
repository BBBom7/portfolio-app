/**
 * Dips: one card for each fund that has dropped enough to be worth optional extra cash, with the drop that
 * set its level and the three levels as steps.
 *
 * @module app/views/dips
 */
import { h } from '../dom.js';
import { usd, shares, percent, weight, day } from '../format.js';
import { gauge } from '../chart.js';
import { dipSteps, stepsLine, noExtraReason } from './gauge.js';
import { fundId } from './pill.js';
import { figure } from './figure.js';
import { icon } from './icons.js';

/** @import { Result, Dip } from '../../../engine/types.js' */

const MINUS = '\u2212';
/** @param {number} n */
const pct = (n) => `${Number(n.toFixed(1))}%`;
/** @param {number} a @param {number} b @param {(n: number) => string} f */
const range = (a, b, f) => (a === b ? f(a) : `${f(a)} to ${f(b)}`);

/**
 * Why the jobs send no alert for a fund, when they hold one back.
 * @param {string} ticker
 * @param {{ stale?: string[], held?: Array<{ symbol: string }>, review?: Array<{ symbol: string }> } | null | undefined} status  data/status.json
 * @returns {string | null}
 */
export function heldBack(ticker, status) {
  if (!status) return null;
  if ((status.stale ?? []).includes(ticker)) return 'No alert is sent for this fund: its price is stale.';
  if ((status.held ?? []).some((x) => x.symbol === ticker)) return 'No alert is sent for this fund: a large move in its price waits for a second reading.';
  if ((status.review ?? []).some((x) => x.symbol === ticker)) return 'No alert is sent for this fund: its price is under review.';
  return null;
}

/**
 * @param {Dip} d
 * @param {string | null} asOf
 */
const dipBehind = (d, asOf) => {
  const g = gauge(d);
  return {
    title: `${d.ticker} ${d.level_name}`,
    inputs: /** @type {Array<[string, string] | false>} */ ([
      ['One-month change', percent(d.month)], ['Three-month change', percent(d.quarter)],
      [`Thresholds over ${g.period === '1 month' ? 'one month' : 'three months'}`, g.thresholds.map(pct).join(', ')],
      ['Level set by', `${g.period === '1 month' ? 'One-month' : 'Three-month'} drop of ${pct(d.set_drop)}`],
      ['Monthly amount', usd(d.monthly, 0)], ['Range before the cap', range(d.base_low, d.base_high, (n) => usd(n, 0))],
      ['Cap', d.cap_usd == null ? 'None' : usd(d.cap_usd, 0)], ['Suggested extra', d.no_extra ? 'None' : range(d.range_low, d.range_high, (n) => usd(n, 0))],
      [`Limit, from the ${day(asOf)} close`, usd(d.limit)], ['Weight', `${weight(d.weight)} of a ${weight(d.target)} target`],
    ]),
    rule: 'dips',
  };
};

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @param {string | null} o.asOf
 * @param {Parameters<typeof heldBack>[1]} o.status
 * @param {(ticker: string) => Node | null} o.pill
 * @param {(ticker: string) => void} o.onBought   "I Bought Some": opens a purchase for this fund
 * @returns {HTMLElement}
 */
export function dipsView({ result, asOf, status, pill, onBought }) {
  if (!result) return h('section', { 'data-view': 'dips' }, h('h2', { class: 'screen-title', text: 'Dips' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const dips = result.dips;
  return h('section', { 'data-view': 'dips' },
    h('header', { class: 'decision' },
      h('h2', { class: 't-headline', 'data-fact': 'dips-state', text: dips.length === 0 ? 'No dip open' : `${dips.length} ${dips.length === 1 ? 'dip' : 'dips'} open` }),
      dips.length > 0 && h('p', { class: 'decision-detail', text: 'Extra cash is optional. One dip bonus a month.' })),
    h('div', { class: 'dip-list' }, dips.map((d, i) => {
      const g = gauge(d), other = d.set_by === '1m' ? d.quarter : d.month, held = heldBack(d.ticker, status);
      // The deepest dip, first in the list, is the screen's card: ink in the light scheme.
      return h('article', { class: i === 0 ? 'card dip-full ink-card' : 'card dip-full', 'data-dip': d.ticker, 'aria-label': `${d.ticker} ${d.level_name}` },
        fundId(pill(d.ticker), d.label, h('span', { class: 'dip-level', text: d.level_name })),
        h('div', { class: 'dip-figures' },
          h('p', { class: 'dip-drop' },
            figure(`${MINUS}${pct(d.set_drop)}`, () => dipBehind(d, asOf), { class: 'figure', id: `dip-${d.ticker}` }),
            h('span', { class: 'quiet', text: g.period })),
          h('div', { class: 'dip-extra' },
            h('p', { class: 'dip-extra-head' },
              h('span', { class: 'quiet', text: 'Suggested extra' }),
              h('strong', { 'data-extra': '', class: d.no_extra ? 'none' : null, text: d.no_extra ? `None: ${noExtraReason(d)}` : range(d.range_low, d.range_high, (n) => usd(n, 0)) })),
            !d.no_extra && h('p', { class: 'dip-shares' }, `${range(d.shares_low, d.shares, shares)} shares at a ${usd(d.limit)} limit`))),
        dipSteps(d),
        h('p', { class: 'steps-line', 'data-steps-line': '', text: stepsLine(d) }),
        other != null && h('p', { class: 'quiet small', text: `${d.set_by === '1m' ? 'Three months' : 'One month'}: ${percent(other)}.` }),
        d.capped && !d.no_extra && h('p', { class: 'quiet small', text: `Capped at ${usd(d.cap_usd, 0)}, so the fund stays under twice its target.` }),
        d.on_orders && h('p', { class: 'quiet small', text: d.no_extra ? 'Also on this month\u2019s orders.' : `Also on this month\u2019s orders: consider adding ${range(d.range_low, d.range_high, (n) => usd(n, 0))} to that order.` }),
        held && h('p', { class: 'callout', 'data-held': '' }, icon('notice', 18), h('span', { text: held })),
        h('button', { type: 'button', class: 'plain', text: 'I Bought Some', onclick: () => onBought(d.ticker) }));
    })));
}
