/**
 * The top bar (B, 18 Dec 2026, draft H): the controls that float over the page as it scrolls, each a pane of frosted
 * glass. On Today the buying notice sits at the right, and once the headline has passed out of sight the overall gain
 * takes the left, where the name was; on Portfolio the value does the same. On a fund's page a back button sits at the left, joined by the fund's tile,
 * ticker and price once its own headline has gone, and "Add Purchase" sits at the right, folding to its plus. The
 * name itself is part of the page and leaves with it, so no lettering ever crosses the page's own.
 *
 * In the light scheme the bar takes the ink card's colors while that card is behind it, so its glass and its figures
 * stay readable over ink.
 *
 * @module app/views/topbar
 */
import { h } from '../dom.js';
import { icon } from './icons.js';

/** @import { Child } from '../dom.js' */

/**
 * A glass control of the bar.
 * @param {string} tag
 * @param {Record<string, any>} props  `class` is added to the glass
 * @param {...(Child | Child[])} children
 */
const glass = (tag, props, ...children) => h(tag, { ...props, class: `glass ${props.class ?? ''}`.trim() }, ...children);

/**
 * The buying notice (B, 18 Dec 2026): a pill at the right of Today's bar. The brass dot is there only while the
 * buying window is open and a buy is due. It opens the orders.
 * @param {{ text: string, open: boolean }} notice
 * @param {(opener: HTMLElement) => void} onOpen
 */
export function noticePill(notice, onOpen) {
  return glass('button', { type: 'button', class: 'bar-pill', 'data-open-orders': '', 'data-window-open': notice.open, 'aria-haspopup': 'dialog', onclick: (/** @type {Event} */ e) => onOpen(/** @type {HTMLElement} */ (e.currentTarget)) },
    h('span', { 'data-fact': 'state', text: notice.text }), h('span', { class: 'go' }, icon('chevron', 16)));
}

/**
 * The overall gain, pinned at the left of Today's bar once the headline has passed out of sight. It opens what the
 * headline opens.
 * @param {{ text: string, tone: string }} gain  the gain with its sign, and "gain", "loss" or nothing
 * @param {(opener: HTMLElement) => void} onOpen
 */
export function gainCapsule(gain, onOpen) {
  return glass('button', { type: 'button', class: 'bar-pin', 'data-pin': 'gain', 'aria-haspopup': 'dialog', 'aria-label': `Overall: ${gain.text}`, tabindex: '-1', onclick: (/** @type {Event} */ e) => onOpen(/** @type {HTMLElement} */ (e.currentTarget)) },
    h('span', null, h('b', { class: gain.tone, 'data-pin-figure': '', text: gain.text }), h('small', { text: 'Overall' })));
}

/**
 * The portfolio's value, pinned at the left of Portfolio's bar once the value has passed out of sight. It opens what
 * the value opens.
 * @param {string} value  whole dollars
 * @param {(opener: HTMLElement) => void} onOpen
 */
export function valueCapsule(value, onOpen) {
  return glass('button', { type: 'button', class: 'bar-pin', 'data-pin': 'value', 'aria-haspopup': 'dialog', 'aria-label': `Portfolio value: ${value}`, tabindex: '-1', onclick: (/** @type {Event} */ e) => onOpen(/** @type {HTMLElement} */ (e.currentTarget)) },
    h('span', null, h('b', { 'data-pin-figure': '', text: value }), h('small', { text: 'Portfolio value' })));
}

/** The back button of a fund's page. @param {() => void} onBack */
export const backButton = (onBack) => glass('button', { type: 'button', class: 'bar-round', 'data-back': '', 'aria-label': 'Back', onclick: onBack }, icon('back', 20));

/**
 * A fund's tile, ticker and price, pinned beside the back button once the fund's own headline has gone.
 * @param {Node} tile @param {string} ticker @param {string} price
 */
export const fundCapsule = (tile, ticker, price) => glass('div', { class: 'bar-pin', 'data-pin': 'fund', 'aria-hidden': 'true' }, tile, h('span', null, h('b', { text: ticker }), h('small', { 'data-pin-price': '', text: price })));

/** "Add Purchase" on a fund's page; after a scroll it folds to its plus. @param {() => void} onAdd */
export const addButton = (onAdd) => glass('button', { type: 'button', class: 'bar-pill bar-add', 'data-add-purchase': '', 'aria-label': 'Add Purchase', onclick: onAdd }, icon('plus', 18), h('span', { text: 'Add Purchase' }));

/** The planner's button at the right of Portfolio's bar. @param {() => void} onOpen */
export const plannerPill = (onOpen) => glass('button', { type: 'button', class: 'bar-pill bar-add', 'data-open-planner': '', 'aria-label': 'Planner', onclick: onOpen }, icon('planner', 18), h('span', { text: 'Planner' }));

/** Back to the owner's own figures, on the planner once something was changed. @param {() => void} onReset */
export const resetButton = (onReset) => glass('button', { type: 'button', class: 'bar-pill bar-text', 'data-plan-reset': '', onclick: onReset }, h('span', { text: 'Reset' }));

/**
 * Puts the bar's parts in place.
 * @param {HTMLElement} bar
 * @param {{ left?: Array<Node | null | false>, right?: Node | null | false }} parts
 */
export function fillBar(bar, { left = [], right = null }) {
  bar.replaceChildren(h('div', { class: 'bar-left' }, left), ...(right ? [right] : []));
  updateBar();
}

/**
 * Whether the bar's pinned parts show, and whether the bar is over ink.
 * @param {{ edge: number, line: number }} bar  the top of the bar's controls and the line through their middle, from the top of the screen
 * @param {{ bottom: number } | null} headline  the part of the page the pinned parts stand in for, where it is now
 * @param {Array<{ top: number, bottom: number }>} ink  the page's ink cards, where they are now
 * @returns {{ pinned: boolean, overInk: boolean }}
 */
export function barState(bar, headline, ink) {
  return {
    pinned: headline !== null && headline.bottom <= bar.edge,
    overInk: ink.some((card) => card.top <= bar.line && card.bottom >= bar.line),
  };
}

/** Brings the bar up to date with where the page is. */
export function updateBar() {
  const bar = /** @type {HTMLElement | null} */ (document.querySelector('.topbar'));
  if (!bar) return;
  const box = bar.getBoundingClientRect(), headline = document.querySelector('[data-pin-after]');
  const state = barState({ edge: box.bottom - 44, line: box.bottom - 22 }, headline ? headline.getBoundingClientRect() : null,
    [...document.querySelectorAll('main .ink-card')].map((card) => card.getBoundingClientRect()));
  bar.toggleAttribute('data-pinned', state.pinned);
  bar.classList.toggle('over-ink', state.overInk);
  // a pinned control can be reached by the keyboard only while it shows
  bar.querySelector('button[data-pin]')?.setAttribute('tabindex', state.pinned ? '0' : '-1');
}

let watching = false, frame = 0;

/** Follows the page as it scrolls, once a frame at most. Called once; the bar is found each time. */
export function watchBar() {
  if (watching) return;
  watching = true;
  const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; updateBar(); }); };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
}
