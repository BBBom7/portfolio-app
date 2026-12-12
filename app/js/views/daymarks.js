/**
 * The buying window as seven day-marks: closed days struck out, sessions outlined, the buying day filled.
 *
 * @module app/views/daymarks
 */
import { h } from '../dom.js';
import { buyingWindow } from '../window.js';

/**
 * @param {object} o
 * @param {string} o.today       YYYY-MM-DD, the date the engine calls today
 * @param {string[]} o.holidays  London market holidays
 * @param {string} [o.month]     YYYY-MM, the month whose window to show; by the date when left out
 * @returns {HTMLElement}
 */
export function dayMarks({ today, holidays, month }) {
  const w = buyingWindow(today, holidays, month);
  return h('div', { class: 'window', 'data-window': w.ym },
    // One picture to a screen reader, read out by its label: the marks alone would be seven bare numbers.
    h('ol', { class: 'daymarks', role: 'img', 'aria-label': w.label },
      w.days.map((d) => h('li', { 'data-day': d.day, 'data-kind': d.kind },
        h('span', { class: 'weekday', text: d.letter }),
        h('span', { class: 'daymark', text: d.day })))),
    h('p', { class: 'window-caption', text: w.caption }));
}
