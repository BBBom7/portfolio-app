#!/usr/bin/env node
// Phase 0 ticker probe. Requests each London ticker once from each price source whose key is set, plus each
// source's S&P 500 symbol, and prints one JSON report to stdout: per symbol, found, currency, latest date and
// latest close.
//
// Usage:  node job/probe-tickers.mjs <tickers.json>
//   tickers.json: an array of strings, or an array of objects with a `ticker` field.
// Environment: EODHD_API_KEY, ALPHAVANTAGE_API_KEY (either may be missing; that source is then skipped).
//
// Calls per run, with N tickers: EODHD N + 1 (search per ticker, end-of-day for the index);
// Alpha Vantage N (it has no free S&P 500 symbol). Keys are never printed: every error message is scrubbed.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * @typedef {object} SymbolResult
 * @property {string} symbol     the provider's symbol, e.g. ABCD.LSE
 * @property {boolean} found
 * @property {string | null} currency
 * @property {string | null} latest_date   YYYY-MM-DD
 * @property {number | null} latest_close
 * @property {string} [note]
 */

/**
 * @typedef {object} ProviderReport
 * @property {string} provider
 * @property {boolean} ran
 * @property {number} calls
 * @property {string} [skipped]
 * @property {string} [index_note]
 * @property {SymbolResult[]} symbols
 */

/** @typedef {(url: string) => Promise<{ status: number, body: unknown }>} Getter */

export const EODHD_INDEX = 'GSPC.INDX';
export const ALPHAVANTAGE_INDEX_NOTE =
  'Alpha Vantage has no free S&P 500 symbol: its index data (INDEX_DATA, symbol SPX) is a premium endpoint.';

/**
 * Reads the ticker list from parsed JSON.
 * @param {unknown} json
 * @returns {string[]}
 */
export function tickersFrom(json) {
  if (!Array.isArray(json)) throw new Error('ticker file must hold an array');
  return json.map((item, i) => {
    const t = typeof item === 'string' ? item : item && typeof item === 'object' ? /** @type {any} */ (item).ticker : null;
    if (typeof t !== 'string' || !/^[A-Z0-9]{1,10}$/.test(t)) throw new Error(`entry ${i} has no valid ticker`);
    return t;
  });
}

/**
 * Removes any occurrence of the given secrets from a message.
 * @param {string} message
 * @param {(string | undefined)[]} secrets
 */
export function scrub(message, secrets) {
  let out = message;
  for (const s of secrets) if (s) out = out.split(s).join('***');
  return out;
}

/** @param {unknown} v */
const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * Reads an EODHD search response for one London ticker.
 * @param {string} ticker
 * @param {number} status
 * @param {unknown} body
 * @returns {SymbolResult}
 */
export function parseEodhdSearch(ticker, status, body) {
  const symbol = `${ticker}.LSE`;
  if (status !== 200) return { symbol, found: false, currency: null, latest_date: null, latest_close: null, note: `HTTP ${status}` };
  const rows = Array.isArray(body) ? body : [];
  const row = rows.find((r) => r && r.Code === ticker && r.Exchange === 'LSE');
  if (!row) return { symbol, found: false, currency: null, latest_date: null, latest_close: null, note: `no LSE match among ${rows.length} result(s)` };
  return {
    symbol,
    found: true,
    currency: typeof row.Currency === 'string' ? row.Currency : null,
    latest_date: typeof row.previousCloseDate === 'string' ? row.previousCloseDate : null,
    latest_close: num(row.previousClose),
  };
}

/**
 * Reads an EODHD end-of-day response (newest first).
 * @param {string} symbol
 * @param {number} status
 * @param {unknown} body
 * @returns {SymbolResult}
 */
export function parseEodhdEod(symbol, status, body) {
  if (status !== 200) return { symbol, found: false, currency: null, latest_date: null, latest_close: null, note: `HTTP ${status}` };
  const rows = Array.isArray(body) ? body : [];
  const latest = rows.reduce((a, r) => (r && typeof r.date === 'string' && (!a || r.date > a.date) ? r : a), null);
  if (!latest) return { symbol, found: false, currency: null, latest_date: null, latest_close: null, note: 'no rows' };
  return { symbol, found: true, currency: null, latest_date: latest.date, latest_close: num(latest.close), note: 'end-of-day endpoint gives no currency; index points' };
}

