/**
 * Rolling numbers: each digit sits on a strip of 0 to 9 that slides to its new place when the figure changes.
 * Adapted from Gold Today's odometer. Under Reduce Motion the styles turn the slide off and the digits simply
 * change. The figure is also there as plain text, which a screen reader reads; the rolling digits are decoration.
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
 * @param {string} [id]  a name the tests and the styles can find the figure's text by
 */
export function roll(el, text, id) {
  const chars = [...text], shape = chars.map((c) => (DIGIT.test(c) ? 'd' : c)).join('');
  el.classList.add('roll');
  let plain = /** @type {HTMLElement | null} */ (el.querySelector(':scope > .roll-text')), digitsEl = /** @type {HTMLElement | null} */ (el.querySelector(':scope > .roll-digits'));
  if (!plain || !digitsEl) {
    plain = h('span', { class: 'roll-text', 'data-fact': id });
    digitsEl = h('span', { class: 'roll-digits', 'aria-hidden': 'true' });
    el.replaceChildren(plain, digitsEl);
    shapes.delete(el);
  }
  plain.textContent = text;
  if (shapes.get(el) !== shape) {
    shapes.set(el, shape);
    let cents = false;
    digitsEl.replaceChildren(...chars.map((c) => {
      if (c === '.') cents = true;
      if (!DIGIT.test(c)) return h('span', { class: cents ? 'roll-cents' : null, text: c });
      return h('span', { class: cents ? 'roll-digit roll-cents' : 'roll-digit' },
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
