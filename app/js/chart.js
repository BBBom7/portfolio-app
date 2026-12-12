/**
 * The geometry behind the charts: where a gauge's fill and ticks sit, how a line is scaled into its box, the
 * portfolio's value day by day. It draws nothing and decides nothing: every figure it places comes from the
 * engine's result or the stored prices.
 *
 * @module app/chart
 */

/** @import { Dip, ProjectionRow } from '../../engine/types.js' */

/** @param {number} n */
const tenth = (n) => Math.round(n * 10) / 10;
/** @param {number} n */
const hundredth = (n) => Math.round(n * 100) / 100;
/** @param {number} n @param {number} lo @param {number} hi */
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** The three dip levels, as the steps of the gauge name them. */
const STEP_NAMES = ['Good', 'Very good', 'Exceptional'];

/**
 * A dip gauge: three steps, one for each level, each with the drop it starts at. A level set by the
 * three-month drop is shown against the three-month thresholds, which are 1.5 times as far. The steps reached
 * are the engine's level, read as it is: nothing here compares the drop with a threshold again.
 *
 * @param {Pick<Dip, 't1' | 't2' | 't3' | 'set_by' | 'level'>} dip
 * @returns {{ thresholds: number[], period: '1 month' | '3 months', steps: Array<{ name: string, from: number, reached: boolean, current: boolean }>, next: { name: string, at: number } | null }}
 *   `current` marks the deepest step reached; `next` is the level after it, or null at the deepest
 */
export function gauge(dip) {
  const k = dip.set_by === '3m' ? 1.5 : 1;
  const thresholds = [dip.t1, dip.t2, dip.t3].map((t) => t * k);
  const level = clamp(Math.trunc(Number(dip.level)) || 0, 0, 3);
  return {
    thresholds,
    period: dip.set_by === '3m' ? '3 months' : '1 month',
    steps: thresholds.map((from, i) => ({ name: STEP_NAMES[i], from, reached: i < level, current: i === level - 1 })),
    next: level < 3 ? { name: STEP_NAMES[level], at: thresholds[level] } : null,
  };
}

/**
 * A weight against its target, as shares of a bar in percent. `scale` is the weight the full bar stands for,
 * the same for every bar in a list so that they can be compared.
 *
 * @param {{ weight: number, target: number }} row
 * @param {number} scale
 * @returns {{ fill: number, mark: number }}
 */
export function targetBar(row, scale) {
  if (!(scale > 0)) return { fill: 0, mark: 0 };
  return { fill: tenth(clamp((row.weight / scale) * 100, 0, 100)), mark: tenth(clamp((row.target / scale) * 100, 0, 100)) };
}

/**
 * Values as a line across a box: the lowest on the bottom edge, the highest on the top, `pad` kept clear above
 * and below. `area` is the same line closed along the bottom, for a quiet fill under it.
 *
 * @param {number[]} values
 * @param {{ width: number, height: number, pad?: number, min?: number, max?: number }} box
 * @returns {{ points: Array<{ x: number, y: number }>, line: string, area: string }}
 */
export function linePath(values, { width, height, pad = 2, min, max }) {
  if (values.length === 0) return { points: [], line: '', area: '' };
  const lo = min ?? Math.min(...values), hi = max ?? Math.max(...values);
  const points = values.map((v, i) => ({
    x: hundredth(values.length === 1 ? width / 2 : (i / (values.length - 1)) * width),
    y: hundredth(hi === lo ? height / 2 : height - pad - ((v - lo) / (hi - lo)) * (height - 2 * pad)),
  }));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('');
  const last = points[points.length - 1];
  return { points, line, area: `${line}L${last.x} ${height}L${points[0].x} ${height}Z` };
}

/**
 * The portfolio's value on each day there is a price for: the shares held that day times that day's close.
 * It starts on the first day something is owned. A fund with no bar on a day keeps its last close. Purchases
 * are given by the day they sit on, one mark a day. Beside each day's value is what was put in by then: the cost
 * of every purchase so far, fees included, which on the last day is the engine's "invested". A purchase of a fund
 * that is not in the plan is left out, as the engine leaves it out.
 *
 * @param {object} o
 * @param {Array<{ ticker: string }>} o.plan
 * @param {{ funds: Record<string, Array<[string, number, number, ...unknown[]]>> }} o.prices
 * @param {Array<{ ticker: string, shares?: number, [more: string]: unknown }>} o.holdings  shares held before any recorded purchase
 * @param {Array<{ ticker: string, [more: string]: unknown }>} o.buys   each with a date, shares, a price and a fee
 * @returns {{ points: Array<{ date: string, value: number, putIn: number }>, purchases: Array<{ date: string, index: number, usd: number }> }}
 */
