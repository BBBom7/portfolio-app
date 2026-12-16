/**
 * The decision header: the date and the prices' date, the decision in a few words, a line under it, and the
 * seven days of the buying window.
 *
 * @module app/views/header
 */
import { h } from '../dom.js';
import { dayMarks } from './daymarks.js';

/**
 * @param {object} o
 * @param {string} o.date          today, in words
 * @param {string} [o.pricesFrom]  the close date of the prices, as shown: DD MMM YYYY
 * @param {string} o.decision      the decision: "Buy now", "Done for December"
 * @param {string} [o.detail]      one line under it
 * @param {string} o.today         YYYY-MM-DD, the date the engine calls today
 * @param {string[]} o.holidays    London market holidays
 * @param {string} [o.month]       YYYY-MM, the month whose window to show
 * @param {{ state: 'before' | 'open', text: string } | null} [o.session]  today's buying session, when a buy is due
 * @param {boolean} [o.ink]       a day with no buy due: the header is the day's card, ink in the light scheme
 * @param {Array<Node | null | false> | null} [o.body]  drawn between the line and the day-marks: the next buy's orders,
 *   once the month is done; the marks then go without their caption
 * @returns {HTMLElement}
 */
export function decisionHeader({ date, pricesFrom, decision, detail, today, holidays, month, session = null, ink = false, body = null }) {
  return h('header', { class: ink ? 'decision ink-card' : 'decision' },
    h('p', { class: 'decision-meta' }, h('span', { class: 'decision-date', text: date }), pricesFrom && h('span', { class: 't-caption' }, 'Prices from ', h('span', { 'data-fact': 'prices-as-of', text: pricesFrom }))),
    h('h2', { class: 't-headline', 'data-fact': 'state', text: decision }),
    detail && h('p', { class: 'decision-detail', text: detail }),
    body,
    dayMarks({ today, holidays, month, session, caption: !body }));
}
