// Live prices from the owner's published Google Sheet (B, 16 Dec 2026): reading it, and what the page allows.
// Made-up tickers and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLive, liveUrlOk, liveTime, wallMoment, rowZone, LIVE_CONNECT } from '../js/live.js';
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

test('the sheet is read into one live price a ticker, with its exchange\'s clock time and the moment it traded', () => {
  const live = parseLive(CSV);
  // the sheet writes each time on its exchange's own clock: London for the funds, New York for the S&P 500 (17 Dec 2026)
  assert.deepEqual(live.prices.DEMA, { price: 173.34, time: '2026-12-16T12:20:06', at: Date.parse('2026-12-16T12:20:06Z') });
  assert.deepEqual(live.prices.DEMB, { price: 46.25, time: '2026-12-16T09:05:07', at: Date.parse('2026-12-16T09:05:07Z') });
  assert.deepEqual(live.prices.DEMF, { price: 10.66, time: '2026-12-16T12:02:59', at: Date.parse('2026-12-16T12:02:59Z') }, 'a ticker is read in capitals');
  assert.deepEqual(live.prices.SPX, { price: 6893.46, time: '2026-12-15T16:34:59', at: Date.parse('2026-12-15T21:34:59Z') });
});

test('a row with an impossible date is left out and said, and every other row is kept (17 Dec 2026, review M4)', () => {
  // a sheet set to day-first dates writes 17/12/2026: month 17 cannot be, so that row has no moment to show
  const live = parseLive(['Ticker,Price,Currency,Updated', 'DEMA,173.34,USD,17/12/2026 15:13:33', 'DEMB,46.25,USD,12/16/2026 9:05:07'].join('\n'));
  assert.equal(live.prices.DEMA, undefined);
  assert.deepEqual(live.skipped, ['DEMA']);
  assert.equal(live.prices.DEMB?.price, 46.25);
});

test('a row\'s clock is New York\'s for the S&P 500 and London\'s for every fund', () => {
  assert.equal(rowZone('SPX'), 'America/New_York');
  assert.equal(rowZone('DEMA'), 'Europe/London');
});

test('summer time: London and New York change their clocks on different days', () => {
  assert.equal(wallMoment('2027-03-15T10:00:00', 'America/New_York'), Date.parse('2027-03-15T14:00:00Z'), 'New York is on summer time from 14 Mar');
  assert.equal(wallMoment('2027-03-15T10:00:00', 'Europe/London'), Date.parse('2027-03-15T10:00:00Z'), 'London is not, until 28 Mar');
  assert.equal(wallMoment('2027-04-15T10:00:00', 'Europe/London'), Date.parse('2027-04-15T09:00:00Z'));
  assert.equal(wallMoment('2027-01-15T16:30:00', 'America/New_York'), Date.parse('2027-01-15T21:30:00Z'));
});

test('a row with no price, or a price in another currency, is left out and said, never shown as a price', () => {
  const live = parseLive(CSV);
  assert.equal(live.prices.DEMC, undefined);
  assert.equal(live.prices.DEMD, undefined, 'pence would read as dollars a hundred times too high');
  assert.deepEqual(live.skipped, ['DEMC', 'DEMD']);
  assert.deepEqual(parseLive('').prices, {});
  assert.deepEqual(parseLive('<!doctype html><html>sign in</html>').prices, {}, 'a sign-in page is not prices');
});

test('the time reads on the phone\'s clock: the time alone on the phone\'s today, with the day on another day', () => {
  // 17 Dec 2026: a London price traded at 15:13 shows as 19:13 on a phone in Muscat (H5)
  assert.equal(liveTime(Date.parse('2026-12-17T15:13:33Z'), Date.parse('2026-12-17T15:25:00Z'), 'Asia/Muscat'), '19:13');
  assert.equal(liveTime(Date.parse('2026-12-16T16:29:58Z'), Date.parse('2026-12-17T05:00:00Z'), 'Asia/Muscat'), '16 Dec 20:29');
  // after midnight on the phone, a price from the evening before is named by its day
  assert.equal(liveTime(Date.parse('2026-12-17T19:55:00Z'), Date.parse('2026-12-17T20:05:00Z'), 'Asia/Muscat'), '17 Dec 23:55');
  assert.equal(liveTime(Date.parse('2026-12-17T19:55:00Z'), new Date('2026-12-17T20:05:00Z'), 'Europe/London'), '19:55');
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
