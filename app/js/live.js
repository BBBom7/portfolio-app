/**
 * Live prices (B, 16 Dec 2026) from the owner's own published Google Sheet, which uses Google's price function for
 * each London line, in US dollars, delayed by up to about 20 minutes. The sheet's address is kept in prefs.json, never
 * in this code. The app reads the sheet; nothing is sent to it. Orders, dips and alerts still come from the stored
 * closes: a live price goes into an order only when the owner taps to use it. Since 17 Dec 2026 the value, the gain
 * overall and the day's move on Today and Portfolio read the live prices (engine/live-value.js), and every live time is
 * shown on the phone's own clock.
 *
 * @module app/live
 */
import { localParts } from '../../job/calendar.js';

/** The addresses the page may read the sheet from: Google answers from the first and sends the file from the second. */
export const LIVE_CONNECT = ['https://docs.google.com', 'https://*.googleusercontent.com'];
const URL_OK = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/e\/[A-Za-z0-9_-]+\/pub\?[A-Za-z0-9=&_-]*output=csv[A-Za-z0-9=&_-]*$/;
const TICKER = /^[A-Z0-9]{1,10}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** @param {string} url @returns {boolean} whether this is a published Google Sheet's CSV address */
export const liveUrlOk = (url) => URL_OK.test(url);

/**
 * @typedef {{ price: number, time: string, at: number }} LivePrice  `time` is the sheet's trade time on its exchange's
 *   own clock, YYYY-MM-DDTHH:MM:SS; `at` is the moment it names, in milliseconds
 */

/**
 * The clock a sheet row's time is written on: the sheet writes each trade time on its exchange's own clock, New York's
 * for the S&P 500 and London's for every plan fund (read on 17 Dec 2026 at 15:25 UTC: a fund at "15:13:33", the S&P 500 at
 * "10:13:24").
 * @param {string} ticker
 */
export const rowZone = (ticker) => (ticker === 'SPX' ? 'America/New_York' : 'Europe/London');

/**
 * The moment a wall-clock time names in a time zone, summer time included.
 * @param {string} wall  YYYY-MM-DDTHH:MM:SS on that zone's clock
 * @param {string} zone
 * @returns {number} milliseconds since 1970, UTC; NaN when the wall clock names no real moment
 */
export function wallMoment(wall, zone) {
  const guess = Date.parse(`${wall}Z`);
  if (!Number.isFinite(guess)) return NaN;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(guess));
  /** @param {string} type */
  const p = (type) => parts.find((x) => x.type === type)?.value ?? '';
  return guess - (Date.parse(`${p('year')}-${p('month')}-${p('day')}T${p('hour')}:${p('minute')}:${p('second')}Z`) - guess);
}

/**
 * Reads the sheet: ticker, price, currency, trade time. A row without a price in US dollars is left out and named.
 * @param {string} csv
 * @returns {{ prices: Record<string, LivePrice>, skipped: string[] }}
 */
export function parseLive(csv) {
  /** @type {Record<string, LivePrice>} */
  const prices = {};
  /** @type {string[]} */
  const skipped = [];
  for (const line of csv.split(/\r?\n/)) {
    const [rawTicker, rawPrice, rawCurrency, rawTime] = line.split(',').map((x) => (x ?? '').trim());
    const ticker = (rawTicker ?? '').toUpperCase();
    if (!TICKER.test(ticker) || ticker === 'TICKER') continue;
    const price = Number(rawPrice);
    const at = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2})$/.exec(rawTime ?? '');
    if (!(price > 0) || rawCurrency !== 'USD' || !at) { skipped.push(ticker); continue; }
    const p2 = (/** @type {string} */ n) => n.padStart(2, '0');
    const time = `${at[3]}-${p2(at[1])}-${p2(at[2])}T${p2(at[4])}:${at[5]}:${at[6]}`, moment = wallMoment(time, rowZone(ticker));
    // a date that cannot be (a day-first sheet's 17/12/2026) leaves its row out, never every row (17 Dec 2026)
    if (!Number.isFinite(moment)) { skipped.push(ticker); continue; }
    prices[ticker] = { price, time, at: moment };
  }
  return { prices, skipped };
}

/**
 * When a live price traded, on the phone's own clock (17 Dec 2026): the time alone on the phone's today, the day and the
 * time on any other day.
 * @param {number} at              the moment it traded
 * @param {Date | number} now
 * @param {string} [zone]          the phone's own time zone unless one is given (the tests give one)
 */
export function liveTime(at, now, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const traded = localParts(at, zone), today = localParts(now, zone).date;
  return traded.date === today ? traded.time : `${traded.date.slice(8, 10)} ${MONTHS[Number(traded.date.slice(5, 7)) - 1]} ${traded.time}`;
}

/**
 * Fetches and reads the sheet.
 * @param {string} url
 * @param {{ fetch?: typeof fetch, signal?: AbortSignal }} [o]
 */
export async function fetchLive(url, { fetch: send = fetch, signal } = {}) {
  if (!liveUrlOk(url)) throw new Error('The live prices address is not a published Google Sheet.');
  const res = await send(url, { cache: 'no-store', signal: signal ?? AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Google answered ${res.status} for the live prices.`);
  return parseLive(await res.text());
}
