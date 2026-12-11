// The engine's quotes, built from stored prices: one builder for the morning run and the app. Made-up prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quotesFromPrices, marketFromPrices } from '../quotes.js';
import { morningDips } from '../morning.js';
import { periodChange, run } from '../../engine/index.js';
import { holidays, series } from './helpers.mjs';

/** @param {ReturnType<typeof series>} bars */
const rows = (bars) => bars.map((b) => /** @type {[string, number, number, string]} */ ([b.date, b.open, b.close, 'eodhd']));

/** A fund that fell 20% over its last 30 days, beside one that only rose. */
function prices() {
  const falling = series('2026-01-02', '2026-06-30', 50).map((b, i, all) => {
    const fromEnd = all.length - 1 - i;
    const close = fromEnd < 22 ? Math.round(b.close * (0.8 + 0.2 * fromEnd / 22) * 100) / 100 : b.close;
    return { ...b, close, open: close };
  });
  return {
    asOf: '2026-06-30', currency: /** @type {const} */ ('USD'),
    funds: { DEMA: rows(series('2026-01-02', '2026-06-30', 100)), DEMC: rows(falling) },
    spx: { series: rows(series('2026-01-02', '2026-06-30', 5000)), record: 5600 },
    crossCheck: {},
  };
}

const plan = [
  { ticker: 'DEMA', sleeve: 'Core', target: 50 },
  { ticker: 'DEMB', sleeve: 'Growth', target: 30 },
  { ticker: 'DEMC', sleeve: 'Theme', target: 20 },
];

test('each plan fund gets its latest close and its one-month and three-month change, nearest reading', () => {
  const p = prices();
  const quotes = quotesFromPrices(plan, p, holidays);
  assert.deepEqual(quotes.map((q) => q.ticker), ['DEMA', 'DEMB', 'DEMC']);
  const bars = p.funds.DEMC.map(([date, open, close]) => ({ date, open, close }));
  assert.equal(quotes[2].close, p.funds.DEMC.at(-1)?.[2]);
  assert.equal(quotes[2].month, periodChange(bars, { days: 30, holidays }).nearest?.change);
  assert.equal(quotes[2].quarter, periodChange(bars, { days: 90, holidays }).nearest?.change);
  assert.ok(/** @type {number} */ (quotes[2].month) < -12, 'the made-up fall is a dip');
});

test('a fund with no stored prices has no close and no change', () => {
  assert.deepEqual(quotesFromPrices(plan, prices(), holidays)[1], { ticker: 'DEMB', close: null, month: null, quarter: null });
});

test('the market row is the S&P 500 close against its stored record', () => {
  const p = prices();
  assert.deepEqual(marketFromPrices(p), [{ ticker: 'SPX', close: p.spx.series.at(-1)?.[2], high_all: 5600 }]);
  assert.deepEqual(marketFromPrices({ ...p, spx: { series: [], record: 5600 } }), [{ ticker: 'SPX', close: null, high_all: 5600 }]);
});

test('the morning run finds the same dips as an engine run on these quotes', () => {
  const p = prices();
  const data = { plan, settings: { first_buy_usd: 5000, monthly_usd: 1000 }, holdings: [], buys: [], prefs: null };
  const now = '2026-07-01T03:00:00Z';
  const state = { stale: [], held: [], review: [], providers: { eodhd: { failed: [], currency: {} }, alphavantage: { ran: true, failed: [], missing: [] } }, callsUsed: { date: '2026-07-01', eodhd: 0, alphavantage: 0 } };
  const morning = morningDips(data, p, /** @type {any} */ (state), holidays, now);
  const { dips } = run({ ...data, quotes: quotesFromPrices(plan, p, holidays), market: marketFromPrices(p) }, { now });
  assert.deepEqual(morning.eligible, dips.map((d) => ({ ticker: d.ticker, level: d.level })));
  assert.deepEqual(morning.eligible.map((d) => d.ticker), ['DEMC']);
});

test('the builder reads no file, so a browser can load it', () => {
  assert.doesNotMatch(readFileSync(new URL('../quotes.js', import.meta.url), 'utf8'), /node:|readFileSync|process\./);
});
