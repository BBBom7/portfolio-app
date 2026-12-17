/**
 * One fetch run: ask for the closes that are missing, check them, and return the new data files. It reads no
 * file, clock or key itself: all of that is passed in, so every case can be tested on the mock provider.
 *
 * The rules are described in RULES.md, "Prices and validation".
 *
 * @module job/fetch-prices
 */
import { addDays, expectedCloseDate, localParts, previousTradingDay } from './calendar.js';
import { isTradingDay } from '../engine/index.js';
import { mergeSeries, splitFactor, appendBars, changedDates, trimDays } from './series.js';
import { ProviderError } from './providers/http.js';

/** @import { DailyBar, Provider } from './providers/http.js' */
/** @import { PriceRow, BarRow } from './series.js' */

export const BUDGET = { eodhd: 20, alphavantage: 25 };
export const HOLD_FUND = 0.2;
export const HOLD_INDEX = 0.1;
export const INDEX_EXCUSE = 0.05;
export const CROSS_LIMIT = 0.005;
const CURRENCY_DAYS = 7;
const CURRENCY_PER_RUN = 3;
const HISTORY_DAYS = 365;      // the free plan gives one year
const OVERLAP_DAYS = 10;       // read again, to see changed values and splits

/**
 * @typedef {object} Prices
 * @property {string | null} asOf
 * @property {'USD'} currency
 * @property {Record<string, PriceRow[]>} funds
 * @property {{ series: PriceRow[], record: number }} spx
 * @property {Record<string, Array<[string, number]>>} crossCheck
 */

/**
 * From this New York time the source's S&P 500 day is final. The market closes at 16:00, but the source's quotes run
 * about 15 minutes late: read at 16:10, the day's close is a price from minutes before the close (17 Dec 2026). Four
 * hours later the night has passed for every run but the night run, which therefore stores the index's day before.
 */
export const INDEX_CLOSE_READY = '20:00';

/**
 * The last day of the S&P 500 a run at this moment may store: New York's date from 20:00 there, else the day before.
 * The source gives the index's day while New York still trades and for a while after, and that unfinished bar must
 * not be stored.
 * @param {Date | string | number} now
 * @returns {string}
 */
export function lastIndexDay(now) {
  const { date, time } = localParts(now, 'America/New_York');
  return time >= INDEX_CLOSE_READY ? date : addDays(date, -1);
}

/** @typedef {{ symbol: string, date: string, close: number, previousClose: number }} Held */
/** @typedef {{ symbol: string, date: string, reason: 'cross-check' | 'bar-changed', close?: number, closeB?: number }} Review */

/**
 * The part of `status.json` this run owns.
 * @typedef {object} State
 * @property {{ eodhd: { failed: string[], currency: Record<string, { currency: string, checked: string }> },
 *              alphavantage: { ran: boolean, failed: string[], missing: string[] } }} providers
 * @property {{ date: string, eodhd: number, alphavantage: number }} callsUsed
 * @property {string[]} stale
 * @property {Held[]} held
 * @property {Review[]} review
 */

/**
 * Funds that cannot raise an alert today: stale, held, or with the two sources apart.
 * @param {Pick<State, 'stale' | 'held' | 'review'>} state
 * @returns {Set<string>}
 */
export function alertBlocked(state) {
  return new Set([
    ...state.stale,
    ...state.held.map((h) => h.symbol),
    ...state.review.filter((r) => r.reason === 'cross-check').map((r) => r.symbol),
  ]);
}

/**
 * @param {object} input
 * @param {Array<{ ticker: string }>} input.plan
 * @param {string[]} input.holidays
 * @param {Date | string | number} input.now
 * @param {Provider & { currency: (ticker: string) => Promise<string> }} input.primary
 * @param {Provider | null} input.cross                the second source, or null when its key is not set
 * @param {Prices} input.prices
 * @param {Record<string, BarRow[]>} input.bars        whole bars by symbol; SPX is the index
 * @param {State | null} input.status                  the last run's state
 * @param {(line: string) => void} input.log
 * @returns {Promise<{ prices: Prices, bars: Record<string, BarRow[]>, state: State, failedAll: boolean }>}
 */
