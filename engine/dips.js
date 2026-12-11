/**
 * Dip watch: funds that have dropped enough to be a good buy, and the optional extra to consider.
 *
 * @module engine/dips
 * @import { Position, Action, Order, Dip } from './types.js'
 */

/** One-month drop thresholds in percent (good, very good, exceptional), by sleeve. */
export const THRESHOLDS = /** @type {Record<string, [number, number, number]>} */ ({
  Core: [7, 12, 18],
  Growth: [10, 15, 22],
  Theme: [12, 20, 30],
});

/** A three-month drop counts when it reaches this many times the one-month threshold. */
export const QUARTER_MULTIPLIER = 1.5;

/** Level names, by level. */
export const LEVEL_NAMES = ['', 'Good price', 'Very good price', 'Exceptional price'];

/** Suggested extra as a percent of the monthly amount (low, high), by level. */
export const EXTRA_PCT = [[0, 0], [25, 50], [50, 75], [75, 100]];

/**
 * Funds at or below their target that have dropped enough, graded by how unusual the drop is for that kind
 * of fund. A three-month drop of 1.5 times the one-month threshold also counts. The top of the suggested
 * range is 100% of the monthly amount whenever the market is in a deep dip. One bonus a month, except that an
 * exceptional dip still shows after a bonus. Funds already in this month's orders are left out.
 *
 * @param {Position[]} positions
 * @param {Action[]} action
 * @param {Order[]} buy_plan
 * @returns {Dip[]}
 */
export function dips(positions, action, buy_plan) {
  /** @type {Partial<Action>} */
  const a = action[0] || {};
  const planned = new Set(buy_plan.map((o) => o.ticker));
  const monthly = Number(a.monthly_usd) || 0;
  /** @type {Dip[]} */
  const rows = [];
  for (const r of positions) {
    if (!(/** @type {number} */ (r.price) > 0) || r.status === 'Above target' || planned.has(r.ticker)) continue;
    const price = /** @type {number} */ (r.price);
    const t = THRESHOLDS[r.sleeve] || THRESHOLDS.Theme;
    const d1 = r.month != null ? -r.month : 0, d3 = r.quarter != null ? -r.quarter : 0;
    let level = 0;
    for (let i = 0; i < 3; i++) if (d1 >= t[i] || d3 >= t[i] * QUARTER_MULTIPLIER) level = i + 1;
    if (!level || (a.bonus_used && level < 3)) continue;
    const lo = EXTRA_PCT[level][0], hi = a.market === 'deep' ? 100 : EXTRA_PCT[level][1];
    const limit = Math.round(price * 100) / 100;
    const range_low = Math.round(monthly * lo / 100), range_high = Math.round(monthly * hi / 100);
    rows.push({
      ticker: r.ticker, label: r.label, sleeve: r.sleeve, level, level_name: LEVEL_NAMES[level], month: r.month, quarter: r.quarter,
      t1: t[0], t2: t[1], t3: t[2], weight: r.weight, target: r.target, status: r.status, limit,
      range_low, range_high, shares_low: Math.floor(range_low / limit), shares: Math.floor(range_high / limit), monthly,
    });
  }
  return rows.sort((x, y) => y.level - x.level || (x.month ?? 0) - (y.month ?? 0));
}
