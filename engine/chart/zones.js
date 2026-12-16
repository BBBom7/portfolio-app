/**
 * Price zones: the dealing range and its halves, the optimal trade entry, order blocks, breaker blocks and fair
 * value gaps. Every zone carries `known_from`, the first bar by whose close it could be known.
 *
 * @module engine/chart/zones
 * @import { Bar } from './series.js'
 * @import { Swing } from './structure.js'
 */

import { openOf } from './series.js';

/**
 * @typedef {object} DealingRange
 * @property {number} low        the latest known swing low
 * @property {number} high       the latest known swing high
 * @property {number} mid        equilibrium, the 50% level
 * @property {number} position   where the last close sits: 0 at the low, 1 at the high (can fall outside)
 * @property {'discount' | 'premium'} half  discount when the last close is below the midpoint
 * @property {number} known_from
 */

/**
 * @typedef {object} Zone
 * @property {'order_block' | 'breaker' | 'fvg' | 'ote'} kind
 * @property {'up' | 'down'} dir  up = a zone price may bounce up from (support); down = resistance
 * @property {number} top
 * @property {number} bottom
 * @property {number} index        the candle (or middle candle) that made it
 * @property {number} known_from
 * @property {number | null} revisited_at  first later bar to trade back into it (order blocks: mitigated)
 * @property {number | null} filled_at     fair value gaps: first later bar to trade through it entirely
 */

/**
 * The range between the latest known swing low and the latest known swing high.
 * @param {Bar[]} bars
 * @param {Swing[]} sw
 * @returns {DealingRange | null}
 */
export function dealingRange(bars, sw) {
  const last = bars.length - 1;
  const known = sw.filter((s) => s.known_from <= last);
  const hi = known.filter((s) => s.type === 'high').pop();
  const lo = known.filter((s) => s.type === 'low').pop();
  if (!hi || !lo || !(hi.price > lo.price)) return null;
  const mid = (hi.price + lo.price) / 2;
  const c = bars[last].c;
  return {
    low: lo.price, high: hi.price, mid, position: (c - lo.price) / (hi.price - lo.price),
    half: c < mid ? 'discount' : 'premium', known_from: Math.max(hi.known_from, lo.known_from),
  };
}

/**
 * Optimal trade entry on the latest up leg: the latest known swing high, with the latest swing low before it.
 * The zone runs from the `shallow` to the `deep` retracement of that leg. The leg is no longer valid once a close
 * falls below its low.
 * @param {Bar[]} bars
 * @param {Swing[]} sw
 * @param {number} shallow  e.g. 0.62
 * @param {number} deep     e.g. 0.79
 * @returns {Zone | null}
 */
export function optimalEntry(bars, sw, shallow, deep) {
  const last = bars.length - 1;
  const hi = sw.filter((s) => s.type === 'high' && s.known_from <= last).pop();
  if (!hi) return null;
  const lo = sw.filter((s) => s.type === 'low' && s.index < hi.index && s.known_from <= last).pop();
  if (!lo || !(hi.price > lo.price)) return null;
  for (let j = hi.index + 1; j <= last; j++) if (bars[j].c < lo.price) return null;
  const leg = hi.price - lo.price;
  return {
    kind: 'ote', dir: 'up', top: hi.price - shallow * leg, bottom: hi.price - deep * leg, index: hi.index,
    known_from: Math.max(hi.known_from, lo.known_from), revisited_at: null, filled_at: null,
  };
}

/**
 * @param {Bar[]} bars
 * @param {number} from
 * @param {(b: Bar) => boolean} hit
 * @returns {number | null}
 */
function firstAfter(bars, from, hit) {
  for (let j = from + 1; j < bars.length; j++) if (hit(bars[j])) return j;
  return null;
}

/**
 * Order blocks and breaker blocks.
 *
 * A displacement candle has a body of at least `displacementAtr` ATRs (ATR of the bar before). For an up
 * displacement, the order block is the last down candle in the `lookback` bars before it; for a down
 * displacement, the last up candle. The zone is that candle's low to high, known at the displacement candle's
 * close. An up block is revisited when a later bar's low reaches its top; a down block when a later bar's high
 * reaches its bottom. A down block that a later close breaks above becomes an up breaker, known at that close.
 *
 * @param {Bar[]} bars
 * @param {number[]} atrs
 * @param {number} displacementAtr
 * @param {number} lookback
 * @returns {Zone[]}
 */
export function orderBlocks(bars, atrs, displacementAtr, lookback) {
  /** @type {Zone[]} */
  const out = [];
  const used = new Set();
  for (let j = 1; j < bars.length; j++) {
    const body = bars[j].c - openOf(bars, j);
    if (!(atrs[j - 1] > 0) || Math.abs(body) < displacementAtr * atrs[j - 1]) continue;
    const up = body > 0;
    for (let k = j - 1; k >= Math.max(0, j - lookback); k--) {
      const kb = bars[k].c - openOf(bars, k);
      if (up ? kb >= 0 : kb <= 0) continue;
      const key = `${k}:${up}`;
      if (!used.has(key)) {
        used.add(key);
        const top = bars[k].h, bottom = bars[k].l;
        out.push({
          kind: 'order_block', dir: up ? 'up' : 'down', top, bottom, index: k, known_from: j,
          revisited_at: firstAfter(bars, j, up ? (b) => b.l <= top : (b) => b.h >= bottom), filled_at: null,
        });
        if (!up) {
          const broke = firstAfter(bars, j, (b) => b.c > top);
          if (broke !== null) {
            out.push({
              kind: 'breaker', dir: 'up', top, bottom, index: k, known_from: broke,
              revisited_at: firstAfter(bars, broke, (b) => b.l <= top), filled_at: null,
            });
          }
        }
      }
      break;
    }
  }
  return out.sort((a, b) => a.known_from - b.known_from || a.index - b.index);
}

/**
 * Three-candle fair value gaps. Up: the third candle's low is above the first candle's high; the gap is between
 * them. Down: the third candle's high is below the first candle's low. Gaps smaller than `minAtr` ATRs (ATR of the
 * middle candle) are ignored. Known at the third candle's close. An up gap is revisited when a later low trades
 * into it and filled when a later low reaches its bottom; a down gap mirrors this with highs.
 *
 * @param {Bar[]} bars
 * @param {number[]} atrs
 * @param {number} minAtr
 * @returns {Zone[]}
 */
export function fairValueGaps(bars, atrs, minAtr) {
  /** @type {Zone[]} */
  const out = [];
  for (let i = 2; i < bars.length; i++) {
    const a = bars[i - 2], c = bars[i];
    const min = minAtr * atrs[i - 1];
    if (!(atrs[i - 1] > 0)) continue;
    if (c.l > a.h && c.l - a.h >= min) {
      const top = c.l, bottom = a.h;
      out.push({
        kind: 'fvg', dir: 'up', top, bottom, index: i - 1, known_from: i,
        revisited_at: firstAfter(bars, i, (b) => b.l < top), filled_at: firstAfter(bars, i, (b) => b.l <= bottom),
      });
    } else if (c.h < a.l && a.l - c.h >= min) {
      const top = a.l, bottom = c.h;
      out.push({
        kind: 'fvg', dir: 'down', top, bottom, index: i - 1, known_from: i,
        revisited_at: firstAfter(bars, i, (b) => b.h > bottom), filled_at: firstAfter(bars, i, (b) => b.h >= top),
      });
    }
  }
  return out;
}
