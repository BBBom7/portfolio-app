/**
 * What the providers share: the HTTP request, and errors that can never carry a key.
 *
 * @module job/providers/http
 */
import { scrub } from '../probe-tickers.mjs';

/** @typedef {(url: string) => Promise<{ status: number, body: unknown }>} Getter */

/**
 * One day's prices. A field the source does not give is null.
 * @typedef {object} DailyBar
 * @property {string} date            YYYY-MM-DD
 * @property {number | null} open
 * @property {number | null} high
 * @property {number | null} low
 * @property {number} close
 * @property {number | null} volume
 * @property {boolean} [adjusted]     true when the prices were scaled for a split
 */

/**
 * @typedef {object} Provider
 * @property {string} name
 * @property {(symbol: string, from: string, to: string) => Promise<DailyBar[]>} fetchDaily  oldest first
 * @property {(ticker: string) => Promise<string>} [currency]
 */

export class ProviderError extends Error {
  /**
   * @param {string} message already free of keys
   * @param {{ limit?: boolean }} [options] limit: the source refused because its call limit is used up
   */
  constructor(message, { limit = false } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.limit = limit;
  }
}

/** @type {Getter} */
export async function httpGet(url) {
  const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = null; }
  return { status: res.status, body };
}

/**
 * Makes a request whose failure message has the key removed. The original error is not kept, because it can
 * hold the address with the key in it.
 *
 * @param {Getter} get
 * @param {string} url
 * @param {string} key
 * @returns {Promise<{ status: number, body: unknown }>}
 */
export async function safeGet(get, url, key) {
  try {
    return await get(url);
  } catch (e) {
    throw new ProviderError(scrub(String(e instanceof Error ? e.message : e), [key, encodeURIComponent(key)]));
  }
}

/** @param {unknown} v */
export const num = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** @param {number} n to four decimals, as the sources quote prices */
export const round4 = (n) => Math.round(n * 10000) / 10000;
