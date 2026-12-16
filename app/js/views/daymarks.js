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
 * @param {{ state: 'before' | 'open', text: string } | null} [o.session]  today's buying session, said under the
 *   marks in place of the closed days when today is the marked day
 * @param {boolean} [o.caption]  the line under the marks; left out where the card around them says enough (the marks'
 *   own label still names the closed days)
 * @returns {HTMLElement}
 */
export function dayMarks({ today, holidays, month, session = null, caption = true }) {
  const w = buyingWindow(today, holidays, month);
  const note = session && w.days.some((d) => d.kind === 'today') ? session : null;
  return h('div', { class: 'window', 'data-window': w.ym },
    // One picture to a screen reader, read out by its label: the marks alone would be seven bare numbers. Its
    // items say they are not list items (role "none"), as a list item stands only in a list.
    h('ol', { class: 'daymarks', role: 'img', 'aria-label': w.label },
      w.days.map((d) => h('li', { role: 'none', 'data-day': d.day, 'data-kind': d.kind },
        h('span', { class: 'weekday', text: d.letter }),
        h('span', { class: 'daymark', text: d.day })))),
    caption && h('p', { class: 'window-caption', 'data-session': note?.state }, note?.state === 'open' && h('span', { class: 'open-dot', 'aria-hidden': 'true' }), note ? note.text : w.caption));
}
