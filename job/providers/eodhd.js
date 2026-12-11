/**
 * EODHD, the first price source. Daily bars from the end-of-day endpoint and each fund's currency from the
 * search endpoint; each request costs one call.
 *
 * Its open, high, low and close are as traded. Only `adjusted_close` is adjusted, for splits and dividends
 * together. These jobs want split adjustment alone, so the split steps are read out of the adjusted close and
 * applied to all four prices, and dividend steps are left out.
 *
 * @module job/providers/eodhd
 */
import { parseEodhdSearch, EODHD_INDEX } from '../probe-tickers.mjs';
import { httpGet, safeGet, num, round4, ProviderError } from './http.js';

/** @import { DailyBar, Getter, Provider } from './http.js' */

/** A day-to-day step in adjusted over traded close is a split from this size; dividends are far smaller. */
export const SPLIT_BELOW = 0.67;
export const SPLIT_ABOVE = 1.5;

/** @param {number} step the split's size as the nearest simple ratio, when it is within 0.5% of one */
function simpleRatio(step) {
  for (let m = 1; m <= 100; m++) {
    const n = Math.round(step * m);
    if (n > 0 && n <= 100 && Math.abs(n / m / step - 1) <= 0.005) return n / m;
  }
  return step;
}

/**
 * @param {Array<Record<string, unknown>>} rows end-of-day rows
 * @returns {DailyBar[]} oldest first, rows without a date or a close left out
 */
export function splitAdjust(rows) {
  const good = rows
    .filter((r) => r && typeof r.date === 'string' && (num(r.close) ?? 0) > 0)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  /** @type {DailyBar[]} */
  const out = [];
  let factor = 1;
  /** @type {number | null} */
  let newer = null;
  for (let i = good.length - 1; i >= 0; i--) {
    const r = good[i];
    const close = /** @type {number} */ (num(r.close));
    const adj = num(r.adjusted_close);
    const ratio = adj != null && adj > 0 ? adj / close : null;
    if (ratio != null) {
      if (newer != null && (ratio / newer < SPLIT_BELOW || ratio / newer > SPLIT_ABOVE)) factor *= simpleRatio(ratio / newer);
      newer = ratio;
    }
    /** @param {unknown} v */
    const scaled = (v) => { const n = num(v); return n == null || n <= 0 ? null : factor === 1 ? n : round4(n * factor); };
    const volume = num(r.volume);
    out.push({
      date: String(r.date), open: scaled(r.open), high: scaled(r.high), low: scaled(r.low),
      close: factor === 1 ? close : round4(close * factor), volume, adjusted: factor !== 1,
    });
  }
  return out.reverse();
}

/** @param {{ status: number }} res */
function refuse(res) {
  if (res.status !== 200) throw new ProviderError(`EODHD answered HTTP ${res.status}`, { limit: res.status === 402 || res.status === 429 });
}

/**
 * @param {{ key: string, get?: Getter }} options
 * @returns {Provider & { currency: (ticker: string) => Promise<string> }}
 */
export function createEodhd({ key, get = httpGet }) {
  const token = encodeURIComponent(key);
  return {
    name: 'eodhd',
    async fetchDaily(symbol, from, to) {
      const id = symbol === 'SPX' ? EODHD_INDEX : `${symbol}.LSE`;
      const res = await safeGet(get, `https://eodhd.com/api/eod/${id}?api_token=${token}&fmt=json&period=d&order=a&from=${from}&to=${to}`, key);
      refuse(res);
      if (!Array.isArray(res.body)) throw new ProviderError('EODHD sent no list of days');
      return splitAdjust(res.body);
    },
    async currency(ticker) {
      const res = await safeGet(get, `https://eodhd.com/api/search/${ticker}?api_token=${token}&fmt=json&exchange=LSE&limit=10`, key);
      refuse(res);
      const found = parseEodhdSearch(ticker, res.status, res.body);
      if (!found.found || !found.currency) throw new ProviderError(`EODHD search gave no currency for ${ticker}`);
      return found.currency;
    },
  };
}
