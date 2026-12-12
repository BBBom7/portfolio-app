// The live ask typed on an order ticket: what counts as a price, when the app asks first, and how the engine
// is given it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAsk, askCheck, withAsks } from '../js/ask.js';
import { compute } from '../js/model.js';
import { demoFiles } from '../js/demo.js';

test('a typed ask is a price above zero, with a dot or a comma for the cents', () => {
  assert.equal(parseAsk('135.40'), 135.4);
  assert.equal(parseAsk(' $135,40 '), 135.4);
  assert.equal(parseAsk('7'), 7);
  for (const bad of ['', ' ', 'abc', '0', '-5', '1.2.3', '12e3', '1,234.50', '10000000']) assert.equal(parseAsk(bad), null, JSON.stringify(bad));
});

test('the app asks first when the ask is more than 5% from the last close, either way', () => {
  assert.deepEqual(askCheck(104.99, 100), { far: false, pct: 4.99 });
  assert.deepEqual(askCheck(105, 100), { far: false, pct: 5 });         // exactly 5% is not more than 5%
  assert.deepEqual(askCheck(105.01, 100), { far: true, pct: 5.01 });
  assert.deepEqual(askCheck(94.99, 100), { far: true, pct: -5.01 });
  assert.deepEqual(askCheck(95, 100), { far: false, pct: -5 });
});

test('with no close to compare against, the app always asks first', () => {
  assert.deepEqual(askCheck(50, null), { far: true, pct: null });
  assert.deepEqual(askCheck(50, 0), { far: true, pct: null });
});

test('the engine is given the ask as that fund\'s price, and every other fund keeps its close', () => {
  const quotes = [{ ticker: 'AAA', close: 10, month: -1, quarter: -2 }, { ticker: 'BBB', close: 20, month: 0, quarter: 0 }];
  assert.deepEqual(withAsks(quotes, { AAA: 10.5 }), [{ ticker: 'AAA', close: 10.5, month: -1, quarter: -2 }, quotes[1]]);
  assert.equal(withAsks(quotes, {}), quotes);
  assert.equal(quotes[0].close, 10, 'the stored quotes were changed');
});

test('an ask re-sizes the order by the engine\'s own rules: the limit is the ask to the cent, and the shares fit the money', () => {
  const NOW = '2027-02-02T09:00:00Z';
  const files = demoFiles(NOW);
  const plain = compute(files, files.buys, NOW).result;
  const first = plain.buy_plan[0];
  assert.ok(first, 'the demo has an order to size');
  const ask = Math.round(first.price * 1.04 * 100) / 100;
  const sized = compute(files, files.buys, NOW, { [first.ticker]: ask }).result;
  const order = sized.buy_plan.find((o) => o.ticker === first.ticker);
  assert.ok(order, 'the fund is still on the list');
  assert.equal(order.limit, ask);
  assert.equal(order.cost, order.shares * ask);
  assert.ok(order.shares <= first.shares, 'a dearer share cannot buy more shares');
  const total = sized.order_total[0];
  assert.ok(total.spend + total.fees <= total.amount, 'the orders cost more than the money');
  // no ask: the same result as before, figure for figure
  assert.deepEqual(compute(files, files.buys, NOW, {}).result, plain);
});
