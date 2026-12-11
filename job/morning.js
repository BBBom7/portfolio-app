/**
 * What the morning run works out after fetching: the engine's dips on the stored prices, and the three
 * readings of each fund's one-month and three-month change. Nothing is sent yet.
 *
 * @module job/morning
 */
import { run, periodChange } from '../engine/index.js';
import { alertBlocked } from './fetch-prices.js';

/** @import { Inputs } from '../engine/types.js' */
/** @import { Prices, State } from './fetch-prices.js' */
/** @import { PriceRow } from './series.js' */

/** @param {PriceRow[]} rows */
const bars = (rows) => rows.map(([date, open, close]) => ({ date, open, close }));

/**
 * Until a reading is chosen against the reference figures, the trading day nearest the date is used.
 *
 * @param {Omit<Inputs, 'quotes' | 'market'>} data  plan, settings, holdings, buys and prefs
 * @param {Prices} prices
 * @param {State} state
 * @param {string[]} holidays
 * @param {Date | string | number} now
 * @returns {{ eligible: Array<{ ticker: string, level: number }>, blocked: string[] }}
 */
export function morningDips(data, prices, state, holidays, now) {
  const quotes = data.plan.map(({ ticker }) => {
    const rows = prices.funds[ticker] ?? [];
    /** @param {number} days */
    const change = (days) => periodChange(bars(rows), { days, holidays }).nearest?.change ?? null;
    return { ticker, close: rows.at(-1)?.[2] ?? null, month: change(30), quarter: change(90) };
  });
  const market = [{ ticker: 'SPX', close: prices.spx.series.at(-1)?.[2] ?? null, high_all: prices.spx.record }];
  const { dips } = run({ ...data, quotes, market }, { now });
  const stopped = alertBlocked(state);
  return {
    eligible: dips.filter((d) => !stopped.has(d.ticker)).map((d) => ({ ticker: d.ticker, level: d.level })),
    blocked: dips.filter((d) => stopped.has(d.ticker)).map((d) => d.ticker),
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
