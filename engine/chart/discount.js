/**
 * Rare-discount grades: how rare a fund's fall is in its own history and in the market's, beside today's Dip watch
 * grade for comparison. Research only: nothing here is read by `run()`.
 *
 * Every grade on a day D is read from bars dated before D. A fund line too young for a reading is read from a
 * longer series that stands in for it, until the line has the bars that reading needs.
 *
 * Grades, each 0 to 3 (Good, Very good, Exceptional), or null when they can't be read:
 * - today: Dip watch's level from the one- and three-month drops, with the sleeve thresholds.
 * - R1 rarity: the fall from the highest close of a year, ranked against every earlier reading of the fund.
 * - R2 turn: R1's best grade of the last days, taken only on a day that closes above the days before it.
 * - R3 market: the market's fall from its record close.
 * - R4 market plus rarity: R1, only while the market is far enough under its record.
 * - R5 volatility-adjusted: today's drops in units of the fund's normal volatility.
 *
 * @module engine/chart/discount
 */

import { QUARTER_MULTIPLIER, THRESHOLDS } from '../dips.js';
import { periodChange } from '../performance.js';
import { DISCOUNT } from './config.js';

/** @typedef {import('./series.js').Bar} Bar */

/**
 * @typedef {object} DiscountGrades
 * @property {number | null} today
 * @property {number | null} R1
 * @property {number | null} R2
 * @property {number | null} R3
 * @property {number | null} R4
 * @property {number | null} R5
 */

/**
 * @typedef {object} DiscountReadings
 * @property {number | null} fall     percent under the highest close of the year
 * @property {number | null} rank     the fall's rank among the earlier readings, in percent
 * @property {number | null} market   percent the market is under its record close
 * @property {boolean | null} turn    the last close is above the closes before it
 * @property {number | null} sigma    normal volatility, the standard deviation of daily log changes
 */

/**
 * @typedef {object} DiscountDay
 * @property {string} date
 * @property {'fund' | 'stand-in'} on   the series bought on this day
 * @property {number} index             the day's bar in that series
 * @property {boolean} eligible         every grade can be read
 * @property {DiscountGrades} grades
 * @property {DiscountReadings} readings
 */

/**
 * @typedef {object} DiscountInput
 * @property {Bar[]} fund       the fund's own line; may be empty
 * @property {Bar[]} standIn    a longer series that stands in for the fund before its line has enough bars
 * @property {Bar[]} market     the market index
 * @property {string} sleeve
 * @property {{ fund?: string[], standIn?: string[] }} [holidays]  market holidays of each series, YYYY-MM-DD
 */

/**
 * How many cut-offs a reading reaches, each one inclusive; 0 for a missing reading.
 * @param {number | null} x
 * @param {readonly number[]} cuts  ascending
 * @returns {number}
 */
export function levelFrom(x, cuts) {
  if (x === null || !Number.isFinite(x)) return 0;
  let level = 0;
  for (const c of cuts) if (x >= c) level += 1;
  return level;
}

/**
 * Percent the close at `last` is under the highest close of the `bars` closes ending there.
 * @param {number[]} closes
 * @param {number} last
 * @param {number} bars
 * @returns {number | null} null until the window is full
 */
export function fallFromHigh(closes, last, bars) {
  if (last + 1 < bars) return null;
  let high = -Infinity;
  for (let j = last - bars + 1; j <= last; j++) if (closes[j] > high) high = closes[j];
  return (1 - closes[last] / high) * 100;
}

/**
 * Percent the close at `last` is under the highest close up to it.
 * @param {number[]} closes
 * @param {number} last
 * @returns {number | null} null when there is no close
 */
export function fallFromRecord(closes, last) {
  if (last < 0) return null;
  return fallFromHigh(closes, last, last + 1);
}

/**
 * The first position in an ascending list whose value is at least `x` (`strict`: more than `x`).
 * @param {number[]} sorted @param {number} x @param {boolean} strict
 */
