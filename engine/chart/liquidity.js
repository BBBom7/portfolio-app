/**
 * Sell-side liquidity: prior swing lows, equal lows, and sweeps.
 *
 * - A prior low is a known swing low. It is taken by the first later bar that trades below it.
 * - Equal lows are two swing lows within `tol` ATRs of each other, the later formed before the earlier was taken.
 *   The pool sits at the lower of the two and is known once the later swing is known.
 * - A sweep is a bar that trades below a level known before it and closes back above it. A bar that trades below
 *   and closes below takes the level without a sweep.
 *
 * @module engine/chart/liquidity
 * @import { Bar } from './series.js'
 * @import { Swing } from './structure.js'
 */

/**
 * @typedef {object} Level
 * @property {'low' | 'equal_lows'} kind
 * @property {number} price
 * @property {number} index       the swing bar (the later swing for equal lows)
 * @property {number} known_from
 * @property {number | null} taken_at  first bar after known_from that traded below the price
 */

/**
 * @typedef {object} Sweep
 * @property {Level} level
 * @property {number} index       the sweeping bar
 * @property {number} known_from
 */

/**
 * @param {Bar[]} bars
 * @param {number} price
 * @param {number} after  first bar to check is after + 1
 * @returns {number | null}
 */
function takenAt(bars, price, after) {
  for (let j = after + 1; j < bars.length; j++) if (bars[j].l < price) return j;
  return null;
}

/**
 * @param {Bar[]} bars
 * @param {Swing[]} sw
 * @returns {Level[]}
 */
export function priorLows(bars, sw) {
  return sw.filter((s) => s.type === 'low').map((s) => ({
    kind: /** @type {const} */ ('low'), price: s.price, index: s.index, known_from: s.known_from, taken_at: takenAt(bars, s.price, s.known_from),
  }));
}

/**
 * @param {Bar[]} bars
 * @param {Level[]} lows  from `priorLows`
 * @param {number[]} atrs
 * @param {number} tol    in ATRs
 * @returns {Level[]}
 */
export function equalLows(bars, lows, atrs, tol) {
  /** @type {Level[]} */
  const out = [];
  for (let b = 1; b < lows.length; b++) {
    for (let a = 0; a < b; a++) {
      const x = lows[a], y = lows[b];
      const size = atrs[y.known_from];
      if (!(size > 0) || Math.abs(x.price - y.price) > tol * size) continue;
      if (x.taken_at !== null && x.taken_at <= y.index) continue;
      const price = Math.min(x.price, y.price);
      out.push({ kind: 'equal_lows', price, index: y.index, known_from: y.known_from, taken_at: takenAt(bars, price, y.known_from) });
    }
  }
  return out;
}

/**
 * @param {Bar[]} bars
 * @param {Level[]} levels
 * @returns {Sweep[]}
 */
export function sweeps(bars, levels) {
  /** @type {Sweep[]} */
  const out = [];
  for (const level of levels) {
    const i = level.taken_at;
    if (i !== null && bars[i].c > level.price) out.push({ level, index: i, known_from: i });
  }
  return out.sort((a, b) => a.index - b.index);
}
