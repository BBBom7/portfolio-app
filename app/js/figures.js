/**
 * Figures for the screen that are not rules (B, 18 Dec 2026, draft H): the day under a finger on Today's line, a
 * fund's range over the last year, its price change over each period, what its page says about London's buying
 * session, and a yearly cost as it is typed. Each is read off the stored closes, the value series or the clock. It
 * decides nothing: no order, dip or alert reads any of them.
 *
 * @module app/figures
 */
import { RANGES, rangeRows, rangeStats, rangeReading } from './prices.js';
import { sessionNote } from './window.js';
import { isTradingDay } from '../../engine/index.js';
import { dips as findDips, THRESHOLDS, QUARTER_MULTIPLIER } from '../../engine/dips.js';
import { localParts } from '../../job/calendar.js';
import { MARKS } from './marks.js';

/** @import { PriceRow } from './prices.js' */
/** @import { Result, Dip } from '../../engine/types.js' */
/** @import { LiveView } from '../../engine/live-value.js' */

const DAY_MS = 86400000;
/** @param {string} iso YYYY-MM-DD @param {number} days @returns {string} that many calendar days earlier */
const daysBefore = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);

/**
 * One day of the value series, as Today says it while a finger holds that day on the line: the value, the money put
 * in by then, the gain overall on that day, and that day's own move, which is rule 12's (the change in value since
 * the close before, less what was paid in on the day). The first day's move is counted from nothing held.
 *
 * @param {Array<{ date: string, value: number, putIn: number }>} points  the value series, oldest first
 * @param {number} index
 * @returns {{ date: string, value: number, putIn: number, gain: number, gainPct: number | null, move: number, movePct: number | null } | null}
 */
export function dayReading(points, index) {
  const at = points[index];
  if (!at) return null;
  const before = index > 0 ? points[index - 1] : { value: 0, putIn: 0 };
  const gain = at.value - at.putIn, move = (at.value - before.value) - (at.putIn - before.putIn);
  return {
    date: at.date, value: at.value, putIn: at.putIn, gain, gainPct: at.putIn > 0 ? gain / at.putIn * 100 : null,
    move, movePct: before.value > 0 ? move / before.value * 100 : null,
  };
}

/**
 * A fund page's ranges, the shortest first. One month, three months and a year are the price chart's own
 * (prices.js); a week and six months are counted the same way, and the year to date counts back to 1 January of the
 * last close's year. Each has the calendar days its line counts back and the calendar days its change counts back by
 * rule 9.
 *
 * @param {string} last  the last close's date, YYYY-MM-DD
 * @returns {Array<{ name: string, days: number, reading: number }>}
 */
export function fundRangesOn(last) {
  const [month, quarter, year] = RANGES.map(([name, days, reading]) => ({ name, days, reading }));
  const sinceNewYear = Math.round((Date.parse(`${last}T00:00:00Z`) - Date.parse(`${last.slice(0, 4)}-01-01T00:00:00Z`)) / DAY_MS);
  return [
    { name: '1W', days: 7, reading: 7 }, month, quarter, { name: '6M', days: 183, reading: 182 },
    ...(sinceNewYear >= 1 ? [{ name: 'YTD', days: sinceNewYear, reading: sinceNewYear }] : []),
    year,
  ];
}

/**
 * The ranges a fund's record is long enough for, each with its price change by rule 9. A range that starts before
 * the record does is not offered, and neither is one whose first day has no stored open to measure from.
 *
 * @param {PriceRow[]} rows      every stored close, oldest first
 * @param {string[]} holidays    the weekdays with no session
 * @returns {Array<{ name: string, days: number, reading: number, change: number, from: string, open: number, to: string, close: number }>}
 *   `change` in percent, from the open on `from` to the close on `to`
 */
export function fundRanges(rows, holidays) {
  const first = rows[0], last = rows.at(-1);
  if (!first || !last) return [];
  return fundRangesOn(last[0])
    .filter((r) => first[0] <= daysBefore(last[0], r.reading))
    .flatMap((r) => { const read = rangeReading(rows, r.reading, holidays); return read ? [{ ...r, ...read }] : []; });
}