function bound(sorted, x, strict) {
  let lo = 0, hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (strict ? sorted[mid] <= x : sorted[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The share of the readings strictly smaller than `x`, in percent.
 * @param {number[]} sorted  ascending
 * @param {number} x
 * @returns {number | null} null when there is no reading
 */
export function rankBelow(sorted, x) {
  if (!sorted.length) return null;
  return bound(sorted, x, false) / sorted.length * 100;
}

/**
 * Adds a reading to an ascending list, in place.
 * @param {number[]} sorted
 * @param {number} x
 */
export function insertSorted(sorted, x) {
  sorted.splice(bound(sorted, x, true), 0, x);
}

/**
 * Whether the close at `last` is above the highest close of the `bars` closes before it.
 * @param {number[]} closes
 * @param {number} last
 * @param {number} bars
 * @returns {boolean} false when there are too few closes
 */
export function turned(closes, last, bars) {
  if (last < bars) return false;
  let high = -Infinity;
  for (let j = last - bars; j < last; j++) if (closes[j] > high) high = closes[j];
  return closes[last] > high;
}

/**
 * The turn grade's next value: on a turn day the best rarity grade of the window; otherwise the grade it had,
 * never above that best grade, so it lapses when the window holds no grade. A higher grade needs a new turn.
 * @param {number} prev
 * @param {number} best
 * @param {boolean} isTurn
 * @returns {number}
 */
export function nextTurnGrade(prev, best, isTurn) {
  return isTurn ? best : Math.min(prev, best);
}

/**
 * The sample standard deviation of the `bars` daily log changes ending at the close `end`.
 * @param {number[]} closes
 * @param {number} end
 * @param {number} bars
 * @returns {number | null} null when there are too few closes
 */
export function normalVolatility(closes, end, bars) {
  if (end - bars < 0) return null;
  const xs = [];
  for (let j = end - bars + 1; j <= end; j++) xs.push(Math.log(closes[j] / closes[j - 1]));
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1));
}

/**
 * The grade of the larger of the one- and three-month drops, each in units of the normal move over its span.
 * @param {number | null} drop1  percent; positive is a fall; null counts as no drop
 * @param {number | null} drop3
 * @param {number | null} sigma  the normal volatility of a day, as a log change
 * @param {readonly number[]} cuts
 * @returns {number | null} null without a normal volatility
 */
export function volAdjustedLevel(drop1, drop3, sigma, cuts) {
  if (sigma === null || !(sigma > 0)) return null;
  const move = sigma * 100;
  const z1 = (drop1 ?? 0) / (move * Math.sqrt(DISCOUNT.monthBars));
  const z3 = (drop3 ?? 0) / (move * Math.sqrt(DISCOUNT.quarterBars));
  return levelFrom(Math.max(z1, z3), cuts);
}

/**
 * The one- and three-month drops Dip watch reads, from the latest bars: the last close against the open of the
 * trading day nearest 30 and 90 calendar days back. A flagged or missing open counts as no drop.
 * @param {Bar[]} bars  all dated before the day graded
 * @param {string[]} holidays
 * @returns {{ d1: number, d3: number }}
 */
function drops(bars, holidays) {
  const recent = bars.slice(-DISCOUNT.todayLookbackBars).map((b) => ({ date: b.date, open: b.open_ok !== false ? b.o : null, close: b.c }));
  const m = periodChange(recent, { days: 30, holidays }).nearest;
  const q = periodChange(recent, { days: 90, holidays }).nearest;
  return { d1: m && m.change !== null ? -m.change : 0, d3: q && q.change !== null ? -q.change : 0 };
}

/** Dip watch's level from the two drops. @param {{ d1: number, d3: number }} d @param {string} sleeve */
function todayFromDrops({ d1, d3 }, sleeve) {
  const t = THRESHOLDS[sleeve] || THRESHOLDS.Theme;
  let level = 0;
  for (let k = 0; k < 3; k++) if (d1 >= t[k] || d3 >= t[k] * QUARTER_MULTIPLIER) level = k + 1;
  return level;
}

/**
 * Today's Dip watch level (0 to 3) from bars dated before the day graded, with the sleeve's thresholds and the
 * three-month drop counted at 1.5 times. The at-or-below-target and one-bonus conditions are not part of it.
 * @param {Bar[]} bars
 * @param {string} sleeve
 * @param {string[]} holidays
 * @returns {number}
 */
export function todayLevel(bars, sleeve, holidays) {
  return todayFromDrops(drops(bars, holidays), sleeve);
}

/**
 * Every grade on every day of a fund: first the stand-in's days dated before the fund line's first bar, then the
 * fund line's days. Each reading uses the fund line once it has the bars the reading needs before the day, and the
 * stand-in's bars dated before the day until then. The rarity rank is against the readings of the earlier days.
 * @param {DiscountInput} input
 * @returns {DiscountDay[]}
 */
export function discountDays({ fund, standIn, market, sleeve, holidays = {} }) {
  const C = DISCOUNT;
  const fc = fund.map((b) => b.c), sc = standIn.map((b) => b.c), mc = market.map((b) => b.c);
  const start = fund.length ? fund[0].date : null;
  /** @type {{ bar: Bar, on: 'fund' | 'stand-in', index: number }[]} */
  const seq = [];
  standIn.forEach((bar, index) => { if (start === null || bar.date < start) seq.push({ bar, on: 'stand-in', index }); });
  fund.forEach((bar, index) => seq.push({ bar, on: 'fund', index }));

  let f = 0, s = 0, m = 0, r2 = 0;
  /** @type {number[]} */
  const readings = [];
  /** @type {number[]} */
  const recentR1 = [];
  /** @type {DiscountDay[]} */
  const out = [];
  for (const { bar, on, index } of seq) {
    const D = bar.date;
    while (f < fund.length && fund[f].date < D) f++;
    while (s < standIn.length && standIn[s].date < D) s++;
    while (m < market.length && market[m].date < D) m++;
    /** The series a reading needing `need` bars uses: the fund line once it has them, else the stand-in. @param {number} need */
    const source = (need) => (f >= need ? { bars: fund, closes: fc, n: f, hol: holidays.fund || [] }
      : s >= need ? { bars: standIn, closes: sc, n: s, hol: holidays.standIn || [] } : null);

    const t = source(C.todayMinBars);
    const d = t ? drops(t.bars.slice(Math.max(0, t.n - C.todayLookbackBars), t.n), t.hol) : null;
    const today = d ? todayFromDrops(d, sleeve) : null;

    const y = source(C.yearBars);
    const fall = y ? fallFromHigh(y.closes, y.n - 1, C.yearBars) : null;
    let rank = null;
    if (fall !== null) {
      if (readings.length >= C.minReadings) rank = rankBelow(readings, fall);
      insertSorted(readings, fall);
    }
    const R1 = rank === null ? null : levelFrom(rank, C.rarityCuts);

    recentR1.push(R1 ?? 0);
    if (recentR1.length > C.turnHoldBars) recentR1.shift();
    const w = source(C.turnBars + 1);
    const turn = w ? turned(w.closes, w.n - 1, C.turnBars) : null;
    r2 = R1 === null ? 0 : nextTurnGrade(r2, Math.max(...recentR1), turn === true);
    const R2 = R1 === null ? null : r2;

    const market_ = m > 0 ? fallFromRecord(mc, m - 1) : null;
    const R3 = market_ === null ? null : levelFrom(market_, C.marketCuts);
    const R4 = R1 === null || market_ === null ? null : market_ >= C.marketGate ? R1 : 0;

    const v = source(C.volBars + C.volGapBars + 1);
    const sigma = v ? normalVolatility(v.closes, v.n - 1 - C.volGapBars, C.volBars) : null;
    const R5 = d ? volAdjustedLevel(d.d1, d.d3, sigma, C.volCuts) : null;

    const grades = { today, R1, R2, R3, R4, R5 };
    out.push({
      date: D, on, index,
      eligible: Object.values(grades).every((g) => g !== null),
      grades,
      readings: { fall, rank, market: market_, turn, sigma },
    });
  }
  return out;
}
