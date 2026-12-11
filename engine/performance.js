/**
 * Performance math: the one-month and three-month changes, worked out from stored daily prices.
 *
 * The change is the latest close against the open of the trading day 30 (or 90) calendar days back. That day
 * can fall on a weekend or a holiday, so "the trading day 30 days back" has three readings: the trading day
 * nearest that date, the last one on or before it, and the first one on or after it. All three are returned.
 *
 * @module engine/performance
 */

/**
 * One trading day's prices for one fund.
 * @typedef {object} Bar
 * @property {string} date            YYYY-MM-DD
 * @property {number | null} [open]
 * @property {number | null} [close]
 */

/**
 * @typedef {object} Reading
 * @property {string} date            the trading day this reading uses
 * @property {number | null} open     that day's open; null when its bar or open is missing
 * @property {number | null} change   percent change from that open to the latest close; negative means down
 */

/**
 * @typedef {object} Performance
 * @property {number} days
 * @property {string | null} latest_date     the day of the latest close
 * @property {number | null} latest_close
 * @property {string | null} target_date     the calendar day `days` before the latest close
 * @property {Reading | null} nearest        the trading day nearest the target date; the earlier one on a tie
 * @property {Reading | null} on_or_before   the last trading day on or before the target date
 * @property {Reading | null} on_or_after    the first trading day on or after the target date
 */

/**
 * @typedef {object} PerformanceOptions
 * @property {number} days            calendar days back: 30 for one month, 90 for three
 * @property {string[]} [holidays]    market holidays, YYYY-MM-DD
 * @property {string | null} [asOf]   use the latest close on or before this day; the newest close when missing
 */

const DAY_MS = 86400000;
const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/**
 * @param {string} date YYYY-MM-DD
 * @returns {number} whole days since January 1, 1970
 */
function dayNumber(date) {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** @param {number} n whole days since January 1, 1970 */
const isoDate = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);

/**
 * A trading day is a weekday that isn't on the holiday list.
 * @param {string} date YYYY-MM-DD
 * @param {string[]} [holidays]
 * @returns {boolean}
 */
export function isTradingDay(date, holidays = []) {
  const weekday = new Date(dayNumber(date) * DAY_MS).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !holidays.includes(date);
}

/**
 * The change over a period, in all three readings.
 *
 * @param {Bar[]} bars  daily bars for one fund, in any order; a repeated date takes the later bar
 * @param {PerformanceOptions} options
 * @returns {Performance}
 */
export function periodChange(bars, options) {
  const { days, holidays = [], asOf } = options;
  if (!Number.isInteger(days) || days < 1) throw new RangeError('days must be a whole number of at least 1');
  /** @type {Map<string, Bar>} */
  const byDate = new Map();
  for (const b of bars) if (DATE.test(String(b.date))) byDate.set(b.date, b);
  /** @type {Bar | null} */
  let latest = null;
  for (const b of byDate.values()) {
    if (typeof b.close !== 'number' || !Number.isFinite(b.close)) continue;
    if (asOf != null && b.date > asOf) continue;
    if (!latest || b.date > latest.date) latest = b;
  }
  if (!latest) return { days, latest_date: null, latest_close: null, target_date: null, nearest: null, on_or_before: null, on_or_after: null };

  const close = /** @type {number} */ (latest.close);
  const end = dayNumber(latest.date), target = end - days;
  /** @param {number} n */
  const open = (n) => isTradingDay(isoDate(n), holidays);
  /** @type {number | null} */
  let before = null;
  /** @type {number | null} */
  let after = null;
  for (let n = target; n >= target - days; n--) if (open(n)) { before = n; break; }
  for (let n = target; n <= end; n++) if (open(n)) { after = n; break; }
  const near = before == null ? after : after == null ? before : target - before <= after - target ? before : after;

  /**
   * @param {number | null} n
   * @returns {Reading | null}
   */
  const reading = (n) => {
    if (n == null) return null;
    const date = isoDate(n);
    const bar = byDate.get(date);
    const from = bar && typeof bar.open === 'number' && bar.open > 0 ? bar.open : null;
    return { date, open: from, change: from == null ? null : (close - from) / from * 100 };
  };
  return {
    days, latest_date: latest.date, latest_close: close, target_date: isoDate(target),
    nearest: reading(near), on_or_before: reading(before), on_or_after: reading(after),
  };
}