/**
 * Where the last close sits in the fund's range over the last year: the lowest and highest close of the year's
 * rows (the price chart's own year), how far along that range the last close is, and how far it has fallen from
 * the high. `whole` says whether the record reaches a year back; when it does not, the range is the record's.
 *
 * @param {PriceRow[]} rows  every stored close, oldest first
 * @returns {{ low: number, high: number, last: number, at: number, fall: number, whole: boolean } | null}
 *   `at` from 0 (at the low) to 1 (at the high); `fall` in percent, zero or negative
 */
export function yearRange(rows) {
  const year = RANGES[RANGES.length - 1], part = rangeRows(rows, year[1]), stats = rangeStats(part);
  const end = rows.at(-1);
  if (!stats || !end) return null;
  const last = end[2];
  return {
    low: stats.low, high: stats.high, last,
    at: stats.high > stats.low ? (last - stats.low) / (stats.high - stats.low) : 1,
    fall: stats.high > 0 ? (last / stats.high - 1) * 100 : 0,
    whole: rows[0][0] <= daysBefore(end[0], year[2]),
  };
}

/**
 * What a fund's page says about London's buying session, 14:30 to 16:15 London time, on Muscat's clock as the
 * orders sheet says it. It names the buying session, because that is the one the app's clock knows: the exchange
 * itself opens hours earlier.
 *
 * @param {Date | string | number} now
 * @param {string[]} holidays  London market holidays
 * @returns {{ state: 'open' | 'before' | 'over' | 'closed', text: string }}
 */
export function sessionWords(now, holidays) {
  const note = sessionNote(now, holidays);
  if (note?.state === 'open') return { state: 'open', text: `Buying session open until ${/** @type {RegExpExecArray} */ (/\d\d:\d\d/.exec(note.text))[0]}` };
  if (note?.state === 'before') return { state: 'before', text: `Buying session opens at ${/** @type {RegExpExecArray} */ (/\d\d:\d\d/.exec(note.text))[0]}` };
  return isTradingDay(localParts(new Date(now).getTime(), 'Europe/London').date, holidays)
    ? { state: 'over', text: 'Buying session over for today' }
    : { state: 'closed', text: 'London closed today' };
}

/** The most a fund's yearly cost can be entered as, in percent. */
export const COST_MAX = 5;

/**
 * A yearly cost as it is typed: a percent from 0 to 5 with at most two decimals, or nothing.
 *
 * @param {string} typed
 * @returns {{ ok: true, value: number | null } | { ok: false, problem: string }}  `value` null for an empty field
 */
export function readCost(typed) {
  const text = typed.trim().replace(/%$/, '').trim();
  if (text === '') return { ok: true, value: null };
  if (!/^\d{1,2}(?:\.\d{1,2})?$/.test(text)) return { ok: false, problem: 'Enter the yearly cost as a percent with up to two decimals, for example 0.20.' };
  const value = Number(text);
  if (value > COST_MAX) return { ok: false, problem: `A yearly cost is between 0% and ${COST_MAX}%.` };
  return { ok: true, value };
}

/** A yearly cost as it is shown: "0.20%". @param {number} cost */
export const costText = (cost) => `${cost.toFixed(2)}%`;

/**
 * @typedef {{ mark?: string, cost?: number }} FundDetail  the mark a fund's tile wears and the fund's yearly cost
 *   in percent, each only when the owner has set it
 */

/**
 * One fund's details as they are stored: a mark the app can draw, and a cost within its range. Anything else is
 * left out, so a file from a newer version is read without being trusted.
 *
 * @param {unknown} raw
 * @returns {FundDetail}
 */
export function cleanDetail(raw) {
  const r = /** @type {Record<string, unknown>} */ (raw && typeof raw === 'object' ? raw : {});
  /** @type {FundDetail} */
  const out = {};
  if (typeof r.mark === 'string' && Object.hasOwn(MARKS, r.mark)) out.mark = r.mark;
  if (typeof r.cost === 'number' && Number.isFinite(r.cost) && r.cost >= 0 && r.cost <= COST_MAX) out.cost = Math.round(r.cost * 100) / 100;
  return out;
}

/**
 * The fund details in use: those in the settings file, with the changes made on this phone and not yet sent laid
 * over them fund by fund.
 *
 * @param {Record<string, unknown> | null | undefined} stored   the settings file's `fundDetails`
 * @param {Record<string, unknown> | null | undefined} [waiting]  the same key of the settings waiting to be sent
 * @returns {Record<string, FundDetail>}
 */
