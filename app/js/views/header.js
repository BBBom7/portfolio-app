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
 * @param {string} [o.pricesFrom]  the date of the prices, in words
 * @param {string} o.decision      the decision: "Buy now", "Done for December"
 * @param {string} [o.detail]      one line under it
 * @param {string} o.today         YYYY-MM-DD, the date the engine calls today
 * @param {string[]} o.holidays    London market holidays
 * @returns {HTMLElement}
 */
export function decisionHeader({ date, pricesFrom, decision, detail, today, holidays }) {
  return h('header', { class: 'decision' },
    h('p', { class: 'decision-meta' }, h('span', { class: 'decision-date', text: date }), pricesFrom && h('span', { class: 't-caption', 'data-fact': 'prices-from', text: pricesFrom })),
    h('h2', { class: 't-headline', 'data-fact': 'state', text: decision }),
    detail && h('p', { class: 'decision-detail', text: detail }),
    dayMarks({ today, holidays }));
}
