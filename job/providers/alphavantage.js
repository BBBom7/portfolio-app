/**
 * Alpha Vantage, the second source, used only to cross-check closes. The free plan gives TIME_SERIES_DAILY
 * with `outputsize=compact`: the last 100 days of open, high, low, close and volume, as traded. It gives no
 * currency, no adjusted prices (those are a paid endpoint) and no S&P 500.
 *
 * @module job/providers/alphavantage
 */
import { ALPHAVANTAGE_INDEX_NOTE } from '../probe-tickers.mjs';
import { httpGet, safeGet, num, ProviderError } from './http.js';

/** @import { DailyBar, Getter, Provider } from './http.js' */

/** Between calls, to stay under the free plan's rate limit; the Phase 0 probe ran at this pace. */
const PACE_MS = 15000;

/**
 * @param {{ key: string, get?: Getter, wait?: (ms: number) => Promise<unknown> }} options
 * @returns {Provider}
 */
export function createAlphaVantage({ key, get = httpGet, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let calls = 0;
  return {
    name: 'alphavantage',
    async fetchDaily(symbol, from, to) {
      if (symbol === 'SPX') throw new ProviderError(ALPHAVANTAGE_INDEX_NOTE);
      if (calls++ > 0) await wait(PACE_MS);
      const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${symbol}.LON&outputsize=compact&apikey=${encodeURIComponent(key)}`;
      const res = await safeGet(get, url, key);
      if (res.status !== 200) throw new ProviderError(`Alpha Vantage answered HTTP ${res.status}`, { limit: res.status === 429 });
      const body = /** @type {any} */ (res.body) || {};
      // These notices can quote the request, so their text is not passed on.
      if (body.Note || body.Information) throw new ProviderError('Alpha Vantage refused: call limit or paid feature', { limit: true });
      if (body['Error Message']) throw new ProviderError(`Alpha Vantage did not recognize ${symbol}`);
      const series = body['Time Series (Daily)'];
      if (!series || typeof series !== 'object') throw new ProviderError('Alpha Vantage sent no daily series');
      /** @type {DailyBar[]} */
      const out = [];
      for (const date of Object.keys(series).sort()) {
        const close = num(series[date]?.['4. close']);
        if (date < from || date > to || close == null || close <= 0) continue;
        out.push({
          date, open: num(series[date]['1. open']), high: num(series[date]['2. high']), low: num(series[date]['3. low']),
          close, volume: num(series[date]['5. volume']), adjusted: false,
        });
      }
      return out;
    },
  };
}
