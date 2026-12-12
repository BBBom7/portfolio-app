// The geometry behind the charts: a dip gauge's three steps, how a line is scaled into its box, the
// portfolio's value day by day. Made-up figures throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gauge, targetBar, linePath, valueSeries, bandPaths, moves } from '../js/chart.js';

const dip = (/** @type {object} */ o) => /** @type {any} */ ({ t1: 12, t2: 20, t3: 30, set_by: '1m', set_drop: 15, level: 1, ...o });

test('a dip gauge is three steps, each named with where it starts; the steps up to the level are reached', () => {
  const g = gauge(dip({}));
  assert.deepEqual(g.thresholds, [12, 20, 30]);
  assert.equal(g.period, '1 month');
  assert.deepEqual(g.steps, [
    { name: 'Good', from: 12, reached: true, current: true },
    { name: 'Very good', from: 20, reached: false, current: false },
    { name: 'Exceptional', from: 30, reached: false, current: false },
  ]);
  assert.deepEqual(g.next, { name: 'Very good', at: 20 });
  assert.deepEqual(gauge(dip({ level: 2, set_drop: 21 })).steps.map((s) => s.reached), [true, true, false]);
  assert.deepEqual(gauge(dip({ level: 2, set_drop: 21 })).next, { name: 'Exceptional', at: 30 });
});

test('a level set by the three-month drop is shown against the three-month thresholds, 1.5 times as far', () => {
  const g = gauge(dip({ set_by: '3m', set_drop: 36.2, level: 2, t1: 10, t2: 15, t3: 22 }));
  assert.deepEqual(g.thresholds, [15, 22.5, 33]);
  assert.deepEqual(g.steps.map((s) => s.from), [15, 22.5, 33]);
  assert.deepEqual(g.next, { name: 'Exceptional', at: 33 });
  assert.equal(g.period, '3 months');
});

test('the current level is the deepest step reached, and only that one', () => {
  assert.deepEqual(gauge(dip({ level: 1 })).steps.map((s) => s.current), [true, false, false]);
  assert.deepEqual(gauge(dip({ level: 2 })).steps.map((s) => s.current), [false, true, false]);
  assert.deepEqual(gauge(dip({ level: 3 })).steps.map((s) => s.current), [false, false, true]);
  assert.deepEqual(gauge(dip({ level: 0 })).steps.map((s) => s.current), [false, false, false]);
  assert.deepEqual(gauge(dip({ level: 7 })).steps.map((s) => s.current), [false, false, true]);
});

test('at the deepest level every step is reached and there is no next one', () => {
  const g = gauge(dip({ level: 3, set_drop: 80 }));
  assert.deepEqual(g.steps.map((s) => s.reached), [true, true, true]);
  assert.equal(g.next, null);
});

test('the level is the engine\'s: the steps never work it out again from the drop', () => {
  // a drop the app cannot read, or one that looks past a threshold, changes nothing: the engine said level 1
  for (const set_drop of [Number.NaN, 29.99, 80, -3]) assert.deepEqual(gauge(dip({ set_drop })).steps.map((s) => s.reached), [true, false, false]);
  // a level outside 1 to 3 lights nothing it should not
  assert.deepEqual(gauge(dip({ level: 0 })).steps.map((s) => s.reached), [false, false, false]);
  assert.deepEqual(gauge(dip({ level: 7 })).steps.map((s) => s.reached), [true, true, true]);
  assert.deepEqual(gauge(dip({ level: undefined })).steps.map((s) => s.reached), [false, false, false]);
});

test('a line fills its box: the lowest value on the bottom edge, the highest on the top, first to last across', () => {
  const p = linePath([10, 20, 15], { width: 100, height: 40, pad: 4 });
  assert.deepEqual(p.points, [{ x: 0, y: 36 }, { x: 50, y: 4 }, { x: 100, y: 20 }]);
  assert.equal(p.line, 'M0 36L50 4L100 20');
  assert.equal(p.area, 'M0 36L50 4L100 20L100 40L0 40Z');
});

test('a flat line sits in the middle, one value is a dot in the middle, and no values draw nothing', () => {
  assert.deepEqual(linePath([5, 5], { width: 100, height: 40, pad: 4 }).points, [{ x: 0, y: 20 }, { x: 100, y: 20 }]);
  assert.deepEqual(linePath([5], { width: 100, height: 40, pad: 4 }).points, [{ x: 50, y: 20 }]);
  assert.deepEqual(linePath([], { width: 100, height: 40, pad: 4 }), { points: [], line: '', area: '' });
});

const PRICES = /** @type {any} */ ({
  funds: {
    AAA: [['2027-01-04', 10, 10], ['2027-01-05', 10, 11], ['2027-01-06', 11, 12], ['2027-01-07', 12, 12]],
    BBB: [['2027-01-04', 50, 50], ['2027-01-06', 50, 40], ['2027-01-07', 40, 44]],
  },
});
const PLAN = [{ ticker: 'AAA' }, { ticker: 'BBB' }];

test('the value line: shares held on each day times that day\'s close, from the first purchase on', () => {
  const v = valueSeries({ plan: PLAN, prices: PRICES, holdings: [], buys: [
    { id: 'b1', ticker: 'AAA', date: '2027-01-05', shares: 10, price: 11, fee: 3 },
    { id: 'b2', ticker: 'BBB', date: '2027-01-06', shares: 2, price: 41, fee: 3 },
  ] });
  // 4 Jan: nothing owned yet, so the line starts on the 5th. BBB has no bar on the 5th, and is not owned then.
  // beside the value, what was put in by then: every purchase's cost so far, fees included
  assert.deepEqual(v.points, [
    { date: '2027-01-05', value: 110, putIn: 113 },
    { date: '2027-01-06', value: 10 * 12 + 2 * 40, putIn: 113 + 85 },
    { date: '2027-01-07', value: 10 * 12 + 2 * 44, putIn: 113 + 85 },
  ]);
  assert.deepEqual(v.purchases, [{ date: '2027-01-05', index: 0, usd: 113 }, { date: '2027-01-06', index: 1, usd: 85 }]);
});

