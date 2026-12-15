/**
 * Value moves: the portfolio's value on each day there is a price, and how much it moved over a day, a week
 * and a month apart from money paid in. The Today screen and the weekly summary both read this, so the phone
 * and the summary agree. Built in the app in Phase 4 and moved here in Phase 5 (decided December 12, 2026).
 *
 * @module engine/moves
 */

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
 * The Monday of the week a date falls in.
 * @param {string} date YYYY-MM-DD
 * @returns {string}
 */
export function mondayOf(date) {
  const at = new Date(date + 'T00:00:00Z');
  const back = (at.getUTCDay() + 6) % 7;
  return new Date(at.getTime() - back * 86400000).toISOString().slice(0, 10);
}

/**
 * How much the portfolio's value moved over the last day, the week and the month so far, apart from money paid
 * in: the change in value less the cost of the purchases made in that time. The last day is compared with the
 * day before. The week, Monday to Sunday, is compared with the last day before that Monday. The month is
 * compared with the last day of the month before. A span with no earlier day to compare against is null.
 *
 * @param {ReturnType<typeof valueSeries>} series
 * @returns {{ day: Move | null, week: Move | null, month: Move | null }}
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
  /** @param {string} before the index of the last day dated before this one @returns {number} */
  const lastBefore = (before) => {
    for (let i = last; i >= 0; i--) if (points[i].date < before) return i;
    return -1;
  };
  if (last < 1) return { day: null, week: null, month: null };
  const week = lastBefore(mondayOf(points[last].date));
  const month = lastBefore(points[last].date.slice(0, 7) + '-01');
  return { day: since(last - 1), week: week >= 0 ? since(week) : null, month: month >= 0 ? since(month) : null };
}
