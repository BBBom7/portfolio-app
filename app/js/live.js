/**
 * Live prices (B, 16 Dec 2026) from the owner's own published Google Sheet, which uses Google's price function for
 * each London line, in US dollars, delayed by up to about 20 minutes. The sheet's address is kept in prefs.json, never
 * in this code. The app reads the sheet; nothing is sent to it. Every figure the engine works out still comes from the
 * stored closes: a live price is shown beside them, and goes into an order only when the owner taps to use it.
 *
 * @module app/live
 */

/** The addresses the page may read the sheet from: Google answers from the first and sends the file from the second. */
export const LIVE_CONNECT = ['https://docs.google.com', 'https://*.googleusercontent.com'];
const URL_OK = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/e\/[A-Za-z0-9_-]+\/pub\?[A-Za-z0-9=&_-]*output=csv[A-Za-z0-9=&_-]*$/;
const TICKER = /^[A-Z0-9]{1,10}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** @param {string} url @returns {boolean} whether this is a published Google Sheet's CSV address */
export const liveUrlOk = (url) => URL_OK.test(url);

/**
 * @typedef {{ price: number, time: string }} LivePrice  `time` is the sheet's trade time, London wall clock, YYYY-MM-DDTHH:MM:SS
 */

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
    prices[ticker] = { price, time: `${at[3]}-${p2(at[1])}-${p2(at[2])}T${p2(at[4])}:${at[5]}:${at[6]}` };
  }
  return { prices, skipped };
}

/**
 * When a live price traded, said short: the time alone on today's date, the day and time otherwise.
 * @param {string} time   YYYY-MM-DDTHH:MM:SS
 * @param {string} today  YYYY-MM-DD, in London
 */
export function liveTime(time, today) {
  const clock = time.slice(11, 16);
  return time.slice(0, 10) === today ? clock : `${time.slice(8, 10)} ${MONTHS[Number(time.slice(5, 7)) - 1]} ${clock}`;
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
