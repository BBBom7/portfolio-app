// Dip watch. Made-up funds and amounts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dips, THRESHOLDS, QUARTER_MULTIPLIER } from '../dips.js';

/**
 * A made-up fund row as Dip watch reads it: $20 a share, on target, no drop unless given.
 * @param {string} ticker
 * @param {Partial<import('../types.js').Position>} [over]
 * @returns {import('../types.js').Position}
 */
const pos = (ticker, over = {}) => ({
  ticker, label: 'Fund ' + ticker, sleeve: 'Theme', target: 10, weight: 10, gap: 0, gap_usd: 0, shares: 50, value: 1000,
  invested: 1000, avg_price: 20, gain: 0, gain_pct: 0, price: 20, change: null, week: null, month: 0, quarter: 0, mode: null,
  status: 'On target', ...over,
});

/**
 * The month state Dip watch reads: a $1,000 monthly amount, no bonus used, normal market.
 * @param {Partial<import('../types.js').Action>} [over]
 * @returns {import('../types.js').Action[]}
 */
const act = (over = {}) => [/** @type {import('../types.js').Action} */ ({ monthly_usd: 1000, bonus_used: false, market: 'normal', ...over })];

/** @param {Partial<import('../types.js').Position>} over */
const levelOf = (over) => { const rows = dips([pos('DEMA', over)], act(), []); return rows.length ? rows[0].level : 0; };

test('dip watch: one-month thresholds by sleeve, at the threshold and just under it', () => {
  assert.deepEqual(THRESHOLDS, { Core: [7, 12, 18], Growth: [10, 15, 22], Theme: [12, 20, 30] });
  for (const [sleeve, t] of Object.entries(THRESHOLDS)) {
    t.forEach((threshold, i) => {
      assert.equal(levelOf({ sleeve, month: -threshold }), i + 1, `${sleeve} at -${threshold}%`);
      assert.equal(levelOf({ sleeve, month: -(threshold - 0.01) }), i, `${sleeve} just under -${threshold}%`);
    });
  }
});

test('dip watch: a three-month drop counts at 1.5 times the one-month threshold', () => {
  assert.equal(QUARTER_MULTIPLIER, 1.5);
  for (const [sleeve, t] of Object.entries(THRESHOLDS)) {
    t.forEach((threshold, i) => {
      assert.equal(levelOf({ sleeve, quarter: -threshold * 1.5 }), i + 1, `${sleeve} at -${threshold * 1.5}% over three months`);
      assert.equal(levelOf({ sleeve, quarter: -(threshold * 1.5 - 0.01) }), i, `${sleeve} just under`);
    });
  }
});

test('dip watch: the higher of the two readings sets the level; rises and missing changes never do', () => {
  assert.equal(levelOf({ month: -13, quarter: -46 }), 3);       // good on one month, exceptional on three
  assert.equal(levelOf({ month: -21, quarter: -19 }), 2);
  assert.equal(levelOf({ month: 25, quarter: 60 }), 0);
  assert.equal(levelOf({ month: null, quarter: null }), 0);
  assert.equal(levelOf({ month: null, quarter: -18 }), 1);
});

test('dip watch: a sleeve it does not know is graded as a theme fund', () => {
  assert.equal(levelOf({ sleeve: 'Other', month: -11.9 }), 0);
  assert.equal(levelOf({ sleeve: 'Other', month: -12 }), 1);
});

test('dip watch: suggested extra is 25-50%, 50-75% and 75-100% of the monthly amount, with whole shares at the limit price', () => {
  const rows = dips([
    pos('DEMA', { month: -12 }), pos('DEMB', { month: -20 }), pos('DEMC', { month: -30, price: 33.336 }),
  ], act(), []);
  assert.deepEqual(rows.map((r) => [r.ticker, r.level, r.level_name, r.range_low, r.range_high]), [
    ['DEMC', 3, 'Exceptional price', 750, 1000],
    ['DEMB', 2, 'Very good price', 500, 750],
    ['DEMA', 1, 'Good price', 250, 500],
  ]);
  // DEMC: limit $33.34. $750 buys 22 shares ($733.48); $1,000 buys 29 ($966.86).
  assert.deepEqual([rows[0].limit, rows[0].shares_low, rows[0].shares], [33.34, 22, 29]);
  assert.deepEqual([rows[2].limit, rows[2].shares_low, rows[2].shares], [20, 12, 25]);
  assert.deepEqual([rows[2].t1, rows[2].t2, rows[2].t3, rows[2].monthly], [12, 20, 30, 1000]);
});

test('dip watch: amounts are rounded to the dollar', () => {
  const [row] = dips([pos('DEMA', { month: -12 })], act({ monthly_usd: 333 }), []);
  assert.deepEqual([row.range_low, row.range_high], [83, 167]);     // $83.25 and $166.50
});

test('dip watch: a deep market lifts the top of every range to 100%', () => {
  const rows = dips([pos('DEMA', { month: -12 }), pos('DEMB', { month: -20 })], act({ market: 'deep' }), []);
  assert.deepEqual(rows.map((r) => [r.level, r.range_low, r.range_high]), [[2, 500, 1000], [1, 250, 1000]]);
  const dip = dips([pos('DEMA', { month: -12 })], act({ market: 'dip' }), []);
  assert.equal(dip[0].range_high, 500);                             // a market dip changes nothing here
});

test('dip watch: after this month\'s bonus is used, only an exceptional dip still shows', () => {
  const rows = dips([pos('DEMA', { month: -12 }), pos('DEMB', { month: -20 }), pos('DEMC', { month: -30 })], act({ bonus_used: true }), []);
  assert.deepEqual(rows.map((r) => r.ticker), ['DEMC']);
});

test('dip watch: a fund above its target, or without a price, is never suggested', () => {
  assert.equal(levelOf({ month: -30, status: 'Above target' }), 0);
  assert.equal(levelOf({ month: -30, status: 'Needs more' }), 3);
  assert.equal(levelOf({ month: -30, status: 'Not bought yet' }), 3);
  assert.equal(levelOf({ month: -30, price: null }), 0);
  assert.equal(levelOf({ month: -30, price: 0 }), 0);
});

test('dip watch: a fund on this month\'s orders is left out', () => {
  const order = { ticker: 'DEMA', label: 'Fund DEMA', shares: 5, price: 20, limit: 20, cost: 100 };
  const rows = dips([pos('DEMA', { month: -20 }), pos('DEMB', { month: -12 })], act(), [order]);
  assert.deepEqual(rows.map((r) => r.ticker), ['DEMB']);
});

test('dip watch: strongest level first, then the larger one-month drop', () => {
  const rows = dips([
    pos('DEMA', { month: -13 }), pos('DEMB', { month: -5, quarter: -31 }), pos('DEMC', { month: -19 }), pos('DEMD', { month: null, quarter: -18 }),
  ], act(), []);
  assert.deepEqual(rows.map((r) => r.ticker), ['DEMB', 'DEMC', 'DEMA', 'DEMD']);
});

test('dip watch: nothing to suggest without a monthly amount or a month state', () => {
  assert.deepEqual(dips([pos('DEMA', { month: -12 })], [], []).map((r) => [r.range_low, r.range_high, r.shares]), [[0, 0, 0]]);
});
