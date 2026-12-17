// The live value (display only): live prices that traded after the latest stored close become one more day of the
// value series, so the value, the gain overall and the moves read them while London trades. Made-up funds and
// prices; the worked example is the one in RULES.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveView } from '../live-value.js';

const PLAN = /** @type {any} */ ([{ ticker: 'DEMA', sleeve: 'Core', target: 50 }, { ticker: 'DEMB', sleeve: 'Core', target: 50 }]);
const PRICES = /** @type {any} */ ({
  funds: {
    DEMA: [['2027-02-08', 99, 99], ['2027-02-09', 99, 100]],
    DEMB: [['2027-02-08', 51, 51], ['2027-02-09', 51, 50]],
  },
});
const BUYS = [
  { id: 'a', ticker: 'DEMA', date: '2027-02-08', shares: 10, price: 98, fee: 2 },
  { id: 'b', ticker: 'DEMB', date: '2027-02-08', shares: 5, price: 45, fee: 2 },
];
const LIVE = { DEMA: { price: 102, date: '2027-02-10' }, DEMB: { price: 49, date: '2027-02-10' } };
/** @param {number} a @param {number} b */
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
/** @param {ReturnType<typeof liveView>} v */
const parts = (v) => v.funds.reduce((sum, f) => sum + f.move, 0);

test('the worked example: live prices dated after the last close add one day, and the value, gain and move read them', () => {
  const v = liveView({ plan: PLAN, prices: PRICES, holdings: [], buys: BUYS, live: LIVE });
  assert.equal(v.day, '2027-02-10');
  assert.equal(v.last, '2027-02-09');
  assert.deepEqual(v.counted, ['DEMA', 'DEMB']);
  near(v.value, 1265);
  near(v.invested, 1209);
  near(/** @type {number} */ (v.gain), 56);
  near(/** @type {number} */ (v.gainPct), 56 / 1209 * 100);
  const move = /** @type {NonNullable<typeof v.move>} */ (v.move);
  assert.deepEqual([move.from, move.to, move.paidIn], ['2027-02-09', '2027-02-10', 0]);
  near(move.usd, 15);
  near(move.fromValue, 1250);
  assert.deepEqual(v.funds.map((f) => [f.ticker, f.shares, f.price, f.date, f.live]), [['DEMA', 10, 102, '2027-02-10', true], ['DEMB', 5, 49, '2027-02-10', true]]);
  near(v.funds[0].move, 20);
  near(v.funds[1].move, -5);
  near(/** @type {number} */ (v.funds[0].gain), 10 * 102 - 982);
  assert.equal(v.series.points.at(-1)?.date, '2027-02-10');
});

test('a purchase dated the live day is money paid in: out of today\'s move, in the gain overall', () => {
  const bought = { id: 'c', ticker: 'DEMB', date: '2027-02-10', shares: 1, price: 49.1, fee: 2 };
  const v = liveView({ plan: PLAN, prices: PRICES, holdings: [], buys: [...BUYS, bought], live: LIVE });
  const move = /** @type {NonNullable<typeof v.move>} */ (v.move);
  near(v.value, 1314);
  near(v.invested, 1260.1);
  near(/** @type {number} */ (v.gain), 53.9);
  near(move.paidIn, 51.1);
  near(move.usd, 12.9);
  near(v.funds[1].move, 6 * 49 - 5 * 50 - 51.1);
  near(parts(v), move.usd);
});

test('a row dated the last close or before it, a price of zero and a missing row do not count: the fund keeps its close', () => {
  for (const live of /** @type {Array<Record<string, { price: number, date: string }>>} */ ([
    { DEMA: { price: 120, date: '2027-02-09' }, DEMB: { price: 10, date: '2027-02-08' } },
    { DEMA: { price: 0, date: '2027-02-10' } },
    {},
  ])) {
    const v = liveView({ plan: PLAN, prices: PRICES, holdings: [], buys: BUYS, live });
    assert.equal(v.day, null);
    assert.deepEqual(v.counted, []);
    near(v.value, 1250);
    assert.deepEqual(v.funds.map((f) => [f.price, f.date, f.live]), [[100, '2027-02-09', false], [50, '2027-02-09', false]]);
    // with no live day the move is rule 12's day move between the last two stored closes
    const move = /** @type {NonNullable<typeof v.move>} */ (v.move);
    assert.deepEqual([move.from, move.to], ['2027-02-08', '2027-02-09']);
    near(move.usd, 1250 - 1245);
    near(parts(v), move.usd);
  }
});

test('a fund not owned never makes a live day', () => {
  const plan = [...PLAN, { ticker: 'DEMC', sleeve: 'Theme', target: 0 }];
  const prices = { funds: { ...PRICES.funds, DEMC: [['2027-02-09', 20, 20]] } };
  const v = liveView({ plan, prices, holdings: [], buys: BUYS, live: { DEMC: { price: 21, date: '2027-02-10' } } });
  assert.equal(v.day, null);
  assert.deepEqual(v.counted, []);
  assert.equal(v.funds[2].live, false);
});

