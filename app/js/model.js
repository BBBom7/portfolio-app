/**
 * From the stored data files to what the screens show: the engine's inputs, built the same way the morning
 * run builds them, and one engine run. The clock is passed in.
 *
 * @module app/model
 */
import { run, liveView } from '../../engine/index.js';
import { quotesFromPrices, marketFromPrices } from '../../job/quotes.js';
import calendar from '../../job/holidays-london.json' with { type: 'json' };
import { withAsks } from './ask.js';

/** @import { Inputs, Result, Order, OrderTotal } from '../../engine/types.js' */
/** @import { StoredBuy } from './merge.js' */
/** @import { LivePrice } from './live.js' */
/** @import { LiveView } from '../../engine/live-value.js' */

/** London market holidays, from the list the jobs use. */
export const HOLIDAYS = /** @type {string[]} */ (calendar.holidays);

/**
 * The stored data files by name: plan, settings, holdings, buys, prefs, sleeves, prices, status.
 * @typedef {Record<string, any>} Files
 */

/**
 * @param {Files} files
 * @param {StoredBuy[]} buys  the purchases to count: the stored ones with the phone's unsent changes applied
 * @param {Record<string, number>} [asks]  live asks typed on the order tickets, by ticker
 * @returns {Inputs}
 */
export function buildInputs(files, buys, asks = {}) {
  return {
    plan: files.plan,
    settings: files.settings ?? null,
    holdings: files.holdings ?? [],
    buys,
    prefs: files.prefs ?? null,
    quotes: withAsks(quotesFromPrices(files.plan, files.prices, HOLIDAYS), asks),
    market: marketFromPrices(files.prices),
    sleeves: files.sleeves ?? null,
  };
}

/**
 * @param {Files} files
 * @param {StoredBuy[]} buys
 * @param {Date | string | number} now
 * @param {Record<string, number>} [asks]  live asks typed on the order tickets, by ticker
 * @returns {{ inputs: Inputs, result: Result }}
 */
export function compute(files, buys, now, asks = {}) {
  const inputs = buildInputs(files, buys, asks);
  return { inputs, result: run(inputs, { now }) };
}

/**
 * The next buy at today's prices (B, 16 Dec 2026): the orders rule 6 places for an amount typed in, on today's holdings
 * at the latest stored closes. No price typed on a ticket and no live price is used. Shown on Today once the month is
 * done; nothing is stored, and no order, dip or alert depends on it.
 *
 * @param {Files} files
 * @param {StoredBuy[]} buys
 * @param {Date | string | number} now
 * @param {number} amount  next month's amount: what rule 5 shows once the month is done
 * @returns {{ orders: Order[], total: OrderTotal } | null}
 *   null when there is no amount to place
 */
export function nextBuy(files, buys, now, amount) {
  if (!(amount > 0)) return null;
  const r = run(buildInputs(files, buys), { now, params: { amt: amount } });
  return { orders: r.buy_plan, total: r.order_total[0] };
}

/**
 * The value, the gain overall and the moves at the live prices (display only; B, 17 Dec 2026): the engine's live value
 * on the stored files and the sheet's rows, each read with the date it traded on its exchange's clock. The engine
 * decides which rows count; the S&P 500's row is not a plan fund and is not used. With no rows, these are the stored
 * closes' own figures. No order, dip or alert reads them.
 *
 * @param {Files} files
 * @param {StoredBuy[]} buys
 * @param {Record<string, LivePrice>} livePrices
 * @returns {LiveView}
 */
export function liveFigures(files, buys, livePrices) {
  const live = Object.fromEntries(Object.entries(livePrices).map(([t, q]) => [t, { price: q.price, date: q.time.slice(0, 10) }]));
  return liveView({ plan: files.plan, prices: files.prices, holdings: files.holdings ?? [], buys, live });
}

/**
 * @param {Files} files
 * @returns {boolean} whether the files the engine cannot run without are all there
 */
export const canCompute = (files) => Boolean(files.plan && files.prices);
