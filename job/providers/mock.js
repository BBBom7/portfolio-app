/**
 * A provider that serves the bars it is given, for tests. It records every call.
 *
 * @module job/providers/mock
 */
import { ProviderError } from './http.js';

/** @import { DailyBar, Provider } from './http.js' */

/**
 * @param {object} [data]
 * @param {Record<string, DailyBar[]>} [data.bars]
 * @param {Record<string, string>} [data.currencies]
 * @param {string[]} [data.fail]   symbols whose requests fail
 * @param {number} [data.limit]    calls answered before the source refuses the rest
 * @returns {Provider & { calls: string[], currency: (ticker: string) => Promise<string> }}
 */
export function createMockProvider({ bars = {}, currencies = {}, fail = [], limit = Infinity } = {}) {
  /** @type {string[]} */
  const calls = [];
  /** @param {string} call @param {string} symbol */
  const take = (call, symbol) => {
    calls.push(`${call} ${symbol}`);
    if (calls.length > limit) throw new ProviderError('mock: call limit used up', { limit: true });
    if (fail.includes(symbol)) throw new ProviderError(`mock: ${symbol} failed`);
  };
  return {
    name: 'mock',
    calls,
    async fetchDaily(symbol, from, to) {
      take('daily', symbol);
      return (bars[symbol] ?? []).filter((b) => b.date >= from && b.date <= to).map((b) => ({ ...b }));
    },
    async currency(ticker) {
      take('currency', ticker);
      return currencies[ticker] ?? 'USD';
    },
  };
}
