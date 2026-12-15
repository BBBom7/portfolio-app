/**
 * What the morning run works out after fetching: the engine's dips on the stored prices, and the three
 * readings of each fund's one-month and three-month change. Sending is in `alerts.js`.
 *
 * @module job/morning
 */
import { run, periodChange } from '../engine/index.js';
import { alertBlocked } from './fetch-prices.js';
import { quotesFromPrices, marketFromPrices } from './quotes.js';

/** @import { Inputs, Result } from '../engine/types.js' */
/** @import { Prices, State } from './fetch-prices.js' */
/** @import { PriceRow } from './series.js' */

/** @param {PriceRow[]} rows */
const bars = (rows) => rows.map(([date, open, close]) => ({ date, open, close }));

/**
 * The quotes come from `quotes.js`, which the app shares.
 *
 * @param {Omit<Inputs, 'quotes' | 'market'>} data  plan, settings, holdings, buys and prefs
 * @param {Prices} prices
 * @param {State} state
 * @param {string[]} holidays
 * @param {Date | string | number} now
 * @returns {{ eligible: Array<{ ticker: string, level: number }>, blocked: string[], result: Result }}  `result` is the engine run the alerts are built from
 */
export function morningDips(data, prices, state, holidays, now) {
  const quotes = quotesFromPrices(data.plan, prices, holidays);
  const result = run({ ...data, quotes, market: marketFromPrices(prices) }, { now });
  const { dips } = result;
  const stopped = alertBlocked(state);
  return {
    eligible: dips.filter((d) => !stopped.has(d.ticker)).map((d) => ({ ticker: d.ticker, level: d.level })),
    blocked: dips.filter((d) => stopped.has(d.ticker)).map((d) => d.ticker),
    result,
  };
}

/**
 * All three readings for the latest stored close, for comparison with the reference figures.
 *
 * @param {Prices} prices
 * @param {string[]} tickers
 * @param {string[]} holidays
 */
export function performanceReadings(prices, tickers, holidays) {
  const date = prices.asOf;
  if (!date) return null;
  /** @type {Record<string, unknown>} */
  const funds = {};
  for (const ticker of tickers) {
    const rows = prices.funds[ticker] ?? [];
    const row = rows.find((r) => r[0] === date);
    if (!row) continue;
    /** @param {number} days */
    const reading = (days) => {
      const p = periodChange(bars(rows), { days, holidays, asOf: date });
      return { target_date: p.target_date, nearest: p.nearest, on_or_before: p.on_or_before, on_or_after: p.on_or_after };
    };
    funds[ticker] = { close: row[2], perf_1m: reading(30), perf_3m: reading(90) };
  }
  return { date, funds };
}
