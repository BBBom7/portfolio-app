// Live prices from the owner's published Google Sheet (B, 16 Dec 2026): reading it, and what the page allows.
// Made-up tickers and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLive, liveUrlOk, liveTime, LIVE_CONNECT } from '../js/live.js';
import { checkFile } from '../js/schemas.js';

const CSV = [
  'Ticker ,Price,Currency,Updated',
  'DEMA,173.34,USD,12/16/2026 12:20:06',
  'DEMB, 46.25 ,USD,12/16/2026 9:05:07',
  'DEMC,#N/A,#N/A,#N/A',
  'DEMD,8.8,GBX,12/16/2026 12:12:26',
  'demf,10.66,USD,12/16/2026 12:02:59',
  'SPX,6893.46,USD,12/15/2026 16:34:59',
  '',
].join('\r\n');

test('the sheet is read into one live price a ticker, with the London time it traded', () => {
  const live = parseLive(CSV);
  assert.deepEqual(live.prices.DEMA, { price: 173.34, time: '2026-12-16T12:20:06' });
  assert.deepEqual(live.prices.DEMB, { price: 46.25, time: '2026-12-16T09:05:07' });
  assert.deepEqual(live.prices.DEMF, { price: 10.66, time: '2026-12-16T12:02:59' }, 'a ticker is read in capitals');
  assert.deepEqual(live.prices.SPX, { price: 6893.46, time: '2026-12-15T16:34:59' });
});

test('a row with no price, or a price in another currency, is left out and said, never shown as a price', () => {
  const live = parseLive(CSV);
  assert.equal(live.prices.DEMC, undefined);
  assert.equal(live.prices.DEMD, undefined, 'pence would read as dollars a hundred times too high');
  assert.deepEqual(live.skipped, ['DEMC', 'DEMD']);
  assert.deepEqual(parseLive('').prices, {});
  assert.deepEqual(parseLive('<!doctype html><html>sign in</html>').prices, {}, 'a sign-in page is not prices');
});

test('the time reads as the clock on the day it traded: the time alone today, with the day before', () => {
  assert.equal(liveTime('2026-12-16T12:20:06', '2026-12-16'), '12:20');
  assert.equal(liveTime('2026-12-15T16:34:59', '2026-12-16'), '15 Dec 16:34');
});

test('only a published Google Sheet address is used, and it is stored in prefs.json', () => {
  const url = 'https://docs.google.com/spreadsheets/d/e/2PACX-madeUp_123/pub?gid=0&single=true&output=csv';
  assert.equal(liveUrlOk(url), true);
  for (const bad of ['http://docs.google.com/spreadsheets/d/e/x/pub?output=csv', 'https://evil.example/spreadsheets/d/e/x/pub?output=csv', 'https://docs.google.com/spreadsheets/d/abc/edit', '']) assert.equal(liveUrlOk(bad), false, bad);
  assert.doesNotThrow(() => checkFile('prefs', { monthly_usd: null, livePricesUrl: url }, 'prefs'));
  assert.throws(() => checkFile('prefs', { livePricesUrl: 'https://evil.example/x' }, 'prefs'), /does not match its schema/);
});

test('the page may reach Google\'s sheet addresses, and nothing else new', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1] ?? '';
  assert.match(csp, new RegExp(`connect-src 'self' https://api\\.github\\.com ${LIVE_CONNECT.map((h) => h.replace(/[.*]/g, '\\$&')).join(' ')};`));
  assert.deepEqual(LIVE_CONNECT, ['https://docs.google.com', 'https://*.googleusercontent.com']);
  assert.doesNotMatch(csp, /frame-src/);
});
