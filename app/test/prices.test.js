// Prices on screen (B, 16 Dec 2026): each fund's price now, its change, a chart's range, its high and low, and where the
// purchases sit on it. Made-up funds and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceNow, priceText, rangeRows, rangeStats, rangeChange, seriesGaps, purchaseMarks, RANGES } from '../js/prices.js';

/** Daily rows as the stored prices hold them: date, open, close, source. */
const ROWS = /** @type {Array<[string, number, number, string]>} */ ([
  ['2026-09-15', 99, 100, 'x'], ['2026-11-16', 104, 105, 'x'], ['2026-12-01', 109, 110, 'x'],
  ['2026-12-14', 111, 112, 'x'], ['2026-12-15', 112, 108, 'x'],
]);

test('the price now is the live one when there is one, against the last close', () => {
  const now = priceNow({ rows: ROWS, live: { price: 109.08, time: '2026-12-16T12:34:06', at: Date.parse('2026-12-16T12:34:06Z') } });
  assert.equal(now?.source, 'live');
  assert.equal(now?.price, 109.08);
  assert.equal(now?.base, 108);
  assert.ok(Math.abs(Number(now?.change) - 1) < 1e-9);
  assert.equal(now?.at, Date.parse('2026-12-16T12:34:06Z'));
  // the time on the phone's clock (H5): 12:34 in London is 16:34 in Muscat
  assert.equal(priceText(now, Date.parse('2026-12-16T13:00:00Z'), 'Asia/Muscat'), 'Live $109.08 · +1.0% today · 16:34');
});

test('a live price from the last close\'s own day is not live: before the open the line is the close\'s (17 Dec 2026)', () => {
  // the sheet before London opens still holds 15 Dec's last trade; the value says "Close on 15 Dec", so the line does too
  const now = priceNow({ rows: ROWS, live: { price: 108.01, time: '2026-12-15T16:29:58', at: Date.parse('2026-12-15T16:29:58Z') } });
  assert.deepEqual([now?.source, now?.price, now?.date], ['close', 108, '2026-12-15']);
  assert.equal(priceText(now, Date.parse('2026-12-16T05:00:00Z'), 'Asia/Muscat'), '$108.00 · −3.6% on 15 Dec');
});

test('given the latest stored close over the plan, a live row must be later than it: a fund a day behind keeps its close line', () => {
  // the value counts a live price only after the latest stored close of all the funds (17 Dec 2026, review M1)
  const live = { price: 108.5, time: '2026-12-16T16:29:58', at: Date.parse('2026-12-16T16:29:58Z') };
  assert.equal(priceNow({ rows: ROWS, live, after: '2026-12-16' })?.source, 'close');
  assert.equal(priceNow({ rows: ROWS, live, after: '2026-12-15' })?.source, 'live');
  assert.equal(priceNow({ rows: ROWS, live })?.source, 'live', 'with no date given, the fund\'s own last close');
});

test('without a live price it is the last close, against the close before', () => {
  const now = priceNow({ rows: ROWS, live: null });
  assert.deepEqual([now?.source, now?.price, now?.base, now?.date], ['close', 108, 112, '2026-12-15']);
  assert.equal(priceText(now, Date.parse('2026-12-16T13:00:00Z'), 'Asia/Muscat'), '$108.00 · −3.6% on 15 Dec');
  assert.equal(priceText(priceNow({ rows: ROWS.slice(-1), live: null }), Date.parse('2026-12-16T13:00:00Z')), '$108.00 on 15 Dec', 'one close: no change to say');
  assert.equal(priceNow({ rows: [], live: null }), null);
});

test('a chart\'s range counts back from the last close: one month, three months, one year', () => {
  assert.deepEqual(RANGES, [['1M', 31, 30], ['3M', 92, 90], ['1Y', 366, 365]]);
  assert.deepEqual(rangeRows(ROWS, 31).map((r) => r[0]), ['2026-11-16', '2026-12-01', '2026-12-14', '2026-12-15']);
  assert.deepEqual(rangeRows(ROWS, 92).map((r) => r[0]), ROWS.map((r) => r[0]));
  assert.deepEqual(rangeRows([], 31), []);
});

test('a range says its high and its low', () => {
  const s = rangeStats(rangeRows(ROWS, 31));
  assert.deepEqual(s, { high: 112, low: 105, from: '2026-11-16', to: '2026-12-15' });
  assert.equal(rangeStats([]), null);
});

test('a range\'s change is rule 9, the same one- and three-month change the sheet and Dips show (17 Dec 2026)', async () => {
  const { quotesFromPrices } = await import('../../job/quotes.js');
  const rows = /** @type {typeof ROWS} */ ([['2026-09-15', 99, 100, 'x'], ['2026-09-16', 99.5, 100.2, 'x'], ...ROWS.slice(1)]);
  // Worked by hand. The latest close is 108 on Tuesday 15 Dec. Thirty days back is Sunday 15 Nov: the nearest trading
  // day is Monday 16 Nov, which opened at 104, so +3.85%. Ninety days back is Wednesday 16 Sep, which opened at 99.5:
  // +8.54%. The chart's first close in each range would have said 108 ÷ 105 and 108 ÷ 100 instead.
  const month = rangeChange(rows, 30, []), quarter = rangeChange(rows, 90, []);
  assert.ok(Math.abs(Number(month) - (108 / 104 - 1) * 100) < 1e-9, String(month));
  assert.ok(Math.abs(Number(quarter) - (108 / 99.5 - 1) * 100) < 1e-9, String(quarter));
  // The same numbers the price job gives the engine, and so the sheet's one- and three-month change.
  const [q] = quotesFromPrices([{ ticker: 'DEMA' }], { asOf: '2026-12-15', currency: 'USD', funds: { DEMA: rows }, spx: { series: [], record: 1 }, crossCheck: {} }, []);
  assert.deepEqual([q.month, q.quarter], [month, quarter]);
  // A day with no stored open gives no change, here and on the sheet alike.
  assert.equal(rangeChange(ROWS, 90, []), null, '16 Sep is a trading day with no row');
  assert.equal(rangeChange(rows, 365, []), null, 'a year back has no row');
});

test('the S&P 500\'s own holidays are the weekdays its series has no row for', () => {
  assert.deepEqual(seriesGaps([['2026-12-23', 1, 1], ['2026-12-28', 1, 1]]), ['2026-12-24', '2026-12-25']);
  assert.deepEqual(seriesGaps([]), []);
});

test('a purchase sits on the first day of the range on or after its date, and one outside the range is left out', () => {
  const rows = rangeRows(ROWS, 31);
  const buys = [
    { ticker: 'DEMA', date: '2026-12-01', price: 109.5, shares: 2 },
    { ticker: 'DEMA', date: '2026-12-13', price: 111, shares: 1 },   // a Sunday: it sits on the Monday
    { ticker: 'DEMA', date: '2026-09-15', price: 100, shares: 1 },   // before the range
    { ticker: 'DEMB', date: '2026-12-14', price: 50, shares: 1 },    // another fund
    { ticker: 'DEMA', date: 'soon', price: 1, shares: 1 },
  ];
  assert.deepEqual(purchaseMarks(rows, buys, 'DEMA'), [{ index: 1, price: 109.5 }, { index: 2, price: 111 }]);
});
