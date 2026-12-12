/**
 * From the stored data files to what the screens show: the engine's inputs, built the same way the morning
 * run builds them, and one engine run. The clock is passed in.
 *
 * @module app/model
 */
import { run } from '../../engine/index.js';
import { quotesFromPrices, marketFromPrices } from '../../job/quotes.js';
import calendar from '../../job/holidays-london.json' with { type: 'json' };
import { withAsks } from './ask.js';

/** @import { Inputs, Result } from '../../engine/types.js' */
/** @import { StoredBuy } from './merge.js' */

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
 * @param {Files} files
 * @returns {boolean} whether the files the engine cannot run without are all there
 */
export const canCompute = (files) => Boolean(files.plan && files.prices);
