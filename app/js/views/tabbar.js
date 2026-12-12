/**
 * The tab bar at the bottom of the screen: five places, the current one in brass.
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

/**
 * @param {Tab[]} tabs
 * @param {string} current  the id of the tab that is open
 * @returns {HTMLElement[]} the links, for a nav element
 */
export function tabLinks(tabs, current) {
  return tabs.map((t) => h('a', { href: t.href, class: 'tab', 'data-tab': t.id, 'aria-current': t.id === current ? 'page' : null },
    icon(t.icon), h('span', { text: t.label }),
    t.dot && h('span', { class: 'tab-dot', role: 'img', 'aria-label': t.dotLabel ?? 'New' })));
}
