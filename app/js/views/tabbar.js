/**
 * The tab bar (B, 18 Dec 2026): a floating pill of frosted glass with five places. A soft lens sits behind the tab in
 * use and slides to the next one; that tab's icon and label are heavier. A change of tab gives a light tick where the
 * phone can. Nothing here is brass: brass marks the buying window alone.
 *
 * @module app/views/tabbar
 */
import { h } from '../dom.js';
import { icon } from './icons.js';

/** @import { IconName } from './icons.js' */

/**
 * @typedef {object} Tab
 * @property {string} id
 * @property {string} label
 * @property {IconName} icon
 * @property {string} href
 * @property {boolean} [dot]      something there is worth a look
 * @property {string} [dotLabel]  what the dot means, for a screen reader
 */

/** The switch a tick is asked of, made the first time one is needed. */
let tickSwitch = /** @type {HTMLElement | null} */ (null);

/**
 * A light tick. An iPhone gives one only through a switch control (iOS 18 and later), so one sits out of sight and is
 * flipped; other phones take the vibration call. Neither is promised: where there is none, nothing happens.
 */
export function tick() {
  try {
    if (typeof navigator.vibrate === 'function') { navigator.vibrate(8); return; }
    if (!tickSwitch?.isConnected) {
      tickSwitch = h('label', { class: 'tick', 'aria-hidden': 'true' }, h('input', { type: 'checkbox', switch: '', tabindex: '-1' }));
      document.body.append(tickSwitch);
    }
    tickSwitch.click();
  } catch { /* no haptics here */ }
}

/**
 * Draws the bar into its nav element, or brings it up to date. The bar's parts stay in place from one drawing to the
 * next, so the lens slides from the tab it was on.
 *
 * @param {HTMLElement} nav
 * @param {Tab[]} tabs
 * @param {string} current  the id of the tab that is open
 */
export function tabBar(nav, tabs, current) {
  let bar = /** @type {HTMLElement | null} */ (nav.querySelector(':scope > .tab-pill'));
  if (!bar || bar.dataset.tabs !== tabs.map((t) => t.id).join(' ')) {
    bar = h('div', { class: 'tab-pill glass', 'data-tabs': tabs.map((t) => t.id).join(' ') },
      h('span', { class: 'tab-lens', 'aria-hidden': 'true' }),
      tabs.map((t) => h('a', { href: t.href, class: 'tab', 'data-tab': t.id, onclick: (/** @type {Event} */ e) => { if (/** @type {HTMLElement} */ (e.currentTarget).getAttribute('aria-current') !== 'page') tick(); } },
        icon(t.icon), h('span', { text: t.label }))));
    nav.replaceChildren(bar);
  }
  bar.style.setProperty('--tab', String(Math.max(0, tabs.findIndex((t) => t.id === current))));
  for (const t of tabs) {
    const link = /** @type {HTMLElement} */ (bar.querySelector(`[data-tab="${t.id}"]`));
    if (t.id === current) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    const dot = link.querySelector('.tab-dot');
    if (t.dot && !dot) link.append(h('span', { class: 'tab-dot', role: 'img', 'aria-label': t.dotLabel ?? 'New' }));
    else if (t.dot && dot) dot.setAttribute('aria-label', t.dotLabel ?? 'New');
    else if (!t.dot) dot?.remove();
  }
}
