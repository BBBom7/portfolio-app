/**
 * Portfolio totals.
 *
 * @module engine/summary
 * @import { Position, Summary } from './types.js'
 */

/**
 * Total value; money invested (price paid plus fees); gain = value − invested; the day's and week's moves in
 * dollars, from each fund's daily and weekly change; funds owned; the largest holding; whether prices are live.
 *
 * @param {Position[]} positions
 * @returns {Summary[]}
 */
export function summary(positions) {
  const total = positions.reduce((s, r) => s + r.value, 0);
  const invested = positions.reduce((s, r) => s + r.invested, 0);
  /** @param {'change' | 'week'} k */
  const move = (k) => positions.reduce((s, r) => {
    const pct = r[k];
    return s + (pct != null ? r.value - r.value / (1 + pct / 100) : 0);
  }, 0);
  const owned = positions.filter((r) => r.shares > 0);
  const top = owned.slice().sort((a, b) => b.value - a.value)[0] || null;
  const priced = positions.filter((r) => r.mode != null);
  return [{
    total, invested, gain: total - invested, gain_pct: invested > 0 ? (total - invested) / invested * 100 : null,
    day_change: move('change'), week_change: move('week'), owned: owned.length,
    top_ticker: top ? top.ticker : null, top_weight: top ? top.weight : null,
    live: priced.length > 0 && priced.every((r) => String(r.mode).startsWith('streaming')),
  }];
}
