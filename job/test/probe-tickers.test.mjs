// Tests for the Phase 0 ticker probe, on made-up tickers and canned responses. No network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tickersFrom, scrub, parseEodhdSearch, parseEodhdEod, parseAlphaVantageQuote, probe, EODHD_INDEX } from '../probe-tickers.mjs';

test('reads tickers from strings or objects and rejects bad entries', () => {
  assert.deepEqual(tickersFrom(['DEMA', { ticker: 'DEMB', name: 'x' }]), ['DEMA', 'DEMB']);
  assert.throws(() => tickersFrom({}), /array/);
  assert.throws(() => tickersFrom([{ name: 'no ticker' }]), /entry 0/);
  assert.throws(() => tickersFrom(['bad/path']), /entry 0/);
});

test('scrub removes every copy of each secret', () => {
  assert.equal(scrub('a KEY b KEY', ['KEY', undefined]), 'a *** b ***');
});

test('EODHD search: picks the LSE row with the exact code', () => {
  const body = [
    { Code: 'DEMA', Exchange: 'XETRA', Currency: 'EUR', previousClose: 1, previousCloseDate: '2026-01-01' },
    { Code: 'DEMA', Exchange: 'LSE', Currency: 'USD', previousClose: 12.34, previousCloseDate: '2026-01-02' },
  ];
  assert.deepEqual(parseEodhdSearch('DEMA', 200, body), {
    symbol: 'DEMA.LSE', found: true, currency: 'USD', latest_date: '2026-01-02', latest_close: 12.34,
  });
  assert.equal(parseEodhdSearch('DEMA', 200, []).found, false);
  assert.equal(parseEodhdSearch('DEMA', 402, null).note, 'HTTP 402');
});

test('EODHD end-of-day: takes the newest row', () => {
  const r = parseEodhdEod(EODHD_INDEX, 200, [{ date: '2026-01-01', close: 1 }, { date: '2026-01-03', close: 3 }]);
  assert.equal(r.latest_date, '2026-01-03');
  assert.equal(r.latest_close, 3);
  assert.equal(parseEodhdEod(EODHD_INDEX, 200, []).found, false);
});

test('Alpha Vantage quote: reads the quote, and reports limit and error notes', () => {
  const ok = { 'Global Quote': { '01. symbol': 'DEMA.LON', '05. price': '9.8700', '07. latest trading day': '2026-01-02' } };
  assert.deepEqual(parseAlphaVantageQuote('DEMA', 200, ok), {
    symbol: 'DEMA.LON', found: true, currency: null, latest_date: '2026-01-02', latest_close: 9.87, note: 'GLOBAL_QUOTE gives no currency',
  });
  assert.match(parseAlphaVantageQuote('DEMA', 200, { Information: 'rate limit' }).note ?? '', /^Information/);
  assert.equal(parseAlphaVantageQuote('DEMA', 200, { 'Global Quote': {} }).note, 'empty quote');
});

test('probe: counts calls, skips a source without a key, and never leaks a key', async () => {
  /** @type {string[]} */
  const urls = [];
  const get = async (/** @type {string} */ url) => {
    urls.push(url);
    if (url.includes('/search/')) throw new Error('network down at ' + url);
    return { status: 200, body: [{ date: '2026-01-02', close: 100 }] };
  };
  const report = await probe({ tickers: ['DEMA', 'DEMB'], env: { EODHD_API_KEY: 'k3y-sec' }, get, today: '2026-01-05', wait: async () => {} });
  const [eod, av] = report.providers;
  assert.equal(eod.calls, 3);
  assert.equal(urls.length, 3);
  assert.equal(av.ran, false);
  assert.equal(av.skipped, 'ALPHAVANTAGE_API_KEY not set');
  assert.equal(eod.symbols[2].latest_close, 100);
  assert.ok(!JSON.stringify(report).includes('k3y-sec'));
  assert.match(urls[2], /from=2025-12-22/);
});
