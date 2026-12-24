/**
 * Where steady investing could lead: an illustration, not a forecast.
 *
 * @module engine/projection
 * @import { Summary, Action, Params, ProjectionRow, ProjFacts } from './types.js'
 */

/**
 * Starts from today's value plus anything still to invest this month, then adds the monthly amount every
 * month, raised each year by the chosen step-up, over the chosen years. Grows at steady yearly returns of 4%,
 * 7% and 10%, compounded monthly: the middle return may be chosen as 5%, 7% or 10% (B, 18 Dec 2026), and the low and
 * high paths are 3 points either side of it. "Put in" is what has been invested plus every future monthly amount.
 * "Real" divides the middle path by 2.5% inflation a year.
 *
 * @param {Summary[]} summary
 * @param {Action[]} action
 * @param {Params | null | undefined} params
 * @returns {ProjectionRow[]}
 */
export function projection(summary, action, params) {
  /** @type {Partial<Summary>} */
  const s = summary[0] || {};
  /** @type {Partial<Action>} */
  const a = action[0] || {};
  const p = params || {};
  const pending = a.state && a.state !== 'done' ? Number(a.amount_usd) || 0 : 0;
  const start = (Number(s.total) || 0) + pending;
  const putStart = (Number(s.invested) || 0) + pending;
  const monthly = Number(p.proj_monthly) > 0 ? Number(p.proj_monthly) : Number(a.monthly_usd) || 0;
  const years = [10, 20, 30].includes(Number(p.proj_years)) ? Number(p.proj_years) : 20;
  const step = [0, 3, 5].includes(Number(p.proj_step)) ? Number(p.proj_step) : 0;
  return paths({ start, put: putStart, monthly, years, step, rate: projRate(p.proj_rate) });
}

/**
 * The three paths, year by year: the low and high returns are 3 points either side of the middle one, and the low one is
 * never a loss. The projection and the planner both draw from here.
 *
 * @param {{ start: number, put: number, monthly: number, years: number, step: number, rate: number }} p
 *   `put` is the money put in before the first month; `step` and `rate` are in percent a year
 * @returns {ProjectionRow[]}
 */
export function paths({ start, put: putStart, monthly, years, step, rate }) {
  /** @param {number} r yearly return as a fraction */
  const sim = (r) => {
    const out = [start];
    let v = start;
    for (let y = 0; y < years; y++) {
      const m = monthly * Math.pow(1 + step / 100, y);
      for (let k = 0; k < 12; k++) v = v * (1 + r / 12) + m;
      out.push(v);
    }
    return out;
  };
  const lo = sim(Math.max(0, rate - 3) / 100), mid = sim(rate / 100), hi = sim((rate + 3) / 100);
  let put = putStart;
  /** @type {ProjectionRow[]} */
  const rows = [];
  for (let y = 0; y <= years; y++) {
    if (y > 0) put += monthly * Math.pow(1 + step / 100, y - 1) * 12;
    rows.push({ year: y, put_in: put, low: lo[y], mid: mid[y], high: hi[y], real: mid[y] / Math.pow(1.025, y), monthly, step, years });
  }
  return rows;
}

/**
 * The middle yearly return in percent: 5, 7 or 10; anything else means 7.
 * @param {unknown} v
 * @returns {number}
 */
export const projRate = (v) => ([5, 7, 10].includes(Number(v)) ? Number(v) : 7);

/**
 * What the projection means, on its middle path (7% a year unless another middle return is given): growth = the
 * middle path's end value − money put in; monthly income = 4% of the value a year ÷ 12; milestones = the first year the
 * middle path passes $100K, $250K, $500K and $1M; crash check = the middle path halfway through, then 35% lower;
 * fees = the same plan at the middle return against it minus 1.85% a year; each extra $100 a month = its value at the
 * middle return over the same years.
 *
 * @param {ProjectionRow[]} projection
 * @param {unknown} [middle]  the middle yearly return the projection was run with, in percent; 7 when not given
 * @returns {ProjFacts[]}
 */
export function projFacts(projection, middle) {
  if (!projection.length) return [];
  const end = projection[projection.length - 1], Y = end.year;
  /** @param {number} v */
  const first = (v) => { const r = projection.find((x) => x.mid >= v); return r ? r.year : null; };
  const r = projRate(middle) / 100, i = r / 12, extra100 = 100 * (Math.pow(1 + i, Y * 12) - 1) / i;
  const half = Math.round(Y / 2), before = projection[half].mid;
  let v = projection[0].mid, v2 = v;
  for (let y = 0; y < Y; y++) {
    const m = end.monthly * Math.pow(1 + end.step / 100, y);
    for (let k = 0; k < 12; k++) { v = v * (1 + r / 12) + m; v2 = v2 * (1 + (r - 0.0185) / 12) + m; }
  }
  return [{
    years: Y, end_mid: end.mid, end_low: end.low, end_high: end.high, put_in: end.put_in, growth: end.mid - end.put_in,
    growth_share: end.mid > 0 ? (end.mid - end.put_in) / end.mid * 100 : 0, real: end.real, income: end.mid * 0.04 / 12,
    m100k: first(1e5), m250k: first(2.5e5), m500k: first(5e5), m1m: first(1e6),
    crash_year: half, crash_before: before, crash_after: before * 0.65, fee_saved: v - v2, extra100, monthly: end.monthly,
  }];
}
