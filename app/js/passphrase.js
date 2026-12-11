/**
 * The passphrase fallback: random words picked by the app, never a phrase of the owner's own choosing and
 * never a short PIN.
 *
 * @module app/passphrase
 */
import { WORDS } from './words.js';

export { WORDS };

/** How many words a suggested passphrase has. Four is the least the app accepts. */
export const SUGGESTED_WORDS = 5;

const draw32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

/**
 * A whole number from 0 to size − 1, each equally likely: a draw above the largest whole multiple of `size`
 * is thrown away and drawn again.
 * @param {number} size
 * @param {() => number} [draw]  a random 32-bit whole number
 * @returns {number}
 */
export function pickIndex(size, draw = draw32) {
  const limit = Math.floor(2 ** 32 / size) * size;
  for (;;) {
    const n = draw();
    if (n < limit) return n % size;
  }
}

/**
 * @param {number} [count]
 * @returns {string} words separated by single spaces
 */
export function suggestPassphrase(count = SUGGESTED_WORDS) {
  return Array.from({ length: count }, () => WORDS[pickIndex(WORDS.length)]).join(' ');
}