test('the live day is the latest date among the rows that count, and every counted price sits on it', () => {
  const v = liveView({ plan: PLAN, prices: PRICES, holdings: [], buys: BUYS, live: { DEMA: { price: 103, date: '2027-02-11' }, DEMB: { price: 49, date: '2027-02-10' } } });
  assert.equal(v.day, '2027-02-11');
  assert.deepEqual(v.series.points.map((p) => p.date), ['2027-02-08', '2027-02-09', '2027-02-11']);
  near(v.value, 10 * 103 + 5 * 49);
});

test('starting holdings count in the value and the move; a purchase without a date is left out of the move as the value line leaves it out', () => {
  const buys = [...BUYS, { id: 'x', ticker: 'DEMA', date: 'not a date', shares: 3, price: 90, fee: 1 }];
  const v = liveView({ plan: PLAN, prices: PRICES, holdings: [{ ticker: 'DEMB', shares: 2 }], buys, live: LIVE });
  const move = /** @type {NonNullable<typeof v.move>} */ (v.move);
  near(move.usd, 10 * 2 + 7 * -1);
  near(parts(v), move.usd);
  assert.equal(v.funds[1].shares, 7);
});

test('a fund a day behind the latest stored close keeps its close, and a live row dated that latest day does not count', () => {
  const prices = { funds: { ...PRICES.funds, DEMB: [...PRICES.funds.DEMB, ['2027-02-10', 50, 52]] } };
  const v = liveView({ plan: PLAN, prices, holdings: [], buys: BUYS, live: { DEMA: { price: 105, date: '2027-02-10' } } });
  assert.equal(v.last, '2027-02-10');
  assert.equal(v.day, null);
  near(v.value, 10 * 100 + 5 * 52);
});

test('untidy records are read as the value line reads them: no date, no fee, no price, a holding with no shares, a fund with no prices yet', () => {
  const plan = [...PLAN, { ticker: 'DEMC', sleeve: 'Theme', target: 0 }];
  const buys = [...BUYS,
    { id: 'n', ticker: 'DEMA', shares: 2, price: 101 },                                  // no date: in the value, not in the line
    { id: 'f', ticker: 'DEMB', date: '2027-02-10', shares: 1, price: 49, fee: null },    // no fee
    { id: 'p', ticker: 'DEMB', date: '2027-02-10', shares: 1, price: null, fee: 2 },     // no price
  ];
  const v = liveView({ plan, prices: PRICES, holdings: [{ ticker: 'DEMA', shares: null }], buys, live: LIVE });
  const move = /** @type {NonNullable<typeof v.move>} */ (v.move);
  near(move.paidIn, 49 + 2);
  near(move.usd, 10 * 102 + 7 * 49 - 1250 - 51);
  near(parts(v), move.usd);
  assert.equal(v.funds[2].move, 0);
  assert.equal(v.funds[0].shares, 12, 'the purchase without a date still counts in the fund, as rule 1 counts it');
});

test('nothing owned: a value of zero, no gain and no move', () => {
  const v = liveView({ plan: PLAN, prices: PRICES, holdings: [], buys: [], live: LIVE });
  assert.equal(v.day, null);
  assert.equal(v.value, 0);
  assert.equal(v.invested, 0);
  assert.equal(v.gain, null);
  assert.equal(v.gainPct, null);
  assert.equal(v.move, null);
  assert.equal(v.month, null);
  assert.deepEqual(v.funds.map((f) => f.move), [0, 0]);
});

test('no stored prices at all: no last close, so no live price can count', () => {
  const v = liveView({ plan: PLAN, prices: { funds: {} }, holdings: [], buys: BUYS, live: LIVE });
  assert.equal(v.last, null);
  assert.equal(v.day, null);
  assert.deepEqual(v.funds.map((f) => [f.price, f.date]), [[null, null], [null, null]]);
});

test('this month\'s move ends on the live day too, so the value\'s sheet and the tile agree', () => {
  const prices = { funds: {
    DEMA: [['2027-01-29', 97, 97], ...PRICES.funds.DEMA],
    DEMB: [['2027-01-29', 52, 52], ...PRICES.funds.DEMB],
  } };
  const buys = BUYS.map((b) => ({ ...b, date: '2027-01-29' }));
  const v = liveView({ plan: PLAN, prices, holdings: [], buys, live: LIVE });
  const month = /** @type {NonNullable<typeof v.month>} */ (v.month);
  assert.deepEqual([month.from, month.to], ['2027-01-29', '2027-02-10']);
  near(month.usd, 1265 - (10 * 97 + 5 * 52));
});
