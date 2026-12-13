/**
 * The stored series. `prices.json` holds one accepted row per day, `[date, open, close, source]`, for about
 * 400 days. The whole-bar files hold `[date, open, high, low, close, volume, source]`, are never trimmed, and
 * keep both rows when the source later gives a different value for a day.
 *
 * @module job/series
 */
import { addDays } from './calendar.js';
import { SPLIT_BELOW, SPLIT_ABOVE } from './providers/eodhd.js';

/** @import { DailyBar } from './providers/http.js' */

/** @typedef {[string, number | null, number, string]} PriceRow */
/** @typedef {[string, number | null, number | null, number | null, number, number | null, string]} BarRow */

export const KEEP_DAYS = 400;
const CHANGED_DAYS = 14;

/** @param {DailyBar} bar */
export const sourceOf = (bar) => (bar.adjusted ? 'eodhd+split' : 'eodhd');

/**
 * Adds fetched days to a stored series, holding a day whose close moved more than `limit` from the day before
 * it. The first held day stops the merge: it and the days after it wait for the next run.
 *
 * @param {PriceRow[]} stored
 * @param {DailyBar[]} bars
 * @param {object} rules
 * @param {number} rules.limit                                   largest accepted one-day move, as a fraction
 * @param {(date: string) => boolean} rules.excused              the market explains a large move that day
 * @param {(date: string, close: number) => boolean} rules.confirmed  an earlier run saw this value and held it
 * @param {boolean} rules.backfill                               the first load: nothing is held
 * @param {string} [rules.trusted]                                 days up to this one were accepted before and are not judged again
 * @returns {{ rows: PriceRow[], held: { date: string, close: number, previousClose: number } | null, large: string[] }}
 */
export function mergeSeries(stored, bars, { limit, excused, confirmed, backfill, trusted = '' }) {
  /** @type {Map<string, PriceRow>} */
  const rows = new Map(stored.map((r) => [r[0], r]));
  const incoming = [...bars].sort((a, b) => a.date.localeCompare(b.date));
  const before = incoming.length ? stored.filter((r) => r[0] < incoming[0].date).sort((a, b) => a[0].localeCompare(b[0])) : [];
  let previous = before.length ? before[before.length - 1][2] : null;
  /** @type {{ date: string, close: number, previousClose: number } | null} */
  let held = null;
  /** @type {string[]} */
  const large = [];
  for (const b of incoming) {
    const old = rows.get(b.date);
    // A hair of tolerance, so a move of exactly the limit is not pushed over it by binary arithmetic.
    const big = previous != null && b.date > trusted && (!old || old[2] !== b.close) && Math.abs(b.close / previous - 1) > limit + 1e-9;
    if (big && backfill) large.push(b.date);
    else if (big && !excused(b.date) && !confirmed(b.date, b.close)) {
      held = { date: b.date, close: b.close, previousClose: /** @type {number} */ (previous) };
      break;
    }
    rows.set(b.date, [b.date, b.open, b.close, sourceOf(b)]);
    previous = b.close;
  }
  return { rows: [...rows.values()].sort((a, b) => a[0].localeCompare(b[0])), held, large };
}

/**
 * The factor of a split that happened since the stored days were written, or null. Only a day the source
 * itself adjusted counts, so a single bad value is not taken for a split.
 *
 * @param {PriceRow[]} stored
 * @param {DailyBar[]} bars
 * @returns {number | null}
 */
export function splitFactor(stored, bars) {
  const closes = new Map(stored.map((r) => [r[0], r[2]]));
  for (const b of bars) {
    const old = closes.get(b.date);
    if (!b.adjusted || old == null) continue;
    const ratio = b.close / old;
    if (ratio < SPLIT_BELOW || ratio > SPLIT_ABOVE) return ratio;
  }
  return null;
}

/** The five values of a bar, in the order a bar row holds them after its date. */
const FIELDS = ['open', 'high', 'low', 'close', 'volume'];

/**
 * Two closes are the same when they agree to the cent. A close that comes back with more digits below the cent, as
 * the index's did on 10 Dec 2026 (7046.57, then 7046.5723), is not a change.
 * @param {number} a
 * @param {number} b
 */
const sameClose = (a, b) => Math.round(a * 100) === Math.round(b * 100);

/**
 * Adds fetched bars to a whole-bar file. A day that comes back with another value is kept beside the first. Only a
 * close that moved counts as a change, and goes under review; a revised open, high, low or volume, or a close
 * that only gained digits below the cent, is a revision: kept and reported, not reviewed (B, 13 Dec 2026).
 *
 * @param {BarRow[]} existing
 * @param {DailyBar[]} bars
 * @returns {{ rows: BarRow[], noHighLow: string[], changed: string[], revised: Array<{ date: string, fields: string[] }> }}
 *   changed: days whose close now differs; revised: days the source changed otherwise, with the values it changed
 */
export function appendBars(existing, bars) {
  // The latest value held for each day. Only a value that differs from it is added.
  const latest = new Map(existing.map((r) => [r[0], r]));
  const rows = [...existing];
  /** @type {string[]} */
  const noHighLow = [];
  /** @type {string[]} */
  const changed = [];
  /** @type {Array<{ date: string, fields: string[] }>} */
  const revised = [];
  for (const b of bars) {
    /** @type {BarRow} */
    const row = [b.date, b.open, b.high, b.low, b.close, b.volume, sourceOf(b)];
    const held = latest.get(b.date);
    if (held && JSON.stringify(held.slice(0, 6)) === JSON.stringify(row.slice(0, 6))) continue;
    if (held && !sameClose(held[4], row[4])) changed.push(b.date);
    else if (held) revised.push({ date: b.date, fields: FIELDS.filter((_, k) => held[k + 1] !== row[k + 1]) });
    latest.set(b.date, row);
    rows.push(row);
    if (b.high == null || b.low == null) noHighLow.push(b.date);
  }
  // The sort is stable, so values for the same day stay in the order they arrived.
  rows.sort((a, b) => a[0].localeCompare(b[0]));
  return { rows, noHighLow, changed, revised };
}

/**
 * @param {BarRow[]} rows oldest first
 * @returns {string[]} recent days whose close changed, to the cent, from one value held to the next
 */
export function changedDates(rows) {
  if (!rows.length) return [];
  const since = addDays(rows[rows.length - 1][0], -CHANGED_DAYS);
  /** @type {Set<string>} */
  const out = new Set();
  for (let i = 1; i < rows.length; i++) {
    if (rows[i][0] === rows[i - 1][0] && rows[i][0] >= since && !sameClose(rows[i][4], rows[i - 1][4])) out.add(rows[i][0]);
  }
  return [...out];
}

/**
 * @template {[string, ...unknown[]]} T
 * @param {T[]} rows oldest first
 * @returns {T[]}
 */
export function trimDays(rows) {
  if (!rows.length) return rows;
  const since = addDays(rows[rows.length - 1][0], -KEEP_DAYS);
  return rows.filter((r) => r[0] >= since);
}
