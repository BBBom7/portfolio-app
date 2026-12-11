// The price providers on canned responses. No network, made-up funds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEodhd, splitAdjust } from '../providers/eodhd.js';
import { createAlphaVantage } from '../providers/alphavantage.js';
import { createMockProvider } from '../providers/mock.js';
import { ProviderError } from '../providers/http.js';

const KEY = 'k3y/sec+ret';

/** @param {string} date @param {number} close @param {number} [adj] */
const row = (date, close, adj = close) => ({ date, open: close - 1, high: close + 1, low: close - 2, close, adjusted_close: adj, volume: 1000 });

/** @param {unknown} body @param {number} [status] */
const getter = (body, status = 200) => {
  /** @type {string[]} */
  const urls = [];
  return { urls, get: async (/** @type {string} */ url) => { urls.push(url); return { status, body }; } };
};

test('split adjustment: a dividend step in the adjusted close changes nothing', () => {
  const out = splitAdjust([row('2027-03-01', 100, 98), row('2027-03-02', 100, 100)]);
  assert.deepEqual(out[0], { date: '2027-03-01', open: 99, high: 101, low: 98, close: 100, volume: 1000, adjusted: false });
});

test('split adjustment: a two-for-one split halves the open, high, low and close before it, and says so', () => {
  const out = splitAdjust([row('2027-03-01', 100, 49), row('2027-03-02', 102, 51.0001), row('2027-03-03', 51)]);
  assert.deepEqual(out.map((b) => [b.date, b.open, b.high, b.low, b.close, b.adjusted]), [
    ['2027-03-01', 49.5, 50.5, 49, 50, true],
    ['2027-03-02', 50.5, 51.5, 50, 51, true],
    ['2027-03-03', 50, 52, 49, 51, false],
  ]);
});

test('split adjustment: a consolidation raises the earlier prices', () => {
  const out = splitAdjust([row('2027-03-01', 5, 50), row('2027-03-02', 51)]);
  assert.deepEqual([out[0].close, out[0].adjusted], [50, true]);
});

test('EODHD: asks for the London symbol or the index, oldest first, and returns bars in date order', async () => {
  const g = getter([row('2027-03-02', 11), row('2027-03-01', 10)]);
  const p = createEodhd({ key: KEY, get: g.get });
  const bars = await p.fetchDaily('DEMA', '2027-03-01', '2027-03-02');
  assert.deepEqual(bars.map((b) => [b.date, b.close]), [['2027-03-01', 10], ['2027-03-02', 11]]);
  assert.match(g.urls[0], /\/api\/eod\/DEMA\.LSE\?.*from=2027-03-01&to=2027-03-02/);
  await p.fetchDaily('SPX', '2027-03-01', '2027-03-02');
  assert.match(g.urls[1], /\/api\/eod\/GSPC\.INDX\?/);
});

test('EODHD: a missing high or low is passed on as null, and a row without a close is dropped', async () => {
  const g = getter([{ date: '2027-03-01', open: 9, close: 10, adjusted_close: 10 }, { date: '2027-03-02', open: 9, close: null }, { warning: 'x' }]);
  const bars = await createEodhd({ key: KEY, get: g.get }).fetchDaily('DEMA', '2027-03-01', '2027-03-02');
  assert.deepEqual(bars, [{ date: '2027-03-01', open: 9, high: null, low: null, close: 10, volume: null, adjusted: false }]);
});

test('EODHD: the currency comes from the search, and an unknown fund is an error', async () => {
  const g = getter([{ Code: 'DEMA', Exchange: 'LSE', Currency: 'USD', previousClose: 1 }]);
  assert.equal(await createEodhd({ key: KEY, get: g.get }).currency('DEMA'), 'USD');
  await assert.rejects(createEodhd({ key: KEY, get: getter([]).get }).currency('DEMA'), ProviderError);
});

