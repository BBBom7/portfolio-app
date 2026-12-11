// Your orders and their totals. Made-up funds and amounts, each example worked by hand in the comments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positions } from '../positions.js';
import { temp } from '../market.js';
import { action } from '../month.js';
import { buyPlan, orderTotal } from '../orders.js';
import { assertClose, fund, quote, buy, marketAt } from './helpers.js';

const NOW = '2027-03-03T10:00:00Z';
const normal = temp(marketAt(5));

/**
 * Runs positions, month state and orders for one made-up portfolio.
 * @param {object} o
 * @param {[string, number, number][]} o.funds  ticker, target, price
 * @param {import('../types.js').Settings | null} [o.settings]
 * @param {import('../types.js').Buy[]} [o.buys]
 * @param {import('../types.js').Params | null} [o.params]
 */
function orders({ funds, settings = { first_buy_usd: 1000, monthly_usd: 1000, min_order_usd: 250, fee_per_order_usd: 0, buffer_pct: 0 }, buys = [], params }) {
  const plan = funds.map(([t, target]) => fund(t, 'Core', target));
  const quotes = funds.map(([t, , price]) => quote(t, price));
  const pos = positions(plan, [], buys, quotes);
  const act = action(settings, null, buys, [], normal, NOW);
  const list = buyPlan(pos, buys, settings, act, params);
  return { list, total: orderTotal(list, settings, act, params)[0], act: act[0] };
}

test('orders: fewest orders that each meet the minimum, after the cushion and the fees', () => {
  // $1,000 to invest, 0.25% cushion, $3 a trade, $250 minimum. Nothing owned; targets 50/30/20.
  // Usable: $997.50. Gaps: $500, $300, $200.
  // Three orders: ($997.50 − $9) × 200/1000 = $197.70 for the smallest, under the minimum.
  // Two orders: $991.50 split 500:300 = $619.6875 and $371.8125. Both pass.
  // Shares, rounded down: 6 × $100 and 7 × $50. Cash left $41.50 buys no further share.
  const { list, total } = orders({
    funds: [['DEMA', 50, 100], ['DEMB', 30, 50], ['DEMC', 20, 20]],
    settings: { first_buy_usd: 1000, monthly_usd: 500, min_order_usd: 250, fee_per_order_usd: 3, buffer_pct: 0.25 },
  });
  assert.deepEqual(list, [
    { ticker: 'DEMA', label: 'Fund DEMA', shares: 6, price: 100, limit: 100, cost: 600 },
    { ticker: 'DEMB', label: 'Fund DEMB', shares: 7, price: 50, limit: 50, cost: 350 },
  ]);
  assert.deepEqual(total, { amount: 1000, spend: 950, fees: 6, left: 44, orders: 2 });
});

test('orders: spare cash buys extra whole shares', () => {
  // As above, but the second fund costs $30: 12 shares ($360) leave $31.50, enough for a 13th.
  const { list } = orders({
    funds: [['DEMA', 50, 100], ['DEMB', 30, 30], ['DEMC', 20, 20]],
    settings: { first_buy_usd: 1000, monthly_usd: 500, min_order_usd: 250, fee_per_order_usd: 3, buffer_pct: 0.25 },
  });
  assert.deepEqual(list.map((o) => [o.ticker, o.shares, o.cost]), [['DEMA', 6, 600], ['DEMB', 13, 390]]);
});

test('orders: shares round down, and the limit price is the latest price to the cent', () => {
  // $1,000 ÷ $33.336 = 29.99..., so 29 shares. Limit $33.34. Cost is shares × limit.
  const { list } = orders({ funds: [['DEMA', 100, 33.336]] });
  assert.equal(list.length, 1);
  assert.deepEqual([list[0].shares, list[0].price, list[0].limit], [29, 33.336, 33.34]);
  assertClose(list[0].cost, 29 * 33.34);
  assert.equal(orders({ funds: [['DEMA', 100, 20.004]] }).list[0].limit, 20);
});

