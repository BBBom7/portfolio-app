// Dip watch. Made-up funds and amounts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dips as dipWatch, extraCap, THRESHOLDS, QUARTER_MULTIPLIER, MIN_EXTRA_USD } from '../dips.js';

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

/**
 * Dip watch on a few funds inside a $1,000,000 portfolio, so the extra-buy cap is far away unless a test is
 * about the cap.
 * @param {import('../types.js').Position[]} rows
 * @param {import('../types.js').Action[]} action
 * @param {import('../types.js').Order[]} orders
 */
const dips = (rows, action, orders) => dipWatch([...rows, pos('REST', { value: 1e6, status: 'Above target' })], action, orders);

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

test('dip watch: a fund on this month\'s orders still shows, marked as on the orders', () => {
  const order = { ticker: 'DEMA', label: 'Fund DEMA', shares: 5, price: 20, limit: 20, cost: 100 };
  const rows = dips([pos('DEMA', { month: -20 }), pos('DEMB', { month: -12 })], act(), [order]);
  assert.deepEqual(rows.map((r) => [r.ticker, r.on_orders, r.range_low, r.range_high]), [['DEMA', true, 500, 750], ['DEMB', false, 250, 500]]);
  assert.deepEqual(dips([pos('DEMA', { month: -20 })], act(), []).map((r) => r.on_orders), [false]);
});

test('dip watch: strongest level first, then the larger one-month drop', () => {
  const rows = dips([
    pos('DEMA', { month: -13 }), pos('DEMB', { month: -5, quarter: -31 }), pos('DEMC', { month: -19 }), pos('DEMD', { month: null, quarter: -18 }),
  ], act(), []);
  assert.deepEqual(rows.map((r) => r.ticker), ['DEMB', 'DEMC', 'DEMA', 'DEMD']);
});

test('dip watch: nothing to suggest without a monthly amount or a month state', () => {
  assert.deepEqual(dips([pos('DEMA', { month: -12 })], [], []).map((r) => [r.range_low, r.range_high, r.shares, r.no_extra]), [[0, 0, 0, true]]);
});

// ---- Extra-buy cap (decided December 11, 2026)

/**
 * One dipping fund (very good price: $500 to $750 before the cap) in a portfolio of a given total value.
 * @param {number} target  the fund's target, in percent
 * @param {number} value   the fund's value
 * @param {number} total   the whole portfolio's value
 * @param {Partial<import('../types.js').Position>} [over]
 */
const capped = (target, value, total, over = {}) => dipWatch(
  [pos('DEMA', { month: -20, target, value, ...over }), pos('REST', { value: total - value, status: 'Above target' })], act(), [],
)[0];

test('extra-buy cap: the most a fund can take before it passes twice its target weight', () => {
  // (2 × t × V − F) ÷ (1 − 2 × t). A 25% target in a $1,000 portfolio, $100 held: ($500 − $100) ÷ 0.5 = $800.
  // Check: ($100 + $800) ÷ ($1,000 + $800) = 50%, twice the target.
  assert.equal(extraCap(25, 1000, 100), 800);
  assert.equal(extraCap(12.5, 4000, 0), 1000 / 0.75);
  assert.equal(extraCap(25, 1000, 600), -200);         // already past twice its target
  assert.equal(extraCap(50, 1000, 0), Infinity);       // twice the target is the whole portfolio: no cap
  assert.equal(extraCap(60, 1000, 0), Infinity);
});

test('extra-buy cap: a range under the cap is unchanged', () => {
  // 25% target, $100 of $10,000: cap $9,800.
  const r = capped(25, 100, 10000);
  assert.deepEqual([r.range_low, r.range_high, r.base_low, r.base_high, r.cap_usd, r.capped, r.no_extra], [500, 750, 500, 750, 9800, false, false]);
});

test('extra-buy cap: the top of the range comes down to the cap, in whole dollars', () => {
  // 25% target, $400.50 of $1,500: cap ($750 − $400.50) ÷ 0.5 = $699. The range $500 to $750 becomes $500 to $699.
  const r = capped(25, 400.5, 1500);
  assert.deepEqual([r.range_low, r.range_high, r.cap_usd, r.capped, r.no_extra], [500, 699, 699, true, false]);
  assert.deepEqual([r.shares_low, r.shares], [25, 34]);          // at the $20 limit: $500 and $699
  // The cap is rounded down: $699.80 is still $699.
  assert.deepEqual([capped(25, 400.1, 1500).cap_usd, capped(25, 400.1, 1500).range_high], [699, 699]);
});

