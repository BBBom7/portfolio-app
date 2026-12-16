/**
 * Today: the decision in a few words with the buying window under it. When a buy is due, the orders with
 * their total and one button. Always: the portfolio's value with the day's and the month's move, its mix by family
 * against the targets, and the open dips: on a buying day the mix first, in a done month the dips' cards first.
 *
 * @module app/views/today
 */
import { h } from '../dom.js';
import { usd, shares, percent, day } from '../format.js';
import { buyingWindow, sessionNote } from '../window.js';
import { decisionHeader } from './header.js';
import { figure } from './figure.js';
import { roll } from './roll.js';
import { arrow } from './icons.js';
import { sparkline, chartSpan, VALUE_LINE_DAYS } from './charts.js';
import { dipCard } from './gauge.js';
import { fundId } from './pill.js';
import { familyRows, mixCard } from './families.js';

/** @import { Result, Action, Order, OrderTotal, SleeveLabel } from '../../../engine/types.js' */
/** @import { Move, valueSeries } from '../../../engine/moves.js' */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MINUS = '\u2212';

/** A date with its weekday: "Tuesday, 02 Feb 2027". @param {string} iso YYYY-MM-DD */
export const weekdayDate = (iso) => `${WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]}, ${day(iso)}`;

/** @param {string} ym YYYY-MM @returns {string} the month after */
export const monthAfter = (ym) => {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

/**
 * The decision, in words. A month that is done looks ahead to next month's window; any other state shows
 * this month's own.
 *
 * @param {Action} action
 * @param {Order[]} orders
 * @param {OrderTotal | undefined} total
 * @param {string[]} holidays
 * @returns {{ decision: string, detail: string, month: string, buy: boolean }}
 */
export function decide(action, orders, total, holidays) {
  const name = MONTHS[Number(action.ym.slice(5, 7)) - 1];
  if (action.state === 'done') {
    const month = monthAfter(action.ym), next = buyingWindow(action.today_iso, holidays, month).nextDay;
    return { decision: `Done for ${name}`, detail: next ? `Next buying day is ${next}.` : '', month, buy: false };
  }
  const sized = total && orders.length > 0
    ? `${orders.length} ${orders.length === 1 ? 'order' : 'orders'}, ${usd(total.spend + total.fees, 0)} with fees.`
    : 'No order fits the amount left.';
  const lead = action.state === 'late' ? 'The window closed on the 7th. ' : action.state === 'first' ? 'First purchase. ' : action.state === 'partial' ? `${usd(action.amount_usd, 0)} left. ` : '';
  return { decision: action.state === 'partial' ? 'Buy the rest' : 'Buy now', detail: `${lead}${sized}`, month: action.ym, buy: true };
}

/**
 * A move in value, with its sign, an arrow and its color: never color alone.
 * @param {Move} move
 * @param {string} over  "today", "this month"
 * @param {string} id
 */
function moveFigure(move, over, id) {
  const up = move.usd >= 0;
  return figure([arrow(up ? 'up' : 'down'), `${up ? '+' : MINUS}${usd(Math.abs(move.usd))} ${over}`], () => ({
    title: over === 'today' ? 'Move today' : 'Move this month',
    inputs: [
      [`Value on ${day(move.to)}`, usd(move.toValue)], [`Value on ${day(move.from)}`, usd(move.fromValue)],
      ['Paid in since then', usd(move.paidIn)],
      ['Move', `${up ? '+' : MINUS}${usd(Math.abs(move.usd))}`],
    ],
    note: 'The change in value between the two closes, less what was paid in for purchases since the first of them.',
    rule: 'moves',
  }), { id, class: up ? 'move gain' : 'move loss' });
}

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @param {string | null} o.asOf  the close date of the prices
 * @param {string[]} o.holidays   London market holidays
 * @param {Date | string | number} o.now  the moment, for today's buying session
 * @param {ReturnType<typeof valueSeries>} o.series  the portfolio's value day by day
 * @param {{ day: Move | null, month: Move | null }} o.moves  the engine's moves; the week's is for the weekly summary
 * @param {(ticker: string) => Node | null} o.pill
 * @param {(opener: HTMLElement) => void} o.onSeeOrders
 * @param {SleeveLabel[] | null} [o.families]  the sleeves' keys and labels, in the order the result gives them
 * @param {Node | null} [o.live]  the live prices block, or null when no sheet is set (and in the demo)
 * @returns {HTMLElement}
 */
export function todayView({ result, asOf, holidays, now, series, moves, pill, onSeeOrders, families, live = null }) {
  if (!result) return h('section', { 'data-view': 'today' }, h('h2', { class: 'screen-title', text: 'Today' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const action = result.action[0], summary = result.summary[0], total = result.order_total[0], orders = result.buy_plan;
  const d = decide(action, orders, total, holidays);

  const hero = h('span', { class: d.buy ? 't-hero compact' : 't-hero' });
  roll(hero, usd(summary.total, 0), 'value');   // whole dollars; the sheet behind the figure has the cents
  const last = series.points.slice(-30), mix = summary.total > 0 ? familyRows(result, families) : null;

  // The mix (B, 13 Dec 2026): once something is bought, where the money is against where it is meant to be.
  const mixBlock = mix && h('section', { class: 'mix-block' },
    h('div', { class: 'block-head' },
      h('h3', { text: 'Portfolio mix' }),
      h('a', { class: 'pill', href: '#portfolio', text: 'See Portfolio' })),
    mixCard(mix.rows, mix.other));
  const dipsBlock = result.dips.length > 0 && h('section', { class: 'dips-block' },
    h('div', { class: 'block-head' },
      h('h3', { text: `${result.dips.length} ${result.dips.length === 1 ? 'dip' : 'dips'} open` }),
      h('a', { class: 'pill', href: '#dips', text: 'See Dips' })),
    !d.buy && h('div', { class: 'dip-cards' }, result.dips.slice(0, 2).map((dip) => dipCard(dip, { href: '#dips', pill: pill(dip.ticker) }))));

  return h('section', { 'data-view': 'today' },
    decisionHeader({ date: weekdayDate(action.today_iso), pricesFrom: asOf ? day(asOf) : '', decision: d.decision, detail: d.detail, today: action.today_iso, holidays, month: d.month, session: d.buy ? sessionNote(now, holidays) : null, ink: !d.buy }),

    d.buy && orders.length > 0 && h('section', { class: 'card orders-card', 'aria-label': 'Orders' },
      h('ul', { class: 'order-rows' }, orders.map((o) => h('li', { 'data-order': o.ticker },
        fundId(pill(o.ticker), o.label),
        h('p', { class: 'order-sum' },
          figure(usd(o.cost), () => ({
            title: `${o.ticker} order`,
            inputs: [['Shares', shares(o.shares)], [`Price on ${day(asOf)}`, usd(o.price, 4)], ['Limit', usd(o.limit)], ['Cost', usd(o.cost)]],
            rule: 'orders',
          }), { class: 'strong' }),
          h('span', { class: 'quiet small', text: `${shares(o.shares)} \u00d7 ${usd(o.limit)}` }))))),
      total && h('p', { class: 'orders-foot' },
        h('span', { class: 'quiet', text: `Fees about ${usd(total.fees)}` }),
        h('span', null, h('span', { class: 'quiet', text: 'Total ' }), figure(usd(total.spend + total.fees), () => ({
          title: 'Order total',
          inputs: [['Amount to invest', usd(total.amount)], ['Cost of the orders', usd(total.spend)], ['Fees', usd(total.fees)], ['Total', usd(total.spend + total.fees)], ['Left over', usd(total.left)]],
          rule: 'orders',
        }), { id: 'orders-total', class: 'strong' }))),
      h('button', { type: 'button', class: 'primary', 'data-open': 'orders', text: 'See Orders', onclick: (/** @type {Event} */ e) => onSeeOrders(/** @type {HTMLElement} */ (e.currentTarget)) })),

    // the day's prices beside the orders (B, 16 Dec 2026)
    live,

    h('section', { class: 'value-block' },
      h('p', { class: 'quiet label', text: 'Portfolio value' }),
      h('div', { class: 'value-row' },
        figure(hero, () => ({
          title: 'Portfolio value',
          inputs: [
            ...result.positions.filter((p) => p.shares > 0).map((p) => /** @type {[string, string]} */ ([`${p.ticker}: ${shares(p.shares)} \u00d7 ${usd(p.price, 4)}`, usd(p.value)])),
            ['Total', usd(summary.total)], ['Invested', usd(summary.invested)], summary.gain_pct != null && ['Gain', `${usd(summary.gain)} (${percent(summary.gain_pct)})`], ['Prices from', day(asOf)],
          ],
          rule: 'totals',
        }), { class: 'hero-button', label: `Portfolio value, ${usd(summary.total, 0)}` })),
      (moves.day || moves.month) && h('p', { class: 'moves' }, moves.day && moveFigure(moves.day, 'today', 'move-day'), moves.month && moveFigure(moves.month, 'this month', 'move-month')),
      // the line waits for a week of prices, as Portfolio's does (B, 12 Dec 2026)
      !d.buy && last.length >= VALUE_LINE_DAYS && sparkline(last.map((p) => p.value), `Portfolio value from ${day(last[0].date)} to ${day(last[last.length - 1].date)}`),
      !d.buy && last.length >= VALUE_LINE_DAYS && chartSpan(day(last[0].date), day(last[last.length - 1].date))),

    // What can be acted on comes first (B, 13 Dec 2026): on a buying day the dips are one line, under the mix;
    // in a done month their cards are the day's only action, so they come before it.
    d.buy ? [mixBlock, dipsBlock] : [dipsBlock, mixBlock]);
}
