// Market mood and the month's state. Made-up amounts and dates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { temp } from '../market.js';
import { action } from '../month.js';
import { buy, marketAt } from './helpers.js';

const settings = { first_buy_usd: 5000, monthly_usd: 1000, min_order_usd: 200, fee_per_order_usd: 2, buffer_pct: 0.5 };
const none = [{ ticker: 'DEMA', shares: 0 }];
const normal = temp(marketAt(5));
const DAY3 = '2027-03-03T10:00:00Z';     // Wednesday, March 3, 2027 in Muscat
const earlier = buy('2027-02-10', 'DEMA', 5, 100, 2);

/**
 * @param {import('../types.js').Buy[]} buys
 * @param {string | number | Date} [now]
 * @param {Partial<{ settings: import('../types.js').Settings | null, prefs: import('../types.js').Prefs | null, holdings: import('../types.js').Holding[], temp: import('../types.js').Temp[] }>} [more]
 */
const act = (buys, now = DAY3, more = {}) => action(
  'settings' in more ? more.settings : settings, more.prefs, buys, more.holdings || none, more.temp || normal, now,
)[0];

test('market mood: normal above -10%, dip from -10%, deep from -20%', () => {
  assert.equal(temp(marketAt(9.9))[0].state, 'normal');
  assert.equal(temp(marketAt(10.1))[0].state, 'dip');
  assert.equal(temp(marketAt(19.9))[0].state, 'dip');
  assert.equal(temp(marketAt(20.1))[0].state, 'deep');
  const [t] = temp([{ ticker: 'SPX', close: 4400, high_all: 5000 }, { ticker: 'VIX', close: 21.5 }]);
  assert.ok(Math.abs(/** @type {number} */ (t.spx_off_high) + 12) < 1e-9);
  assert.equal(t.vix, 21.5);
});

test('market mood: unknown when the close, the record or the index row is missing', () => {
  assert.deepEqual(temp([]), [{ spx_off_high: null, vix: null, state: null }]);
  assert.equal(temp([{ ticker: 'SPX', close: null, high_all: 5000 }])[0].state, null);
  assert.equal(temp([{ ticker: 'SPX', close: 4000, high_all: null }])[0].state, null);
  assert.equal(temp([{ ticker: 'SPX', close: 4000, high_all: 0 }])[0].state, null);
});

test('market mood: the arithmetic is the old tracker\'s, so a close exactly one tenth below the record reads a hair above -10', () => {
  const [t] = temp([{ ticker: 'SPX', close: 4500, high_all: 5000 }]);
  assert.equal(t.spx_off_high, -9.999999999999998);
  assert.equal(t.state, 'normal');
});

test('month state: first when nothing was owned before this month', () => {
  const a = act([]);
  assert.deepEqual([a.state, a.plan_usd, a.spent_usd, a.amount_usd, a.monthly_usd], ['first', 5000, 0, 5000, 1000]);
});

test('month state: starting holdings or an earlier purchase make it a later month', () => {
  assert.deepEqual([act([], DAY3, { holdings: [{ ticker: 'DEMA', shares: 4 }] }).state, act([earlier]).state], ['due', 'due']);
  assert.equal(act([earlier]).plan_usd, 1000);
});

test('month state: due through the 7th, late from the 8th, by the date in Muscat', () => {
  assert.equal(act([earlier], '2027-03-07T19:59:59Z').state, 'due');     // 23:59:59 on the 7th in Muscat
  assert.equal(act([earlier], '2027-03-07T20:00:00Z').state, 'late');    // 00:00 on the 8th in Muscat
  assert.equal(act([earlier], '2027-03-07T20:00:00Z').today_iso, '2027-03-08');
});

test('month state: the month turns over at midnight in Muscat, four hours before UTC', () => {
  const before = act([earlier], '2027-03-31T19:59:59Z'), after = act([earlier], '2027-03-31T20:00:00Z');
  assert.deepEqual([before.ym, before.today_iso, before.state], ['2027-03', '2027-03-31', 'late']);
  assert.deepEqual([after.ym, after.today_iso, after.state], ['2027-04', '2027-04-01', 'due']);
});

test('month state: part done while at least the minimum order is left, done below it', () => {
  // Plan $1,000, minimum order $200.
  const partial = act([earlier, buy('2027-03-02', 'DEMA', 3, 100, 2)]);
  assert.deepEqual([partial.state, partial.spent_usd, partial.amount_usd], ['partial', 302, 698]);
  const edge = act([earlier, buy('2027-03-02', 'DEMA', 8, 100, 0)]);          // exactly $200 left
  assert.deepEqual([edge.state, edge.amount_usd], ['partial', 200]);
  const done = act([earlier, buy('2027-03-02', 'DEMA', 8, 100, 1)]);          // $199 left
  assert.deepEqual([done.state, done.spent_usd, done.amount_usd], ['done', 801, 1000]);   // amount shows the next monthly amount
  const over = act([earlier, buy('2027-03-02', 'DEMA', 12, 100, 2)]);
  assert.equal(over.state, 'done');
});