export function valueSeries({ plan, prices, holdings, buys }) {
  const tickers = plan.map((p) => p.ticker);
  /** @type {Record<string, Map<string, number>>} */
  const close = {};
  const dates = new Set();
  for (const t of tickers) {
    close[t] = new Map();
    for (const [date, , c] of prices.funds[t] ?? []) { close[t].set(date, c); dates.add(date); }   // a repeated date: the later row
  }
  const days = [...dates].sort();
  const dated = buys.filter((b) => /^\d{4}-\d{2}-\d{2}$/.test(String(b.date ?? '')) && Number(b.shares) > 0 && tickers.includes(b.ticker))
    .map((b) => ({ ticker: b.ticker, date: String(b.date), shares: Number(b.shares), usd: Number(b.shares) * (Number(b.price) || 0) + (Number(b.fee) || 0) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  /** @type {Record<string, number>} */
  const shares = {};
  /** @type {Record<string, number>} */
  const last = {};
  for (const held of holdings) shares[held.ticker] = (shares[held.ticker] || 0) + (Number(held.shares) || 0);
  /** @type {Array<{ date: string, value: number, putIn: number }>} */
  const points = [];
  let putIn = 0;
  /** @type {Array<{ date: string, index: number, usd: number }>} */
  const purchases = [];
  let next = 0, owned = Object.values(shares).some((n) => n > 0);
  for (const day of days) {
    /** @type {Array<{ date: string, usd: number }>} */
    const landed = [];
    for (; next < dated.length && dated[next].date <= day; next++) {
      const b = dated[next];
      shares[b.ticker] = (shares[b.ticker] || 0) + b.shares;
      putIn += b.usd;
      owned = true;
      const same = landed.find((l) => l.date === b.date);
      if (same) same.usd += b.usd; else landed.push({ date: b.date, usd: b.usd });
    }
    for (const t of tickers) { const c = close[t].get(day); if (c !== undefined) last[t] = c; }
    if (!owned) continue;
    points.push({ date: day, value: tickers.reduce((sum, t) => sum + (shares[t] || 0) * (last[t] || 0), 0), putIn });
    for (const l of landed) purchases.push({ date: l.date, index: points.length - 1, usd: l.usd });
  }
  return { points, purchases };
}

/**
 * The projection as a band: the low and high outcomes as one closed shape, with the middle outcome and the
 * money put in as lines, all on one scale from zero to the highest outcome.
 *
 * @param {Array<Pick<ProjectionRow, 'low' | 'mid' | 'high' | 'put_in'>>} rows
 * @param {{ width: number, height: number, pad?: number }} box
 * @returns {{ max: number, band: string, mid: string, putIn: string }}
 */
export function bandPaths(rows, { width, height, pad = 2 }) {
  if (rows.length === 0) return { max: 0, band: '', mid: '', putIn: '' };
  const max = Math.max(...rows.map((r) => r.high));
  const box = { width, height, pad, min: 0, max: max > 0 ? max : 1 };
  const high = linePath(rows.map((r) => r.high), box), low = linePath(rows.map((r) => r.low), box);
  const back = [...low.points].reverse().map((p) => `L${p.x} ${p.y}`).join('');
  return { max, band: `${high.line}${back}Z`, mid: linePath(rows.map((r) => r.mid), box).line, putIn: linePath(rows.map((r) => r.put_in), box).line };
}

/**
 * How much the portfolio's value moved over the last day, and over the month so far, apart from money paid
 * in: the change in value less the cost of the purchases made in that time. The day is the last day with a
 * price against the one before it. The month is the last day against the last day of the month before.
 *
 * @param {ReturnType<typeof valueSeries>} series
 * @returns {{ day: Move | null, month: Move | null }}
 *
 * @typedef {{ usd: number, from: string, to: string, paidIn: number, fromValue: number, toValue: number }} Move
 */
export function moves({ points, purchases }) {
  const last = points.length - 1;
  /** @param {number} from the index of the day compared against */
  const since = (from) => {
    const paidIn = purchases.filter((p) => p.index > from).reduce((sum, p) => sum + p.usd, 0);
    return { usd: points[last].value - points[from].value - paidIn, from: points[from].date, to: points[last].date, paidIn, fromValue: points[from].value, toValue: points[last].value };
  };
  if (last < 1) return { day: null, month: null };
  const thisMonth = points[last].date.slice(0, 7);
  let before = -1;
  for (let i = last; i >= 0; i--) if (points[i].date.slice(0, 7) < thisMonth) { before = i; break; }
  return { day: since(last - 1), month: before >= 0 ? since(before) : null };
}