export function detailsInUse(stored, waiting) {
  /** @type {Record<string, FundDetail>} */
  const out = {};
  for (const [ticker, raw] of Object.entries({ ...(stored ?? {}), ...(waiting ?? {}) })) out[ticker] = cleanDetail(raw);
  return out;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The dips rule 7 holds back because the month's one dip bonus is used (B, 22 Dec 2026): funds at a dip level now that
 * the result leaves out. The screens name them, so that they never say "No dips open" while a fund is at one. Nothing
 * is suggested for this month: the rule is as it was, and no alert reads this.
 *
 * @param {Result} result
 * @returns {Dip[]} the deepest first, as the rule orders them
 */
export function hiddenDips(result) {
  if (!result.action[0]?.bonus_used) return [];
  const open = new Set(result.dips.map((d) => d.ticker));
  return findDips(result.positions, result.action.map((a) => ({ ...a, bonus_used: false })), result.buy_plan).filter((d) => !open.has(d.ticker));
}

/** How far of the way to its first dip level a fund has come before it counts as close, and how many are named. */
const CLOSE_FROM = 0.5, CLOSE_MOST = 3;

/**
 * The funds closest to a dip (B, 22 Dec 2026): those more than half of the way to their first level, over one month or
 * three, whichever is further along. A fund over its target is left out, as rule 7 leaves it out.
 *
 * @param {Result} result
 * @param {Array<{ ticker: string }>} inDip  the funds already at a dip level
 * @returns {Array<{ ticker: string, share: number, drop: number, from: number, period: '1 month' | '3 months', month: number | null, quarter: number | null }>}
 *   `share`: the part of the way fallen, from 0 to 1; `drop`: the change so far; `from`: the drop the first level starts at
 */
export function nearestDips(result, inDip) {
  const taken = new Set(inDip.map((d) => d.ticker));
  return result.positions.filter((p) => Number(p.price) > 0 && p.status !== 'Above target' && !taken.has(p.ticker)).map((p) => {
    const first = (THRESHOLDS[p.sleeve] ?? THRESHOLDS.Theme)[0], far = first * QUARTER_MULTIPLIER;
    const month = -(p.month ?? 0) / first, quarter = -(p.quarter ?? 0) / far, longer = quarter > month;
    return {
      ticker: p.ticker, share: Math.max(month, quarter), drop: (longer ? p.quarter : p.month) ?? 0, from: longer ? far : first,
      period: /** @type {'1 month' | '3 months'} */ (longer ? '3 months' : '1 month'), month: p.month, quarter: p.quarter,
    };
  }).filter((x) => x.share > CLOSE_FROM && x.share < 1).sort((a, b) => b.share - a.share).slice(0, CLOSE_MOST);
}

/**
 * The month a dip bonus belongs to, the month after it, and the day the next bonus opens.
 * @param {string} ym YYYY-MM
 */
export function bonusMonth(ym) {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  return { month: MONTH_NAMES[m - 1], next: MONTH_NAMES[m % 12], opens: m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01` };
}

/**
 * What the order fees took of the overall gain (B, 22 Dec 2026): the orders of the funds owned, their fees, and the
 * gain before them. Nothing when there is no gain to split or no fee was paid.
 *
 * @param {Pick<LiveView, 'gain' | 'funds'>} figures
 * @param {Array<{ ticker: string, fee?: unknown }>} buys
 * @returns {{ orders: number, fees: number, before: number } | null}
 */
export function feeParts(figures, buys) {
  if (figures.gain == null) return null;
  const owned = new Set(figures.funds.filter((f) => f.shares > 0).map((f) => f.ticker)), mine = buys.filter((b) => owned.has(b.ticker));
  const fees = mine.reduce((sum, b) => sum + (Number(b.fee) || 0), 0);
  return fees > 0 ? { orders: mine.length, fees, before: figures.gain + fees } : null;
}

/**
 * The funds the price jobs ask to have looked at: those whose two price sources differ (B, 22 Dec 2026). A corrected
 * close of a past day needs nothing done, so it is not one, as it stops no alert (rule 11).
 * @param {{ review?: Array<{ symbol: string, reason?: string }> } | null | undefined} status  data/status.json
 * @returns {string[]}
 */
export const reviewFunds = (status) => [...new Set((status?.review ?? []).filter((r) => r.reason === 'cross-check').map((r) => r.symbol))];
