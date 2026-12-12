/**
 * Rolling numbers: each digit sits on a strip of 0 to 9 that slides to its new place when the figure changes.
 * Adapted from Gold Today's odometer. Under Reduce Motion the styles turn the slide off and the digits simply
 * change. A screen reader is given the figure as one label, not digit by digit.
 *
 * @module app/views/roll
 */
import { h } from '../dom.js';

const DIGIT = /\d/;
/** The shape of the figure last drawn in an element: its digits as "d", everything else as itself. */
const shapes = new WeakMap();

/**
 * Shows `text` (for example "$5,737.19") in `el` as rolling digits. The cents, from the dot on, are marked so
 * the styles can set them smaller and quieter.
 *
 * @param {HTMLElement} el
 * @param {string} text
 */
export function roll(el, text) {
  const chars = [...text], shape = chars.map((c) => (DIGIT.test(c) ? 'd' : c)).join('');
  el.classList.add('roll');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', text);
  if (shapes.get(el) !== shape) {
    shapes.set(el, shape);
    let cents = false;
    el.replaceChildren(...chars.map((c) => {
      if (c === '.') cents = true;
      if (!DIGIT.test(c)) return h('span', { class: cents ? 'roll-cents' : null, 'aria-hidden': 'true', text: c });
      return h('span', { class: cents ? 'roll-digit roll-cents' : 'roll-digit', 'aria-hidden': 'true' },
        h('span', { class: 'roll-space', text: '0' }),
        h('span', { class: 'roll-strip' }, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => h('span', { text: d }))));
    }));
    el.getBoundingClientRect();   // settle the starting place, so the first change slides
  }
  const digits = chars.filter((c) => DIGIT.test(c));
  el.querySelectorAll('.roll-digit').forEach((digit, i) => {
    /** @type {HTMLElement} */ (digit).dataset.digit = digits[i];
    /** @type {HTMLElement} */ (digit.lastElementChild).style.setProperty('--digit', digits[i]);
  });
}
