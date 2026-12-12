// The geometry behind the charts: where a gauge's fill and ticks sit, how a line is scaled into its box, the
// portfolio's value day by day. Made-up figures throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gauge, targetBar, linePath, valueSeries, bandPaths, moves } from '../js/chart.js';

const dip = (/** @type {object} */ o) => /** @type {any} */ ({ t1: 12, t2: 20, t3: 30, set_by: '1m', set_drop: 15, ...o });

test('a dip gauge runs to 1.2 times the exceptional threshold, with a tick at each threshold', () => {
  const g = gauge(dip({}));
  assert.deepEqual(g.thresholds, [12, 20, 30]);
  assert.equal(g.max, 36);
  assert.deepEqual(g.ticks, [33.3, 55.6, 83.3]);
  assert.equal(g.fill, 41.7);          // 15 of 36
  assert.equal(g.period, '1 month');
});

test('a level set by the three-month drop is drawn against the three-month thresholds, 1.5 times as far', () => {
  const g = gauge(dip({ set_by: '3m', set_drop: 36.2 }));
  assert.deepEqual(g.thresholds, [18, 30, 45]);
  assert.equal(g.max, 54);
  assert.deepEqual(g.ticks, [33.3, 55.6, 83.3]);
  assert.equal(g.fill, 67);            // the design canvas draws this dip at 67%
  assert.equal(g.period, '3 months');
});

test('a drop past the end of the gauge fills it and no more; a drop that cannot be read fills nothing', () => {
  assert.equal(gauge(dip({ set_drop: 80 })).fill, 100);
  assert.equal(gauge(dip({ set_drop: Number.NaN })).fill, 0);
  assert.equal(gauge(dip({ set_drop: -3 })).fill, 0);
});

test('a target bar: the weight as a fill and the target as a mark, on one scale for the whole list', () => {
  assert.deepEqual(targetBar({ weight: 30, target: 40 }, 50), { fill: 60, mark: 80 });
  assert.deepEqual(targetBar({ weight: 70, target: 40 }, 50), { fill: 100, mark: 80 });
  assert.deepEqual(targetBar({ weight: 0, target: 10 }, 0), { fill: 0, mark: 0 });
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
