// The buy-day reminder: one short notification on a trading day inside the buying window when the month's buy is
// still to do. Made-up amounts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReminder, DISCLAIMER } from '../alert-text.js';

const URL = 'https://example.test/app/';
const HOLIDAYS = ['2027-03-02'];   // a made-up London holiday inside the window

/**
 * @param {object} [o]
 * @param {string} [o.state]
 * @param {string} [o.today]
 * @param {number} [o.amount]
 * @param {number} [o.orders]
 * @returns {import('../types.js').Result}
 */
const result = ({ state = 'due', today = '2027-03-03', amount = 800, orders = 3 } = {}) => /** @type {any} */ ({
  action: [{ state, today_iso: today, ym: today.slice(0, 7), amount_usd: amount, plan_usd: 800 }],
  buy_plan: Array.from({ length: orders }, (_, i) => ({ ticker: 'DEM' + i })),
});

/** @param {Parameters<typeof result>[0]} [o] @param {Parameters<typeof buildReminder>[1]['state']} [state] */
const remind = (o, state = null) => buildReminder(result(o), { appUrl: URL, holidays: HOLIDAYS, state });

test('reminder: a due month on a trading day sends one short text with the planned total', () => {
  const r = remind();
  assert.equal(r.send, true);
  assert.deepEqual(r.short, {
    title: 'CapitalOS',
    body: 'Buy day: the buying window opens at 14:30 London time. Planned $800 in 3 orders. General information, not financial advice.',
  });
  assert.equal(r.full, [
    'Buy day: the buying window opens at 14:30 London time and closes at 16:15.',
    'Planned for this month: $800 in 3 orders. Open CapitalOS for the order tickets.',
    '',
    URL,
    'General information, not financial advice.',
  ].join('\n'));
  assert.equal(DISCLAIMER, 'General information, not financial advice.');
});

test('reminder: the state remembers the day, so the same morning never sends twice', () => {
  const first = remind();
  assert.deepEqual(first.state, { reminded: '2027-03-03' });
  const again = remind({}, first.state);
  assert.equal(again.send, false);
  assert.equal(again.short, null);
  assert.equal(again.state, null);
  // the next trading day is a new day
  assert.equal(remind({ today: '2027-03-04' }, first.state).send, true);
  // what else the state holds is kept
  const kept = remind({}, { month: '2027-03', levels: { DEMA: 1 }, market: null, engineVersion: 'x' });
  assert.deepEqual(kept.state, { month: '2027-03', levels: { DEMA: 1 }, market: null, engineVersion: 'x', reminded: '2027-03-03' });
});

test('reminder: a part-done month says what is still to place', () => {
  const r = remind({ state: 'partial', amount: 240, orders: 1 });
  assert.equal(r.send, true);
  assert.equal(r.short?.body, 'Buy day: $240 still to place this month. The buying window opens at 14:30 London time. General information, not financial advice.');
  assert.match(String(r.full), /^Buy day: the buying window opens at 14:30 London time and closes at 16:15\.\n\$240 still to place of this month's plan\. Open CapitalOS for the order tickets\./);
});

test('reminder: the first month is a buy day too, and one order reads "1 order"', () => {
  const r = remind({ state: 'first', amount: 1500, orders: 1 });
  assert.equal(r.send, true);
  assert.equal(r.short?.body, 'Buy day: the buying window opens at 14:30 London time. Planned $1,500 in 1 order. General information, not financial advice.');
});

test('reminder: a month with no order to place says the total alone', () => {
  const r = remind({ orders: 0 });
  assert.equal(r.short?.body, 'Buy day: the buying window opens at 14:30 London time. Planned $800. General information, not financial advice.');
});

test('reminder: nothing is sent when the month is done or late, on a weekend, on a London holiday, or with nothing to buy', () => {
  assert.equal(remind({ state: 'done' }).send, false);
  assert.equal(remind({ state: 'late', today: '2027-03-09' }).send, false);
  assert.equal(remind({ today: '2027-03-06' }).send, false, 'a Saturday');
  assert.equal(remind({ today: '2027-03-02' }).send, false, 'a London holiday');
  assert.equal(remind({ amount: 0 }).send, false);
  const none = remind({ state: 'done' });
  assert.deepEqual([none.short, none.full, none.state], [null, null, null]);
});

test('reminder: carries no fund name and no price, only the planned total', () => {
  const r = remind();
  assert.doesNotMatch(String(r.full) + String(r.short?.body), /DEM\d|limit|\$\d+\.\d\d/);
});

test('reminder: a test send can force the text on any day, whatever the month\'s state, and marks nothing as sent', () => {
  const forced = buildReminder(result({ state: 'done', today: '2027-03-06', amount: 800 }), { appUrl: URL, holidays: HOLIDAYS, state: { reminded: '2027-03-06' }, force: true });
  assert.equal(forced.send, true);
  assert.match(String(forced.short?.body), /^Buy day: the buying window opens at 14:30 London time\. Planned \$800 in 3 orders\./);
  assert.equal(forced.state, null, 'a forced text must not use up the day');
});