test('month state: the first month can also be part done or done', () => {
  const partial = act([buy('2027-03-02', 'DEMA', 30, 100, 2)]);
  assert.deepEqual([partial.state, partial.plan_usd, partial.amount_usd], ['partial', 5000, 1998]);
  assert.equal(act([buy('2027-03-02', 'DEMA', 49, 100, 2)]).state, 'done');
});

test('month state: the minimum order is $250 when the setting is missing', () => {
  const buys = [earlier, buy('2027-03-02', 'DEMA', 76, 10, 0)];               // $240 left
  assert.equal(act(buys).state, 'partial');                                    // minimum $200
  assert.equal(act(buys, DAY3, { settings: { ...settings, min_order_usd: null } }).state, 'done');
});

test('month state: a dip-bonus purchase does not count toward the plan, and marks the bonus as used', () => {
  const a = act([earlier, buy('2027-03-02', 'DEMA', 3, 100, 2, 'bonus')]);
  assert.deepEqual([a.state, a.spent_usd, a.bonus_used], ['due', 0, true]);
  assert.equal(act([earlier, buy('2027-02-15', 'DEMA', 3, 100, 2, 'bonus')]).bonus_used, false);   // last month's bonus
});

test('month state: the owner\'s own monthly amount wins when it is above zero', () => {
  assert.equal(act([earlier], DAY3, { prefs: { monthly_usd: 1200 } }).monthly_usd, 1200);
  assert.equal(act([earlier], DAY3, { prefs: { monthly_usd: 1200 } }).plan_usd, 1200);
  assert.equal(act([earlier], DAY3, { prefs: { monthly_usd: 0 } }).monthly_usd, 1000);
  assert.equal(act([earlier], DAY3, { prefs: { monthly_usd: null } }).monthly_usd, 1000);
  assert.equal(act([], DAY3, { prefs: { monthly_usd: 1200 } }).plan_usd, 5000);       // the first month uses the first-buy amount
});

test('month state: missing settings read as zero amounts', () => {
  const a = act([earlier], DAY3, { settings: null });
  assert.deepEqual([a.plan_usd, a.monthly_usd, a.fee_usd, a.state], [0, 0, 0, 'due']);
  assert.equal(act([], DAY3, { settings: {} }).plan_usd, 0);
  assert.equal(act([earlier]).fee_usd, 2);
});

test('month state: purchases without a YYYY-MM-DD date are ignored here', () => {
  const a = act([{ date: '2027-3-2', ticker: 'DEMA', shares: 3, price: 100 }, { date: null, ticker: 'DEMA', shares: 1, price: 100 }, { ticker: 'DEMA' }]);
  assert.deepEqual([a.state, a.last_buy], ['first', null]);
});

test('month state: the day, the window and the last purchase are spelled out', () => {
  const a = act([earlier, buy('2027-01-05', 'DEMA', 1, 100)]);
  assert.equal(a.today, 'Wednesday, March 3');
  assert.equal(a.window_end, 'Sunday, March 7');
  assert.equal(a.next_window, 'April 1–7');
  assert.equal(a.last_buy, 'February 10, 2027');
  assert.equal(act([earlier], '2027-12-15T08:00:00Z').next_window, 'January 1–7');
});

test('month state: carries the market mood as context, and sizes no market-wide extra', () => {
  assert.equal(act([earlier]).market, 'normal');
  assert.equal(act([earlier], DAY3, { temp: temp(marketAt(12)) }).market, 'dip');
  assert.equal(act([earlier], DAY3, { temp: temp(marketAt(25)) }).market, 'deep');
  assert.equal(act([earlier], DAY3, { temp: [] }).market, null);
  // One sizing rule (decided December 11, 2026): Dip watch alone suggests extra amounts.
  for (const pct of [5, 12, 25]) assert.ok(!('extra_usd' in act([earlier], DAY3, { temp: temp(marketAt(pct)) })));
  assert.deepEqual(Object.keys(act([earlier])), ['state', 'market', 'bonus_used', 'plan_usd', 'spent_usd', 'amount_usd', 'monthly_usd', 'ym', 'fee_usd', 'today', 'today_iso', 'window_end', 'next_window', 'last_buy']);
});

test('month state: the clock is an input, as text, a number or a Date, and is required', () => {
  const ms = Date.parse(DAY3);
  assert.deepEqual(act([earlier], ms), act([earlier], DAY3));
  assert.deepEqual(act([earlier], new Date(ms)), act([earlier], DAY3));
  assert.throws(() => action(settings, null, [], none, normal, /** @type {any} */ (undefined)), /now is required/);
  assert.throws(() => action(settings, null, [], none, normal, /** @type {any} */ (null)), /now is required/);
  assert.throws(() => action(settings, null, [], none, normal, 'not a date'), /not a valid date/);
});
