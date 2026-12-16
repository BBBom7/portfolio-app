// Prices on screen (B, 16 Dec 2026): each fund's price now, its change, a chart's range, its high and low, and where the
// purchases sit on it. Made-up funds and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priceNow, priceText, rangeRows, rangeStats, purchaseMarks, RANGES } from '../js/prices.js';

/** Daily rows as the stored prices hold them: date, open, close, source. */
const ROWS = /** @type {Array<[string, number, number, string]>} */ ([
  ['2026-09-15', 99, 100, 'x'], ['2026-11-16', 104, 105, 'x'], ['2026-12-01', 109, 110, 'x'],
  ['2026-12-14', 111, 112, 'x'], ['2026-12-15', 112, 108, 'x'],
]);

test('the price now is the live one when there is one, against the last close', () => {
  const now = priceNow({ rows: ROWS, live: { price: 109.08, time: '2026-12-16T12:34:06' } });
  assert.equal(now?.source, 'live');
  assert.equal(now?.price, 109.08);
  assert.equal(now?.base, 108);
  assert.ok(Math.abs(Number(now?.change) - 1) < 1e-9);
  assert.equal(priceText(now, '2026-12-16'), 'Live $109.08 · +1.0% today · 12:34');
});

test('without a live price it is the last close, against the close before', () => {
  const now = priceNow({ rows: ROWS, live: null });
  assert.deepEqual([now?.source, now?.price, now?.base, now?.date], ['close', 108, 112, '2026-12-15']);
  assert.equal(priceText(now, '2026-12-16'), '$108.00 · −3.6% on 15 Dec');
  assert.equal(priceText(priceNow({ rows: ROWS.slice(-1), live: null }), '2026-12-16'), '$108.00 on 15 Dec', 'one close: no change to say');
  assert.equal(priceNow({ rows: [], live: null }), null);
});

test('a chart\'s range counts back from the last close: one month, three months, one year', () => {
  assert.deepEqual(RANGES, [['1M', 31], ['3M', 92], ['1Y', 366]]);
  assert.deepEqual(rangeRows(ROWS, 31).map((r) => r[0]), ['2026-11-16', '2026-12-01', '2026-12-14', '2026-12-15']);
  assert.deepEqual(rangeRows(ROWS, 92).map((r) => r[0]), ROWS.map((r) => r[0]));
  assert.deepEqual(rangeRows([], 31), []);
});

test('a range says its high, its low and how much it moved, close to close', () => {
  const s = rangeStats(rangeRows(ROWS, 31));
  assert.deepEqual([s?.high, s?.low, s?.from, s?.to], [112, 105, '2026-11-16', '2026-12-15']);
  assert.ok(Math.abs(Number(s?.change) - (108 / 105 - 1) * 100) < 1e-9);
  assert.equal(rangeStats([]), null);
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
