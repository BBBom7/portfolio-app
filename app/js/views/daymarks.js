/**
 * The buying window as seven day-marks, named over them: closed days struck out, sessions ringed, the buying day
 * filled in brass. The next month's window, shown once this month is done, is drawn without brass.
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
 *   marks when today is the marked day
 * @param {boolean} [o.quiet]    a window that is not open: the next month's, drawn without brass and named "Next window"
 * @returns {HTMLElement}
 */
export function dayMarks({ today, holidays, month, session = null, quiet = false }) {
  const w = buyingWindow(today, holidays, month);
  const note = !quiet && session && w.days.some((d) => d.kind === 'today') ? session : null;
  return h('div', { class: 'window', 'data-window': w.ym, 'data-quiet': quiet },
    h('p', { class: 'days-key', 'data-window-key': '', text: `${quiet ? 'Next window' : 'Buying window'}, 01 to 07 ${w.month.slice(0, 3)}` }),
    // One picture to a screen reader, read out by its label: the marks alone would be seven bare numbers. Its
    // items say they are not list items (role "none"), as a list item stands only in a list.
    h('ol', { class: 'daymarks', role: 'img', 'aria-label': w.label },
      w.days.map((d) => h('li', { role: 'none', 'data-day': d.day, 'data-kind': d.kind },
        h('span', { class: 'weekday', text: d.letter }),
        h('span', { class: 'daymark', text: d.day })))),
    note && h('p', { class: 'window-caption', 'data-session': note.state }, note.state === 'open' && h('span', { class: 'open-dot', 'aria-hidden': 'true' }), note.text));
}
