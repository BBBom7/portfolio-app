/**
 * Prices on screen (B, 16 Dec 2026): a fund's price now and its change, a chart's range counted back from the last
 * close, the range's high and low, and where the purchases sit on it. It decides nothing: the engine's figures still
 * come from the stored closes.
 *
 * @module app/prices
 */
import { usd, percent, dayShort } from './format.js';
import { liveTime } from './live.js';

/** @import { LivePrice } from './live.js' */
/** @typedef {[string, number | null, number, ...unknown[]]} PriceRow  date, open, close, then anything else */

/** The chart's ranges, with the calendar days each counts back from the last close. */
export const RANGES = /** @type {Array<[string, number]>} */ ([['1M', 31], ['3M', 92], ['1Y', 366]]);

/**
 * @typedef {object} PriceNow
 * @property {'live' | 'close'} source
 * @property {number} price
 * @property {number | null} base     what the change is against: the last close for a live price, the close before for a close
 * @property {number | null} change   in percent
 * @property {string} [time]          a live price's trade time, London wall clock
 * @property {string} [date]          a close's date
 */

/**
 * @param {{ rows: PriceRow[], live: LivePrice | null | undefined }} o
 * @returns {PriceNow | null}
 */
export function priceNow({ rows, live }) {
  const last = rows.at(-1), prev = rows.at(-2);
  if (!last) return null;
  /** @param {number} a @param {number | null} b */
  const pct = (a, b) => (b ? (a / b - 1) * 100 : null);
  if (live) return { source: 'live', price: live.price, base: last[2], change: pct(live.price, last[2]), time: live.time };
  return { source: 'close', price: last[2], base: prev ? prev[2] : null, change: prev ? pct(last[2], prev[2]) : null, date: last[0] };
}

/**
 * The price line under a fund's name.
 * @param {PriceNow | null} now
 * @param {string} today  YYYY-MM-DD in London
 */
export function priceText(now, today) {
  if (!now) return '';
  if (now.source === 'live') return `Live ${usd(now.price)}${now.change == null ? '' : ` · ${percent(now.change)} today`} · ${liveTime(String(now.time), today)}`;
  return `${usd(now.price)}${now.change == null ? '' : ` · ${percent(now.change)}`} on ${dayShort(now.date)}`;
}

/**
 * The rows of a range: those dated no more than `days` calendar days before the last close.
 * @param {PriceRow[]} rows  oldest first
 * @param {number} days
 */
export function rangeRows(rows, days) {
  const last = rows.at(-1);
  if (!last) return [];
  const from = new Date(Date.parse(last[0] + 'T00:00:00Z') - days * 86400000).toISOString().slice(0, 10);
  return rows.filter((r) => r[0] >= from);
}

/**
 * @param {PriceRow[]} rows
 * @returns {{ high: number, low: number, from: string, to: string, change: number } | null}
 */
export function rangeStats(rows) {
  if (!rows.length) return null;
  const closes = rows.map((r) => r[2]), first = rows[0], last = /** @type {PriceRow} */ (rows.at(-1));
  return { high: Math.max(...closes), low: Math.min(...closes), from: first[0], to: last[0], change: (last[2] / first[2] - 1) * 100 };
}

/**
 * Where a fund's purchases sit on a range: each on the first day of the range on or after its date. A purchase before
 * the range, after its last day, or without a date is left out.
 * @param {PriceRow[]} rows
 * @param {Array<{ ticker: string, date?: unknown, price?: unknown }>} buys
 * @param {string} ticker
 * @returns {Array<{ index: number, price: number }>}
 */
export function purchaseMarks(rows, buys, ticker) {
  if (!rows.length) return [];
  return buys.filter((b) => b.ticker === ticker && /^\d{4}-\d{2}-\d{2}$/.test(String(b.date)) && String(b.date) >= rows[0][0])
    .map((b) => ({ index: rows.findIndex((r) => r[0] >= String(b.date)), price: Number(b.price) }))
    .filter((m) => m.index >= 0);
}