/**
 * Reads an Alpha Vantage GLOBAL_QUOTE response.
 * @param {string} ticker
 * @param {number} status
 * @param {unknown} body
 * @returns {SymbolResult}
 */
export function parseAlphaVantageQuote(ticker, status, body) {
  const symbol = `${ticker}.LON`;
  const none = { symbol, found: false, currency: null, latest_date: null, latest_close: null };
  if (status !== 200) return { ...none, note: `HTTP ${status}` };
  const b = /** @type {any} */ (body) || {};
  for (const key of ['Error Message', 'Note', 'Information']) {
    if (typeof b[key] === 'string') return { ...none, note: `${key}: ${b[key].slice(0, 160)}` };
  }
  const q = b['Global Quote'];
  if (!q || typeof q !== 'object' || !q['01. symbol']) return { ...none, note: 'empty quote' };
  return {
    symbol,
    found: true,
    currency: null,
    latest_date: typeof q['07. latest trading day'] === 'string' ? q['07. latest trading day'] : null,
    latest_close: num(q['05. price']),
    note: 'GLOBAL_QUOTE gives no currency',
  };
}

/**
 * Runs the probe.
 * @param {{ tickers: string[], env: Record<string, string | undefined>, get: Getter, today: string, wait?: (ms: number) => Promise<void> }} o
 * @returns {Promise<{ generated_at: string, tickers: number, providers: ProviderReport[] }>}
 */
export async function probe({ tickers, env, get, today, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const eodKey = env.EODHD_API_KEY;
  const avKey = env.ALPHAVANTAGE_API_KEY;
  const secrets = [eodKey, avKey, eodKey && encodeURIComponent(eodKey), avKey && encodeURIComponent(avKey)];

  /** @param {string} url */
  const safeGet = async (url) => {
    try {
      return await get(url);
    } catch (e) {
      return { status: 0, body: { 'Error Message': scrub(String(e instanceof Error ? e.message : e), secrets) } };
    }
  };

  /** @type {ProviderReport} */
  const eod = { provider: 'eodhd', ran: false, calls: 0, symbols: [] };
  if (!eodKey) eod.skipped = 'EODHD_API_KEY not set';
  else {
    eod.ran = true;
    const k = encodeURIComponent(eodKey);
    for (const t of tickers) {
      const r = await safeGet(`https://eodhd.com/api/search/${t}?api_token=${k}&fmt=json&exchange=LSE&limit=10`);
      eod.calls++;
      eod.symbols.push(parseEodhdSearch(t, r.status, r.body));
    }
    const from = new Date(Date.parse(today + 'T00:00:00Z') - 14 * 86400000).toISOString().slice(0, 10);
    const r = await safeGet(`https://eodhd.com/api/eod/${EODHD_INDEX}?api_token=${k}&fmt=json&order=d&from=${from}`);
    eod.calls++;
    eod.symbols.push(parseEodhdEod(EODHD_INDEX, r.status, r.body));
  }

  /** @type {ProviderReport} */
  const av = { provider: 'alphavantage', ran: false, calls: 0, symbols: [], index_note: ALPHAVANTAGE_INDEX_NOTE };
  if (!avKey) av.skipped = 'ALPHAVANTAGE_API_KEY not set';
  else {
    av.ran = true;
    const k = encodeURIComponent(avKey);
    for (const [i, t] of tickers.entries()) {
      if (i > 0) await wait(15000); // stay well under the free tier's per-minute limit
      const r = await safeGet(`https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${t}.LON&apikey=${k}`);
      av.calls++;
      av.symbols.push(parseAlphaVantageQuote(t, r.status, r.body));
    }
  }

  return { generated_at: new Date().toISOString(), tickers: tickers.length, providers: [eod, av] };
}

/** @type {Getter} */
async function httpGet(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = null; }
  return { status: res.status, body };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const path = process.argv[2];
  if (!path) { console.error('usage: node job/probe-tickers.mjs <tickers.json>'); process.exit(2); }
  const tickers = tickersFrom(JSON.parse(readFileSync(path, 'utf8')));
  const report = await probe({ tickers, env: process.env, get: httpGet, today: new Date().toISOString().slice(0, 10) });
  console.log(JSON.stringify(report, null, 2));
}