test('orders: the cushion and the fee come off before shares are sized', () => {
  const base = { first_buy_usd: 1000, monthly_usd: 500, min_order_usd: 250 };
  assert.equal(orders({ funds: [['DEMA', 100, 100]], settings: { ...base, fee_per_order_usd: 0, buffer_pct: 0 } }).list[0].shares, 10);
  assert.equal(orders({ funds: [['DEMA', 100, 100]], settings: { ...base, fee_per_order_usd: 0, buffer_pct: 10 } }).list[0].shares, 9);   // $900 usable
  assert.equal(orders({ funds: [['DEMA', 100, 100]], settings: { ...base, fee_per_order_usd: 50, buffer_pct: 0 } }).list[0].shares, 9);   // $950 after the fee
});

test('orders: the minimum order decides how many orders there are', () => {
  const funds = /** @type {[string, number, number][]} */ ([['DEMA', 50, 10], ['DEMB', 50, 10]]);
  // $500 over two equal gaps is $250 each: exactly the minimum, so two orders.
  assert.deepEqual(orders({ funds, params: { amt: 500 } }).list.map((o) => [o.ticker, o.shares]), [['DEMA', 25], ['DEMB', 25]]);
  // $400 allows only one order of at least $250; it goes to the first of the equal gaps.
  assert.deepEqual(orders({ funds, params: { amt: 400 } }).list.map((o) => [o.ticker, o.shares]), [['DEMA', 40]]);
  // With a $251 minimum, $250 each is too small, so one order takes the $500.
  const settings = { first_buy_usd: 1000, monthly_usd: 1000, min_order_usd: 251, fee_per_order_usd: 0, buffer_pct: 0 };
  assert.deepEqual(orders({ funds, settings, params: { amt: 500 } }).list.map((o) => [o.ticker, o.shares]), [['DEMA', 50]]);
  // The minimum is $250 when the setting is missing.
  assert.equal(orders({ funds, settings: { first_buy_usd: 1000 }, params: { amt: 498 } }).list.length, 1);
  assert.equal(orders({ funds, settings: { first_buy_usd: 1000 }, params: { amt: 500 } }).list.length, 2);
});

test('orders: an order must also cover at least one share', () => {
  // $600 split in two is $300 each, but one share of the second fund costs $320.
  const { list } = orders({ funds: [['DEMA', 50, 10], ['DEMB', 50, 320]], params: { amt: 600 } });
  assert.deepEqual(list.map((o) => [o.ticker, o.shares]), [['DEMA', 60]]);
});

test('orders: a small typed amount still makes one order', () => {
  const { list, total } = orders({ funds: [['DEMA', 50, 10], ['DEMB', 50, 10]], params: { amt: 100 } });
  assert.deepEqual(list.map((o) => [o.ticker, o.shares]), [['DEMA', 10]]);
  assert.deepEqual(total, { amount: 100, spend: 100, fees: 0, left: 0, orders: 1 });
});

test('orders: money goes to the funds furthest below target, largest gap first', () => {
  // Owned: 10 × $10 of DEMA only ($100). New money $1,000. Targets 50/50 of $1,100 are $550 each.
  // Gaps: DEMA $450, DEMB $550. Two orders split 550:450.
  const { list } = orders({
    funds: [['DEMA', 50, 10], ['DEMB', 50, 10]],
    buys: [buy('2027-02-02', 'DEMA', 10, 10)],
  });
  assert.deepEqual(list.map((o) => [o.ticker, o.shares]), [['DEMB', 55], ['DEMA', 45]]);
});

