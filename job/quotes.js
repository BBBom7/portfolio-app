/**
 * The engine's price inputs, built from the stored prices: each fund's latest close with its one-month and
 * three-month change, and the S&P 500 against its record. The morning run and the app both build them here,
 * so the screen and the alert start from the same figures. Reads no file and no clock.
 *
 * @module job/quotes
 */
import { periodChange } from '../engine/index.js';

/** @import { Quote, MarketRow } from '../engine/types.js' */
/** @import { Prices } from './fetch-prices.js' */
/** @import { PriceRow } from './series.js' */

/** @param {PriceRow[]} rows */
const bars = (rows) => rows.map(([date, open, close]) => ({ date, open, close }));

/**
 * The trading day nearest the date is used: the "nearest" reading of rule 9, decided December 12, 2026.
 *
 * @param {Array<{ ticker: string }>} plan
 * @param {Prices} prices
 * @param {string[]} holidays
 * @returns {Quote[]}
 */
export function quotesFromPrices(plan, prices, holidays) {
  return plan.map(({ ticker }) => {
    const rows = prices.funds[ticker] ?? [];
    /** @param {number} days */
    const change = (days) => periodChange(bars(rows), { days, holidays }).nearest?.change ?? null;
    return { ticker, close: rows.at(-1)?.[2] ?? null, month: change(30), quarter: change(90) };
  });
}

/**
 * @param {Prices} prices
 * @returns {MarketRow[]}
 */
export function marketFromPrices(prices) {
  return [{ ticker: 'SPX', close: prices.spx.series.at(-1)?.[2] ?? null, high_all: prices.spx.record }];
}
