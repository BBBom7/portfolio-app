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

/** An extra buy may not take a fund past this many times its target weight. */
export const CAP_MULTIPLE = 2;

/** No extra is suggested when the top of the range, after the cap, is under this many dollars. */
export const MIN_EXTRA_USD = 150;

/**
 * The most extra money a fund can take before it passes twice its target weight:
 * (2 × t × V − F) ÷ (1 − 2 × t), with the target t as a fraction, portfolio value V and fund value F.
 * There is no cap when twice the target is the whole portfolio or more.
 *
 * @param {number} targetPct  the fund's target, in percent
 * @param {number} total      portfolio value V
 * @param {number} value      fund value F
 * @returns {number} dollars; negative when the fund is already past twice its target; Infinity for no cap;
 *   NaN when the target or a value can't be read, which Dip watch treats as no extra
 */
export function extraCap(targetPct, total, value) {
  const t = targetPct / 100;
  return CAP_MULTIPLE * t >= 1 ? Infinity : (CAP_MULTIPLE * t * total - value) / (1 - CAP_MULTIPLE * t);
}

/**
 * Funds at or below their target that have dropped enough, graded by how unusual the drop is for that kind
 * of fund. A three-month drop of 1.5 times the one-month threshold also counts; `set_by` records which drop
 * reached the level (the one-month drop when both did) and `set_drop` is that drop. The top of the suggested
 * range is 100% of the monthly amount whenever the market is in a deep dip. One bonus a month, except that an
 * exceptional dip still shows after a bonus. A fund on this month's orders still shows, with `on_orders` true,
 * so the screen and the alert can say to add the extra to that order.
 *
 * The suggested range is capped so the extra can't take the fund past twice its target weight (`extraCap`).
 * When the capped top is under $150, the row stays but suggests nothing: `no_extra` is true and the range is 0.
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
  const total = positions.reduce((s, r) => s + r.value, 0);
  /** @type {Dip[]} */
  const rows = [];
  for (const r of positions) {
    if (!(/** @type {number} */ (r.price) > 0) || r.status === 'Above target') continue;
    const price = /** @type {number} */ (r.price);
    const t = THRESHOLDS[r.sleeve] || THRESHOLDS.Theme;
    const d1 = r.month != null ? -r.month : 0, d3 = r.quarter != null ? -r.quarter : 0;
    let level = 0;
    for (let i = 0; i < 3; i++) if (d1 >= t[i] || d3 >= t[i] * QUARTER_MULTIPLIER) level = i + 1;
    if (!level || (a.bonus_used && level < 3)) continue;
    const set_by = d1 >= t[level - 1] ? '1m' : '3m';
    const lo = EXTRA_PCT[level][0], hi = a.market === 'deep' ? 100 : EXTRA_PCT[level][1];
    const limit = Math.round(price * 100) / 100;
    const base_low = Math.round(monthly * lo / 100), base_high = Math.round(monthly * hi / 100);
    const cap = extraCap(r.target, total, r.value);
    const high = Math.min(base_high, Math.floor(cap));
    const low = Math.min(base_low, high);
    const no_extra = !(high >= MIN_EXTRA_USD);
    const range_low = no_extra ? 0 : low, range_high = no_extra ? 0 : high;
    rows.push({
      ticker: r.ticker, label: r.label, sleeve: r.sleeve, level, level_name: LEVEL_NAMES[level], month: r.month, quarter: r.quarter,
      t1: t[0], t2: t[1], t3: t[2], weight: r.weight, target: r.target, status: r.status, limit,
      range_low, range_high, shares_low: Math.floor(range_low / limit), shares: Math.floor(range_high / limit), monthly,
      base_low, base_high, cap_usd: Number.isFinite(cap) ? Math.floor(cap) : null, capped: high < base_high, no_extra,
      on_orders: planned.has(r.ticker), set_by, set_drop: set_by === '1m' ? d1 : d3,
    });
  }
  return rows.sort((x, y) => y.level - x.level || (x.month ?? 0) - (y.month ?? 0));
}
