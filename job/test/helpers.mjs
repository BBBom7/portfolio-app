// Made-up funds and prices for the job tests. Nothing here comes from a real market.
import { readFileSync } from 'node:fs';
import { addDays } from '../calendar.js';
import { createMockProvider } from '../providers/mock.js';
import { fetchPrices } from '../fetch-prices.js';
import { isTradingDay } from '../../engine/index.js';

/** @type {string[]} */
export const holidays = JSON.parse(readFileSync(new URL('../holidays-london.json', import.meta.url), 'utf8')).holidays;

export const PLAN = [
  { ticker: 'DEMA', sleeve: 'Core', target: 50 },
  { ticker: 'DEMB', sleeve: 'Growth', target: 30 },
  { ticker: 'DEMC', sleeve: 'Theme', target: 20 },
];

/**
 * A bar for every trading day from `from` to `to`, rising by 0.05 a day.
 * @param {string} from
 * @param {string} to
 * @param {number} [base]
 * @returns {import('../providers/http.js').DailyBar[]}
 */
export function series(from, to, base = 100) {
  const out = [];
  for (let d = from, i = 0; d <= to; d = addDays(d, 1)) {
    if (!isTradingDay(d, holidays)) continue;
    const close = Math.round((base + 0.05 * i++) * 100) / 100;
    out.push({ date: d, open: close - 0.2, high: close + 0.5, low: close - 0.5, close, volume: 1000 });
  }
  return out;
}

/**
 * Bars for the three funds and the index up to `to`.
 * @param {string} to
 * @returns {Record<string, import('../providers/http.js').DailyBar[]>}
 */
export const market = (to) => ({
  DEMA: series('2026-01-02', to, 100), DEMB: series('2026-01-02', to, 40),
  DEMC: series('2026-01-02', to, 9), SPX: series('2026-01-02', to, 5000),
});

export const emptyPrices = () => ({ asOf: null, currency: /** @type {const} */ ('USD'), funds: {}, spx: { series: [], record: 5500 }, crossCheck: {} });

/**
 * Replaces one day's close, keeping the other days.
 * @param {import('../providers/http.js').DailyBar[]} bars
 * @param {string} date
 * @param {number} close
 */
export const withClose = (bars, date, close) => bars.map((b) => (b.date === date ? { ...b, close } : b));

/**
 * One run of the fetch on top of an earlier one.
 * @param {object} o
 * @param {string} o.now
 * @param {Record<string, import('../providers/http.js').DailyBar[]>} o.bars       what the first source holds
 * @param {Record<string, import('../providers/http.js').DailyBar[]>} [o.crossBars] what the second source holds
 * @param {Awaited<ReturnType<typeof fetchPrices>> | null} [o.last]
 * @param {Record<string, string>} [o.currencies]
 * @param {string[]} [o.fail]
 * @param {typeof PLAN} [o.plan]
 * @param {number} [o.crossLimit]
 */
export async function run({ now, bars, crossBars = bars, last = null, currencies, fail, plan = PLAN, crossLimit }) {
  const primary = createMockProvider({ bars, currencies, fail });
  const cross = createMockProvider({ bars: crossBars, limit: crossLimit });
  /** @type {string[]} */
  const log = [];
  const result = await fetchPrices({
    plan, holidays, now, primary, cross, log: (line) => log.push(line),
    prices: last ? structuredClone(last.prices) : emptyPrices(),
    bars: last ? structuredClone(last.bars) : {},
    status: last ? structuredClone(last.state) : null,
  });
  return { ...result, calls: primary.calls, crossCalls: cross.calls, log };
}
