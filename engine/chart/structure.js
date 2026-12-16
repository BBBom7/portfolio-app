/**
 * Market structure: swing highs and lows, breaks of structure, changes of character, and the trend they leave.
 *
 * Pivot rule: bar i is a swing low when its low is below the lows of the n bars before it and no higher than the
 * lows of the n bars after it (a swing high mirrors this). Because the n bars after must exist, a swing is known
 * only at the close of bar i + n: that bar is its `known_from`, and nothing may use it before then.
 *
 * @module engine/chart/structure
 * @import { Bar } from './series.js'
 */

import { openOf } from './series.js';

/**
 * @typedef {object} Swing
 * @property {'high' | 'low'} type
 * @property {number} index       the swing bar
 * @property {number} price       its high or low
 * @property {number} known_from  index + n
 */

/**
 * @typedef {object} StructureEvent
 * @property {'bos' | 'choch'} kind  break of structure (with the trend) or change of character (against it)
 * @property {'up' | 'down'} dir
 * @property {number} index          the bar whose close broke the level
 * @property {number} level          the swing price that was broken
 * @property {number} swing          index of the broken swing
 * @property {boolean} displacement  the breaking candle's body was at least the displacement size
 * @property {number} known_from     the breaking bar
 */

/**
 * @param {Bar[]} bars
 * @param {number} n  bars on each side
 * @returns {Swing[]} in order of known_from, then index
 */
export function swings(bars, n) {
  /** @type {Swing[]} */
  const out = [];
  for (let i = n; i + n < bars.length; i++) {
    let low = true, high = true;
    for (let j = i - n; j <= i + n && (low || high); j++) {
      if (j === i) continue;
      const before = j < i;
      if (before ? !(bars[i].l < bars[j].l) : !(bars[i].l <= bars[j].l)) low = false;
      if (before ? !(bars[i].h > bars[j].h) : !(bars[i].h >= bars[j].h)) high = false;
    }
    if (high) out.push({ type: 'high', index: i, price: bars[i].h, known_from: i + n });
    if (low) out.push({ type: 'low', index: i, price: bars[i].l, known_from: i + n });
  }
  return out;
}

/**
 * Walks the bars once. At each bar, the latest swing high and swing low known before that bar are the levels.
 * A close above the swing high is an up break; a close below the swing low is a down break. Each swing breaks
 * once. A break in the direction of the current trend (or with no trend yet) is a break of structure; a break
 * against it is a change of character. Displacement: the breaking candle's body (close minus open, or minus the
 * previous close when the open is unusable) is at least `displacementAtr` times the ATR of the bar before.
 *
 * @param {Bar[]} bars
 * @param {Swing[]} sw            from `swings`
 * @param {number[]} atrs         ATR by bar
 * @param {number} displacementAtr
 * @returns {{ events: StructureEvent[], trend: 'up' | 'down' | 'none' }}
 */
export function structure(bars, sw, atrs, displacementAtr) {
  /** @type {StructureEvent[]} */
  const events = [];
  /** @type {'up' | 'down' | 'none'} */
  let trend = 'none';
  /** @type {Swing | null} */
  let hi = null;
  /** @type {Swing | null} */
  let lo = null;
  let next = 0;
  for (let i = 0; i < bars.length; i++) {
    while (next < sw.length && sw[next].known_from < i) {
      const s = sw[next++];
      if (s.type === 'high') hi = s; else lo = s;
    }
    const b = bars[i];
    const body = b.c - openOf(bars, i);
    const size = i > 0 ? atrs[i - 1] : NaN;
    /** @param {Swing} s @param {'up' | 'down'} dir */
    const push = (s, dir) => {
      events.push({
        kind: trend === 'none' || trend === dir ? 'bos' : 'choch', dir, index: i, level: s.price, swing: s.index,
        displacement: size > 0 && Math.abs(body) >= displacementAtr * size && Math.sign(body) === (dir === 'up' ? 1 : -1),
        known_from: i,
      });
      trend = dir;
    };
    if (hi && b.c > hi.price) { push(hi, 'up'); hi = null; }
    if (lo && b.c < lo.price) { push(lo, 'down'); lo = null; }
  }
  return { events, trend };
}
