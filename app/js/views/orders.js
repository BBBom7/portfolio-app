/**
 * The orders sheet on a day with no buy due (B, 16 Dec 2026, in the look of 18 Dec 2026): the next buying day, the
 * next window's seven days, and the orders the next buy would place at today's prices, with their fees and total.
 * Each cost opens its inputs. Nothing here can be marked filled: these are not orders to place yet.
 *
 * @module app/views/orders
 */
import { h } from '../dom.js';
import { usd, shares, day } from '../format.js';
import { figure } from './figure.js';
import { fundId } from './tile.js';

/** @import { Order, OrderTotal } from '../../../engine/types.js' */

/** Said under the next buy's inputs. */
export const NEXT_NOTE = 'At today\u2019s prices, on today\u2019s holdings. The orders can change until the window opens, as prices move.';

/**
 * @param {object} o
 * @param {string} o.line   the next buying day and what it would place, in a sentence
 * @param {Node | null} o.window   the next window's day-marks
 * @param {Order[]} o.orders   the engine's orders for next month's amount, at the latest stored closes
 * @param {OrderTotal | null | undefined} o.total
 * @param {string | null} o.asOf   the close the prices are from
 * @param {(ticker: string, size?: number) => Node | null} o.tile
 * @returns {HTMLElement}
 */
export function nextOrdersView({ line, window: marks, orders, total, asOf, tile }) {
  return h('div', { class: 'orders', 'data-orders': 'next' },
    line && h('p', { class: 'sheet-line', 'data-orders-line': '', text: line }),
    marks,
    orders.length > 0 && h('ul', { class: 'tickets' }, orders.map((o) => h('li', { class: 'ticket', 'data-next-order': o.ticker },
      h('div', { class: 'ticket-head' },
        fundId(tile(o.ticker, 36), o.ticker, o.label),
        h('p', { class: 'order-sum' },
          figure(usd(o.cost), () => ({
            title: `${o.ticker} order`,
            inputs: [['Shares', shares(o.shares)], [`Price on ${day(asOf)}`, usd(o.price, 4)], ['Limit', usd(o.limit)], ['Cost', usd(o.cost)]],
            note: NEXT_NOTE,
            rule: 'orders',
          }), { class: 'strong' }),
          h('span', { class: 'quiet', text: `${shares(o.shares)} \u00d7 ${usd(o.limit)}` })))))),
    orders.length > 0 && total && h('p', { class: 'tickets-total', 'data-next-total': '' },
      `Fees about ${usd(total.fees)}. Total `,
      figure(usd(total.spend + total.fees), () => ({
        title: 'Next buy total',
        inputs: [['Amount to invest', usd(total.amount)], ['Cost of the orders', usd(total.spend)], ['Fees', usd(total.fees)], ['Total', usd(total.spend + total.fees)], ['Left over', usd(total.left)]],
        note: NEXT_NOTE,
        rule: 'orders',
      }), { id: 'next-total', class: 'strong' }),
      '.'));
}
