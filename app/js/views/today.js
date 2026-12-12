/**
 * Today: the month's state and amount, the orders, the portfolio value and the dips, all from one engine run.
 *
 * @module app/views/today
 */
import { h, fact } from '../dom.js';
import { dayMarks } from './daymarks.js';
import { usd, shares, percent, day } from '../format.js';

/** @import { Result, Dip } from '../../../engine/types.js' */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * @param {Result['action'][0]} action
 * @returns {string} the month's state as a heading
 */
export function stateLabel(action) {
  const month = MONTHS[Number(action.ym.slice(5, 7)) - 1];
  switch (action.state) {
    case 'first': return 'First Purchase Due';
    case 'due': return 'Monthly Purchase Due';
    case 'late': return 'Monthly Purchase Late';
    case 'partial': return 'Monthly Purchase Part Done';
    default: return `Done for ${month}`;
  }
}

/** @param {Dip} d */
function dipLine(d) {
  const drop = `${d.set_by === '1m' ? 'One-month' : 'Three-month'} drop ${d.set_drop.toFixed(1)}%`;
  const extra = d.no_extra
    ? 'No extra suggested: the fund is near twice its target.'
    : `Suggested extra ${usd(d.range_low, 0)} to ${usd(d.range_high, 0)}, limit ${usd(d.limit)}.`;
  return h('li', { 'data-dip': d.ticker },
    h('strong', { text: `${d.ticker} ${d.label ?? ''}`.trim() }),
    h('span', { text: `${d.level_name}. ${drop}. ${extra}${d.on_orders ? ' Also on this month\u2019s orders.' : ''}` }));
}

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @param {string | null} o.asOf  the close date of the prices
 * @param {string[]} o.holidays   London market holidays
 * @returns {HTMLElement}
 */
export function todayView({ result, asOf, holidays }) {
  if (!result) return h('section', { 'data-view': 'today' }, h('h2', { text: 'Today' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const action = result.action[0], summary = result.summary[0], total = result.order_total[0];
  const open = action.state !== 'done';
  return h('section', { 'data-view': 'today' },
    h('h2', { 'data-fact': 'state', text: stateLabel(action) }),
    dayMarks({ today: action.today_iso, holidays }),
    h('dl', { class: 'facts' },
      fact(open ? 'Amount to Invest' : 'Monthly Amount', usd(action.amount_usd, 0), 'amount'),
      fact('Portfolio Value', usd(summary.total), 'value'),
      fact('Gain', `${usd(summary.gain)} (${percent(summary.gain_pct)})`),
      fact('Prices As Of', day(asOf), 'prices-as-of')),
    open && result.buy_plan.length > 0 && h('section', null,
      h('h3', { text: 'Orders' }),
      h('ul', { class: 'rows' }, result.buy_plan.map((o) => h('li', { 'data-order': o.ticker },
        h('strong', { text: `${o.ticker} ${o.label ?? ''}`.trim() }),
        h('span', { text: `${shares(o.shares)} shares, limit ${usd(o.limit)}, cost ${usd(o.cost)}` })))),
      total && h('p', { text: `Total ${usd(total.spend)} including ${usd(total.fees)} in fees. ${usd(total.left)} left over.` })),
    result.dips.length > 0 && h('section', null,
      h('h3', { text: 'Dip Watch' }),
      h('ul', { class: 'rows' }, result.dips.map(dipLine))));
}