export async function fetchPrices({ plan, holidays, now, primary, cross, prices, bars, status, log }) {
  const expected = expectedCloseDate(now, holidays);
  const today = new Date(now).toISOString().slice(0, 10);          // both sources count calls by UTC day
  const tickers = plan.map((p) => p.ticker);
  const used = status?.callsUsed.date === today ? { ...status.callsUsed } : { date: today, eodhd: 0, alphavantage: 0 };
  const heldBefore = status?.held ?? [];
  const records = { ...status?.providers.eodhd.currency };
  const wholeBars = { ...bars };
  const funds = { ...prices.funds };
  let index = [...prices.spx.series];

  /** @param {string} s */
  const stored = (s) => (s === 'SPX' ? index : funds[s] ?? []);
  /** @param {string} s */
  const lastDate = (s) => stored(s).at(-1)?.[0] ?? '';
  // The latest index day this run may store: the funds' day, or an earlier one while New York's is not final yet.
  const indexUntil = lastIndexDay(now) < expected ? lastIndexDay(now) : expected;
  const indexTarget = isTradingDay(indexUntil, holidays) ? indexUntil : previousTradingDay(indexUntil, holidays);
  /** @param {string} s */
  const missing = (s) => lastDate(s) < (s === 'SPX' ? indexTarget : expected) || heldBefore.some((h) => h.symbol === s);
  /** @param {string} t */
  const inUsd = (t) => records[t]?.currency === 'USD';

  const symbols = ['SPX', ...tickers];
  // Only the very first load, with no history at all, may draw on the welcome calls: one more for each series.
  const cap = BUDGET.eodhd + (symbols.every((s) => !stored(s).length) ? symbols.length : 0);
  /** @type {Set<string>} */
  const failed = new Set();
  let answered = 0;
  let asked = 0;
  let refused = false;

  /**
   * One counted call to the first source.
   * @template T
   * @param {string} symbol
   * @param {() => Promise<T>} request
   * @returns {Promise<T | null>}
   */
  async function ask(symbol, request) {
    if (refused || used.eodhd >= cap) {
      log(`${symbol}: not asked, the day's calls to the first source are used up`);
      return null;
    }
    used.eodhd++;
    asked++;
    try {
      const out = await request();
      answered++;
      return out;
    } catch (e) {
      if (!(e instanceof ProviderError)) throw e;
      failed.add(symbol);
      refused ||= e.limit;
      log(`${symbol}: ${e.message}`);
      return null;
    }
  }

  /** @param {string} ticker */
  async function checkCurrency(ticker) {
    const found = await ask(ticker, () => primary.currency(ticker));
    if (found == null) return;
    records[ticker] = { currency: found, checked: today };
    if (found !== 'USD') log(`${ticker}: quoted in ${found}, not USD; its last value is kept`);
  }

  // A fund whose currency is unknown, or was not USD, is checked before anything is fetched for it.
  for (const t of tickers) {
    if (!records[t] || (!inUsd(t) && records[t].checked !== today)) await checkCurrency(t);
  }
  const wanted = symbols.filter((s) => missing(s) && (s === 'SPX' || inUsd(s)));
  // The weekly recheck only uses calls the closes will not need, and only on a run that fetches closes.
  if (wanted.length) {
    const spare = cap - used.eodhd - wanted.length;
    const due = tickers
      .filter((t) => inUsd(t) && addDays(records[t].checked, CURRENCY_DAYS) <= today)
      .sort((a, b) => records[a].checked.localeCompare(records[b].checked))
      .slice(0, Math.max(0, Math.min(CURRENCY_PER_RUN, spare)));
    for (const t of due) await checkCurrency(t);
  }

  /**
   * Whether the stored index moved much that day. A held index value is not stored, so it excuses nothing.
   * The index is fetched first, so today's accepted value is already in place.
   * @param {string} date
   */
  const indexMovedMuch = (date) => {
    const i = index.findIndex((r) => r[0] === date);
    return i > 0 && Math.abs(index[i][2] / index[i - 1][2] - 1) > INDEX_EXCUSE;
  };

  /** @type {Held[]} */
  const held = [];
  /** @type {Set<string>} */
  const fetched = new Set();
  /** @type {Record<string, string[]>} days whose bar changed in this run */
  const changedNow = {};

  for (const symbol of wanted) {
    if (symbol !== 'SPX' && !inUsd(symbol)) continue;
    const backfill = !stored(symbol).length;
    const yearAgo = addDays(expected, -HISTORY_DAYS);
    const from = backfill ? yearAgo : addDays(lastDate(symbol), -OVERLAP_DAYS);
    const to = symbol === 'SPX' ? indexUntil : expected;
    if (to !== expected) log(`${symbol}: ${expected} is not final in New York yet, so the index is asked up to ${to}`);
    let days = await ask(symbol, () => primary.fetchDaily(symbol, from, to));
    if (days == null) continue;
    let old = stored(symbol);
    let trusted = '';
    const factor = splitFactor(old, days);
    if (factor != null) {
      log(`${symbol}: split seen, reading the whole year again`);
      days = await ask(symbol, () => primary.fetchDaily(symbol, yearAgo, to));
      if (days == null) continue;
      const first = days[0]?.date ?? '';
      // The stored days were judged when they arrived. Re-reading them adjusted is not a new move.
      trusted = lastDate(symbol);
      // Days older than the source still gives are re-adjusted here.
      old = old.map((r) => (r[0] < first
        ? /** @type {PriceRow} */ ([r[0], r[1] == null ? null : Math.round(r[1] * factor * 10000) / 10000, Math.round(r[2] * factor * 10000) / 10000, 'eodhd+split'])
        : r));
    }
    fetched.add(symbol);

    const whole = appendBars(wholeBars[symbol] ?? [], days);
    wholeBars[symbol] = whole.rows;
    changedNow[symbol] = whole.changed;
    if (whole.noHighLow.length) log(`${symbol}: no high or low for ${whole.noHighLow.join(', ')}`);
    for (const r of whole.revised) log(`${symbol}: ${r.date} revised by the source (${r.fields.join(', ')}); the close is the same to the cent, so it is not under review`);

    const merged = mergeSeries(old, days, {
      limit: symbol === 'SPX' ? HOLD_INDEX : HOLD_FUND,
      excused: (date) => symbol !== 'SPX' && indexMovedMuch(date),
      confirmed: (date, close) => heldBefore.some((h) => h.symbol === symbol && h.date === date && Math.abs(close / h.close - 1) <= CROSS_LIMIT),
      backfill,
      trusted,
    });
    if (merged.large.length) log(`${symbol}: large one-day moves in the first load on ${merged.large.join(', ')}`);
    if (merged.held) {
      held.push({ symbol, ...merged.held });
      log(`${symbol}: ${merged.held.date} held until the next run confirms the move`);
    }
    if (symbol === 'SPX') index = merged.rows;
    else funds[symbol] = merged.rows;
  }
  // A day still waiting for a run that could ask for it stays on the list.
  held.push(...heldBefore.filter((h) => !fetched.has(h.symbol) && symbols.includes(h.symbol)));

  const crossCheck = { ...prices.crossCheck };
  /** @param {string} t */
  const second = (t) => crossCheck[t]?.find((r) => r[0] === lastDate(t))?.[1];
  const lacking = () => tickers.filter((t) => lastDate(t) && inUsd(t) && second(t) == null);
  /** @type {string[]} */
  const crossFailed = [];
  if (cross) {
    for (const t of lacking()) {
      if (used.alphavantage >= BUDGET.alphavantage) {
        log(`${t}: not asked, the day's calls to the second source are used up`);
        break;
      }
      used.alphavantage++;
      try {
        const days = await cross.fetchDaily(t, addDays(expected, -HISTORY_DAYS), expected);
        const byDate = new Map([...(crossCheck[t] ?? []), ...days.map((d) => /** @type {[string, number]} */ ([d.date, d.close]))]);
        crossCheck[t] = [...byDate].sort((a, b) => a[0].localeCompare(b[0]));
      } catch (e) {
        if (!(e instanceof ProviderError)) throw e;
        crossFailed.push(t);
        log(`${t}: ${e.message}`);
        if (e.limit) break;
      }
    }
  }
  const crossMissing = cross ? lacking() : [];
  for (const t of crossMissing) log(`${t}: no close from the second source for ${lastDate(t)}`);

  /** @type {Review[]} */
  const review = [];
  for (const t of tickers) {
    const close = stored(t).at(-1)?.[2];
    const other = second(t);
    if (close != null && other != null && Math.abs(other / close - 1) > CROSS_LIMIT + 1e-9) {
      review.push({ symbol: t, date: lastDate(t), reason: 'cross-check', close, closeB: other });
      log(`${t}: the two sources differ by more than 0.5% on ${lastDate(t)}`);
    }
  }
  for (const symbol of symbols) {
    // Every change this run saw, and recent ones from earlier runs.
    const dates = new Set([...(changedNow[symbol] ?? []), ...changedDates(wholeBars[symbol] ?? [])]);
    for (const date of [...dates].sort()) review.push({ symbol, date, reason: 'bar-changed' });
  }

  const stale = tickers.filter((t) => !inUsd(t) || failed.has(t) || lastDate(t) < expected);
  // The index trades on its own calendar, so one missing day before the latest it may store is normal.
  if (failed.has('SPX') || lastDate('SPX') < previousTradingDay(indexTarget, holidays)) stale.push('SPX');

  for (const t of Object.keys(funds)) funds[t] = trimDays(funds[t]);
  for (const t of Object.keys(crossCheck)) crossCheck[t] = trimDays(crossCheck[t]);
  index = trimDays(index);
  const record = index.reduce((high, r) => Math.max(high, r[2]), prices.spx.record);
  const asOf = tickers.reduce((a, t) => (lastDate(t) > a ? lastDate(t) : a), '') || null;

  return {
    prices: { asOf, currency: 'USD', funds, spx: { series: index, record }, crossCheck },
    bars: wholeBars,
    state: {
      providers: {
        eodhd: { failed: symbols.filter((s) => failed.has(s)), currency: records },
        alphavantage: { ran: cross != null, failed: crossFailed, missing: crossMissing },
      },
      callsUsed: used,
      stale, held, review,
    },
    failedAll: asked > 0 && answered === 0,
  };
}