test('a key never reaches an error message, as typed or encoded', async () => {
  const failing = async (/** @type {string} */ url) => { throw new Error(`connect failed ${url} ${KEY}`); };
  for (const p of [createEodhd({ key: KEY, get: failing }), createAlphaVantage({ key: KEY, get: failing })]) {
    await assert.rejects(p.fetchDaily('DEMA', '2027-03-01', '2027-03-02'), (e) => {
      const all = String(e) + JSON.stringify(e) + String(/** @type {Error} */ (e).stack) + String(/** @type {Error} */ (e).cause ?? '');
      assert.ok(!all.includes(KEY), 'key shown');
      assert.ok(!all.includes(encodeURIComponent(KEY)), 'encoded key shown');
      assert.ok(all.includes('***'));
      return true;
    });
  }
});

test('EODHD: a refused call is a limit error', async () => {
  await assert.rejects(createEodhd({ key: KEY, get: getter(null, 402).get }).fetchDaily('DEMA', '2027-03-01', '2027-03-02'),
    (e) => e instanceof ProviderError && e.limit === true && /HTTP 402/.test(e.message));
  await assert.rejects(createEodhd({ key: KEY, get: getter(null, 500).get }).fetchDaily('DEMA', '2027-03-01', '2027-03-02'),
    (e) => e instanceof ProviderError && e.limit === false);
});

test('Alpha Vantage: reads the free daily history, kept to the dates asked for', async () => {
  const day = (/** @type {number} */ c) => ({ '1. open': String(c - 1), '2. high': String(c + 1), '3. low': String(c - 2), '4. close': c.toFixed(4), '5. volume': '700' });
  const g = getter({ 'Meta Data': {}, 'Time Series (Daily)': { '2027-03-03': day(12), '2027-03-02': day(11), '2027-02-01': day(9) } });
  const bars = await createAlphaVantage({ key: KEY, get: g.get }).fetchDaily('DEMA', '2027-03-01', '2027-03-02');
  assert.deepEqual(bars, [{ date: '2027-03-02', open: 10, high: 12, low: 9, close: 11, volume: 700, adjusted: false }]);
  assert.match(g.urls[0], /function=TIME_SERIES_DAILY&symbol=DEMA\.LON&outputsize=compact/);
});

test('Alpha Vantage: a limit notice is a limit error, an error message is not, and it has no S&P 500', async () => {
  await assert.rejects(createAlphaVantage({ key: KEY, get: getter({ Information: 'rate limit' }).get }).fetchDaily('DEMA', 'a', 'b'),
    (e) => e instanceof ProviderError && e.limit === true);
  await assert.rejects(createAlphaVantage({ key: KEY, get: getter({ 'Error Message': 'Invalid API call' }).get }).fetchDaily('DEMA', 'a', 'b'),
    (e) => e instanceof ProviderError && e.limit === false);
  const g = getter({});
  await assert.rejects(createAlphaVantage({ key: KEY, get: g.get }).fetchDaily('SPX', 'a', 'b'), /no free S&P 500/);
  assert.equal(g.urls.length, 0);
});

test('Alpha Vantage: waits between calls, not before the first', async () => {
  /** @type {number[]} */
  const waits = [];
  const p = createAlphaVantage({ key: KEY, get: getter({ 'Time Series (Daily)': {} }).get, wait: async (ms) => { waits.push(ms); } });
  await p.fetchDaily('DEMA', 'a', 'b');
  await p.fetchDaily('DEMB', 'a', 'b');
  assert.deepEqual(waits, [15000]);
});

test('mock: serves the bars it was given, counts calls and can fail', async () => {
  const bar = { date: '2027-03-02', open: 1, high: 2, low: 1, close: 2, volume: 3 };
  const m = createMockProvider({ bars: { DEMA: [bar] }, currencies: { DEMA: 'USD' }, fail: ['DEMB'] });
  assert.deepEqual(await m.fetchDaily('DEMA', '2027-03-01', '2027-03-02'), [bar]);
  assert.deepEqual(await m.fetchDaily('DEMA', '2027-03-03', '2027-03-04'), []);
  assert.equal(await m.currency('DEMA'), 'USD');
  await assert.rejects(m.fetchDaily('DEMB', 'a', 'b'), ProviderError);
  assert.deepEqual(m.calls, ['daily DEMA', 'daily DEMA', 'currency DEMA', 'daily DEMB']);
});
