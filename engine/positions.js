/**
 * Your funds: shares, value, cost, gain, weight and gap to target for every fund in the plan.
 *
 * @module engine/positions
 * @import { PlanRow, Holding, Buy, Quote, Position } from './types.js'
 */

/**
 * Shares = starting holdings plus every recorded purchase. Value = shares × latest price.
 * Invested = shares × price paid + fees. Average cost = invested ÷ shares bought. Gain = value − invested.
 * Weight is the fund's share of the total; gap is target − weight, in percentage points.
 *
 * @param {PlanRow[]} plan
 * @param {Holding[]} holdings
 * @param {Buy[]} buys
 * @param {Quote[]} quotes
 * @returns {Position[]}
 */
export function positions(plan, holdings, buys, quotes) {
  /** @type {Record<string, Quote>} */
  const q = Object.fromEntries(quotes.map((r) => [r.ticker, r]));
  /** @type {Record<string, number>} */
  const shares = {};
  /** @type {Record<string, number>} */
  const bought = {};
  /** @type {Record<string, number>} */
  const invested = {};
  for (const h of holdings) shares[h.ticker] = (shares[h.ticker] || 0) + (Number(h.shares) || 0);
  for (const b of buys) {
    const n = Number(b.shares) || 0;
    shares[b.ticker] = (shares[b.ticker] || 0) + n;
    bought[b.ticker] = (bought[b.ticker] || 0) + n;
    invested[b.ticker] = (invested[b.ticker] || 0) + n * (Number(b.price) || 0) + (Number(b.fee) || 0);
  }
  const rows = plan.map((p) => {
    /** @type {Partial<Quote>} */
    const x = q[p.ticker] || {};
    const n = shares[p.ticker] || 0;
    return { p, x, n, value: x.close != null ? n * x.close : 0 };
  });
  const total = rows.reduce((s, r) => s + r.value, 0);
  return rows.map(({ p, x, n, value }) => {
    const weight = total > 0 ? value / total * 100 : 0;
    const gap = Number(p.target) - weight;
    const inv = invested[p.ticker] || 0;
    const status = total === 0 ? 'Not bought yet' : gap >= 2 ? 'Needs more' : gap <= -3 ? 'Above target' : 'On target';
    return {
      ticker: p.ticker, label: p.label || p.role, sleeve: p.sleeve, target: Number(p.target), weight, gap,
      gap_usd: total > 0 ? Number(p.target) / 100 * total - value : null, shares: n, value,
      invested: inv, avg_price: bought[p.ticker] ? inv / bought[p.ticker] : null,
      gain: inv > 0 ? value - inv : null, gain_pct: inv > 0 ? (value - inv) / inv * 100 : null,
      price: x.close ?? null, change: x.change ?? null, week: x.week ?? null, month: x.month ?? null,
      quarter: x.quarter ?? null, mode: x.mode ?? null, status,
    };
  });
}