test('the value line: starting holdings count from the first day, a missing bar takes the last close, a repeated date takes the later row', () => {
  const prices = /** @type {any} */ ({ funds: { AAA: [['2027-01-04', 10, 10], ['2027-01-05', 10, 11], ['2027-01-05', 10, 11.5]], BBB: [['2027-01-04', 50, 50], ['2027-01-06', 50, 40]] } });
  const v = valueSeries({ plan: PLAN, prices, holdings: [{ ticker: 'BBB', shares: 1 }], buys: [{ id: 'b1', ticker: 'AAA', date: '2027-01-03', shares: 2, price: 9, fee: 0 }] });
  // starting holdings have no recorded cost, so they add to the value and not to what was put in
  assert.deepEqual(v.points, [
    { date: '2027-01-04', value: 2 * 10 + 50, putIn: 18 },
    { date: '2027-01-05', value: 2 * 11.5 + 50, putIn: 18 },   // BBB has no bar: its last close stands
    { date: '2027-01-06', value: 2 * 11.5 + 40, putIn: 18 },   // AAA has no bar: its last close stands
  ]);
  // bought before the first price: the dot sits on the first day
  assert.deepEqual(v.purchases, [{ date: '2027-01-03', index: 0, usd: 18 }]);
});

test('the value line: two purchases on one day are one dot; a purchase that cannot be read, or of a fund not in the plan, is left out; nothing owned draws nothing', () => {
  const v = valueSeries({ plan: PLAN, prices: PRICES, holdings: [], buys: [
    { id: 'b1', ticker: 'AAA', date: '2027-01-05', shares: 1, price: 11, fee: 1 },
    { id: 'b2', ticker: 'BBB', date: '2027-01-05', shares: 1, price: 50, fee: 1 },
    { id: 'b3', ticker: 'AAA', date: 'soon', shares: 1, price: 11, fee: 1 },
    { id: 'b4', ticker: 'ZZZ', date: '2027-01-06', shares: 1, price: 5, fee: 0 },
  ] });
  // the engine counts no purchase of a fund outside the plan, so neither does the line
  assert.deepEqual(v.purchases, [{ date: '2027-01-05', index: 0, usd: 63 }]);
  assert.equal(v.points[0].value, 11 + 50);
  assert.equal(v.points.at(-1)?.putIn, 63);
  assert.deepEqual(valueSeries({ plan: PLAN, prices: PRICES, holdings: [], buys: [] }), { points: [], purchases: [] });
});

test('the day\'s move and the month\'s move are what the value changed by, less what was paid in', () => {
  const series = {
    points: [{ date: '2027-01-28', value: 1000, putIn: 0 }, { date: '2027-01-29', value: 1010, putIn: 0 }, { date: '2027-02-01', value: 1500, putIn: 503 }, { date: '2027-02-02', value: 1490, putIn: 503 }],
    purchases: [{ date: '2027-02-01', index: 2, usd: 503 }],
  };
  const m = moves(series);
  // the last day against the day before: 1490 - 1500, nothing paid in that day
  assert.deepEqual(m.day, { usd: -10, from: '2027-02-01', to: '2027-02-02', paidIn: 0, fromValue: 1500, toValue: 1490 });
  // February so far against the last day of January: 1490 - 1010 - 503 paid in
  assert.deepEqual(m.month, { usd: -23, from: '2027-01-29', to: '2027-02-02', paidIn: 503, fromValue: 1010, toValue: 1490 });
});

test('a purchase on the last day is not counted as a gain, and a line too short to compare gives no move', () => {
  const bought = moves({ points: [{ date: '2027-02-01', value: 1000, putIn: 0 }, { date: '2027-02-02', value: 1530, putIn: 503 }], purchases: [{ date: '2027-02-02', index: 1, usd: 503 }] });
  assert.deepEqual(bought.day, { usd: 27, from: '2027-02-01', to: '2027-02-02', paidIn: 503, fromValue: 1000, toValue: 1530 });
  assert.equal(bought.month, null);   // no day of an earlier month to compare against
  assert.deepEqual(moves({ points: [{ date: '2027-02-02', value: 5, putIn: 0 }], purchases: [] }), { day: null, month: null });
  assert.deepEqual(moves({ points: [], purchases: [] }), { day: null, month: null });
});

test('the projection band: low to high as one closed shape, the middle and the money put in as lines, on one scale', () => {
  const rows = /** @type {any} */ ([{ year: 0, low: 0, mid: 0, high: 0, put_in: 0 }, { year: 1, low: 50, mid: 100, high: 200, put_in: 80 }]);
  const b = bandPaths(rows, { width: 100, height: 100, pad: 0 });
  assert.equal(b.max, 200);
  assert.equal(b.mid, 'M0 100L100 50');
  assert.equal(b.putIn, 'M0 100L100 60');
  assert.equal(b.band, 'M0 100L100 0L100 75L0 100Z');
  assert.deepEqual(bandPaths([], { width: 100, height: 100, pad: 0 }), { max: 0, band: '', mid: '', putIn: '' });
});
