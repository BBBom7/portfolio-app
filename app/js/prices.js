/**
 * Prices on screen (B, 16 Dec 2026): a fund's price now and its change, a chart's range counted back from the last
 * close, the range's high and low, and where the purchases sit on it. It decides nothing: the engine's figures still
 * come from the stored closes.
 *
 * @module app/prices
 */
import { usd, percent, dayShort } from './format.js';
import { liveTime } from './live.js';
import { periodChange } from '../../engine/index.js';

/** @import { LivePrice } from './live.js' */
/** @typedef {[string, number | null, number, ...unknown[]]} PriceRow  date, open, close, then anything else */

/**
 * The chart's ranges: the calendar days each line counts back from the last close, and the calendar days its change
 * counts back by rule 9 (30 and 90, as Dips and the sheet's one- and three-month change; a year is 365).
 */
export const RANGES = /** @type {Array<[string, number, number]>} */ ([['1M', 31, 30], ['3M', 92, 90], ['1Y', 366, 365]]);

/**
 * A range's change by rule 9: the latest close against the open of the trading day nearest `days` calendar days back,
 * so a chart says the same one- and three-month change as the sheet under it and as Dips (17 Dec 2026).
 * @param {PriceRow[]} rows      every stored close, oldest first
 * @param {number} days
 * @param {string[]} holidays    the weekdays with no session
 * @returns {number | null}      in percent; null when that day has no stored open
 */
export function rangeChange(rows, days, holidays) {
  return rangeReading(rows, days, holidays)?.change ?? null;
}

/**
 * What a range's change by rule 9 is measured between: the latest close, and the open of the trading day nearest
 * `days` calendar days back, with that day's date. A fund's page shows these behind each period's change.
 * @param {PriceRow[]} rows      every stored close, oldest first
 * @param {number} days
 * @param {string[]} holidays    the weekdays with no session
 * @returns {{ from: string, open: number, to: string, close: number, change: number } | null}  null when that day has no stored open
 */
export function rangeReading(rows, days, holidays) {
  const bars = rows.map(([date, open, close]) => ({ date, open, close }));
  const p = periodChange(bars, { days, holidays }), near = p.nearest;
  if (!near || near.open == null || near.change == null || p.latest_date == null || p.latest_close == null) return null;
  return { from: near.date, open: near.open, to: p.latest_date, close: p.latest_close, change: near.change };
}

/**
 * The weekdays between a series' first and last row that have no row: the S&P 500's own holidays, which the London
 * list does not know.
 * @param {PriceRow[]} rows  oldest first
 * @returns {string[]}
 */
export function seriesGaps(rows) {
  if (!rows.length) return [];
  const have = new Set(rows.map((r) => r[0])), out = [];
  for (let t = Date.parse(rows[0][0] + 'T00:00:00Z'), end = Date.parse(/** @type {PriceRow} */ (rows.at(-1))[0] + 'T00:00:00Z'); t <= end; t += 86400000) {
    const d = new Date(t), iso = d.toISOString().slice(0, 10);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !have.has(iso)) out.push(iso);
  }
  return out;
}

/**
 * @typedef {object} PriceNow
 * @property {'live' | 'close'} source
 * @property {number} price
 * @property {number | null} base     what the change is against: the last close for a live price, the close before for a close
 * @property {number | null} change   in percent
 * @property {string} [time]          a live price's trade time, on its exchange's clock
 * @property {number} [at]            a live price's moment
 * @property {string} [date]          a close's date
 */

/**
 * A live price is the price now only when it traded on a later date than the last close, on its exchange's clock, as
 * the live value counts it (17 Dec 2026): before the open the sheet still holds the last close's own trades.
 * @param {{ rows: PriceRow[], live: LivePrice | null | undefined, after?: string | null }} o  `after`: the date a live price
 *   must be later than, the latest stored close over the plan as the value reads it; the fund's own last close if none
 * @returns {PriceNow | null}
 */
export function priceNow({ rows, live, after = null }) {
  const last = rows.at(-1), prev = rows.at(-2);
  if (!last) return null;
  /** @param {number} a @param {number | null} b */
  const pct = (a, b) => (b ? (a / b - 1) * 100 : null);
  if (live && live.time.slice(0, 10) > (after ?? last[0])) return { source: 'live', price: live.price, base: last[2], change: pct(live.price, last[2]), time: live.time, at: live.at };
  return { source: 'close', price: last[2], base: prev ? prev[2] : null, change: prev ? pct(last[2], prev[2]) : null, date: last[0] };
}

/**
 * The price line under a fund's name.
 * @param {PriceNow | null} now
 * @param {Date | number} clock  the moment, for the live price's time on the phone's clock
 * @param {string} [zone]        the phone's own time zone unless one is given
 */
export function priceText(now, clock, zone) {
  if (!now) return '';
  if (now.source === 'live') return `Live ${usd(now.price)}${now.change == null ? '' : ` · ${percent(now.change)} today`} · ${liveTime(Number(now.at), clock, zone)}`;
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
 * A range's highest and lowest close and its first and last day. Its change is `rangeChange`, by rule 9.
 * @param {PriceRow[]} rows
 * @returns {{ high: number, low: number, from: string, to: string } | null}
 */
export function rangeStats(rows) {
  if (!rows.length) return null;
  const closes = rows.map((r) => r[2]), first = rows[0], last = /** @type {PriceRow} */ (rows.at(-1));
  return { high: Math.max(...closes), low: Math.min(...closes), from: first[0], to: last[0] };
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