test('orders: funds already recorded this month are left out, so the list stays put as orders fill', () => {
  // Start of March: 10 shares of each at $10. On March 2, 20 more DEMA were bought ($200 of the $1,000 plan).
  // The plan is still worked out on the start-of-month holdings: $500 each. DEMA is done, DEMB remains.
  const { list, total, act } = orders({
    funds: [['DEMA', 50, 10], ['DEMB', 50, 10]],
    settings: { first_buy_usd: 5000, monthly_usd: 1000, min_order_usd: 200, fee_per_order_usd: 0, buffer_pct: 0 },
    buys: [buy('2027-02-02', 'DEMA', 10, 10), buy('2027-02-02', 'DEMB', 10, 10), buy('2027-03-02', 'DEMA', 20, 10)],
  });
  assert.equal(act.state, 'partial');
  assert.deepEqual(list.map((o) => [o.ticker, o.shares, o.cost]), [['DEMB', 50, 500]]);
  assert.deepEqual(total, { amount: 800, spend: 500, fees: 0, left: 300, orders: 1 });
});

test('orders: a dip-bonus purchase this month does not take its fund off the list', () => {
  const { list } = orders({
    funds: [['DEMA', 50, 10], ['DEMB', 50, 10]],
    settings: { first_buy_usd: 5000, monthly_usd: 1000, min_order_usd: 200, fee_per_order_usd: 0, buffer_pct: 0 },
    buys: [buy('2027-02-02', 'DEMA', 10, 10), buy('2027-02-02', 'DEMB', 10, 10), buy('2027-03-02', 'DEMA', 20, 10, 0, 'bonus')],
  });
  assert.deepEqual(list.map((o) => o.ticker), ['DEMB', 'DEMA']);
});

test('orders: a typed amount is sized on today\'s holdings and leaves no fund out', () => {
  // Same purchases as above, but $1,000 typed: holdings now $300 and $100; targets of $1,400 are $700 each.
  // Gaps: DEMB $600, DEMA $400.
  const { list, total } = orders({
    funds: [['DEMA', 50, 10], ['DEMB', 50, 10]],
    settings: { first_buy_usd: 5000, monthly_usd: 1000, min_order_usd: 200, fee_per_order_usd: 0, buffer_pct: 0 },
    buys: [buy('2027-02-02', 'DEMA', 10, 10), buy('2027-02-02', 'DEMB', 10, 10), buy('2027-03-02', 'DEMA', 20, 10)],
    params: { amt: '1000' },
  });
  assert.deepEqual(list.map((o) => [o.ticker, o.shares]), [['DEMB', 60], ['DEMA', 40]]);
  assert.equal(total.amount, 1000);
});

test('orders: a typed amount of zero or less is ignored', () => {
  const funds = /** @type {[string, number, number][]} */ ([['DEMA', 100, 100]]);
  assert.equal(orders({ funds, params: { amt: 0 } }).list[0].shares, 10);
  assert.equal(orders({ funds, params: { amt: -5 } }).total.amount, 1000);
  assert.equal(orders({ funds, params: null }).total.amount, 1000);
});

test('orders: no list without a price, without money, or without settings', () => {
  assert.deepEqual(orders({ funds: [['DEMA', 100, /** @type {any} */ (null)]] }).list, []);
  assert.deepEqual(orders({ funds: [['DEMA', 100, 100]], settings: null }).list, []);
  assert.deepEqual(orders({ funds: [['DEMA', 100, 100]], settings: null }).total, { amount: 0, spend: 0, fees: 0, left: 0, orders: 0 });
});

test('orders: totals never show less than zero left, and work without a month state', () => {
  // $100 typed, one $100 share, $3 fee: the cushion-free order spends it all; the fee would take it below zero.
  const settings = { first_buy_usd: 1000, monthly_usd: 1000, min_order_usd: 250, fee_per_order_usd: 3, buffer_pct: 0 };
  const list = [{ ticker: 'DEMA', label: 'Fund DEMA', shares: 1, price: 100, limit: 100, cost: 100 }];
  assert.deepEqual(orderTotal(list, settings, [], { amt: 100 })[0], { amount: 100, spend: 100, fees: 3, left: 0, orders: 1 });
  assert.deepEqual(orderTotal([], null, [], null)[0], { amount: 0, spend: 0, fees: 0, left: 0, orders: 0 });
  assert.deepEqual(buyPlan([], [], null, [], null), []);
});