test('extra-buy cap: when the cap is under the low end, both ends are the cap', () => {
  // 25% target, $600 of $1,600: cap ($800 − $600) ÷ 0.5 = $400. The range becomes $400 to $400.
  const r = capped(25, 600, 1600, { status: 'On target' });
  assert.deepEqual([r.range_low, r.range_high, r.shares_low, r.shares, r.capped], [400, 400, 20, 20, true]);
});

test('extra-buy cap: under $150, no extra is suggested', () => {
  assert.equal(MIN_EXTRA_USD, 150);
  // 25% target in a $1,000 portfolio: cap = $1,000 − 2 × value.
  const at = capped(25, 425, 1000);                 // cap exactly $150: still suggested
  assert.deepEqual([at.range_low, at.range_high, at.cap_usd, at.no_extra], [150, 150, 150, false]);
  const under = capped(25, 425.5, 1000);            // cap $149
  assert.deepEqual([under.range_low, under.range_high, under.shares_low, under.shares, under.cap_usd, under.capped, under.no_extra], [0, 0, 0, 0, 149, true, true]);
  assert.deepEqual([under.base_low, under.base_high, under.level], [500, 750, 2]);   // the row stays, with its level and the range before the cap
});

test('extra-buy cap: a fund already past twice its target gets no extra', () => {
  // 2% target at 4.5% of the portfolio: still "On target" by the 3-point rule, but past twice its target.
  const r = capped(2, 180, 4000, { status: 'On target' });
  assert.deepEqual([r.cap_usd, r.range_high, r.no_extra], [-21, 0, true]);
});

test('extra-buy cap: no cap when twice the target is the whole portfolio or more', () => {
  const r = capped(50, 0, 1000);
  assert.deepEqual([r.range_low, r.range_high, r.cap_usd, r.capped, r.no_extra], [500, 750, null, false, false]);
});

test('extra-buy cap: nothing is suggested while the portfolio is empty, or when the range itself is under $150', () => {
  const empty = dipWatch([pos('DEMA', { month: -20, value: 0, status: 'Not bought yet' })], act(), [])[0];
  assert.deepEqual([empty.cap_usd, empty.range_high, empty.no_extra], [0, 0, true]);
  // A $250 monthly amount: a good price is $63 to $125 before any cap, under the $150 floor.
  const small = dips([pos('DEMA', { month: -12 })], act({ monthly_usd: 250 }), [])[0];
  assert.deepEqual([small.base_low, small.base_high, small.range_high, small.capped, small.no_extra], [63, 125, 0, false, true]);
});

// ---- Which drop set the level (decided December 11, 2026)

test('set_by: the one-month drop when it reaches the level, otherwise the three-month drop', () => {
  // A theme fund: 12 / 20 / 30 over one month, 18 / 30 / 45 over three.
  /** @param {number | null} month @param {number | null} quarter */
  const row = (month, quarter) => { const r = dips([pos('DEMA', { month, quarter })], act(), [])[0]; return [r.level, r.set_by, r.set_drop]; };
  assert.deepEqual(row(-13, -5), [1, '1m', 13]);
  assert.deepEqual(row(-5, -19), [1, '3m', 19]);
  assert.deepEqual(row(-13, -19), [1, '1m', 13]);          // both reach the same level: the one-month drop
  assert.deepEqual(row(-13, -31), [2, '3m', 31]);          // the three-month drop reaches a higher level
  assert.deepEqual(row(-21, -19), [2, '1m', 21]);
  assert.deepEqual(row(-12, -18), [1, '1m', 12]);          // both exactly on their thresholds
  assert.deepEqual(row(-11.99, -18), [1, '3m', 18]);
  assert.deepEqual(row(null, -45), [3, '3m', 45]);
  assert.deepEqual(row(-30, null), [3, '1m', 30]);
});

test('extra-buy cap: a fund whose target or value cannot be read gets no extra, never an uncapped one', () => {
  assert.ok(Number.isNaN(extraCap(NaN, 1000, 0)));
  const noTarget = capped(NaN, 100, 10000);
  assert.deepEqual([noTarget.range_low, noTarget.range_high, noTarget.shares_low, noTarget.shares, noTarget.cap_usd, noTarget.no_extra], [0, 0, 0, 0, null, true]);
  const noValue = capped(25, NaN, 10000);
  assert.deepEqual([noValue.range_low, noValue.range_high, noValue.shares, noValue.cap_usd, noValue.no_extra], [0, 0, 0, null, true]);
});
