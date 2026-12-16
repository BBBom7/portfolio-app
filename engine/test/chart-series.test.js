// Chart series: weekly and monthly bars, averages, average true range, relative strength, monthly pivots. Made-up bars and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openOf, weekKey, monthKey, periods, sma, atr, rsi, monthlyPivots } from '../chart/series.js';
import { assertClose } from './helpers.js';
import { bar, dayAt } from './chart-helpers.js';

test('open: a usable open is used as is', () => {
  const bars = [bar(0, 10, 11, 9, 10.5), bar(1, 10.6, 12, 10, 11)];
  assert.equal(openOf(bars, 1), 10.6);
});

test('open: a bad open is replaced by the previous close', () => {
  const bars = [bar(0, 10, 11, 9, 10.5), bar(1, 1, 12, 10, 11, { open_ok: false })];
  assert.equal(openOf(bars, 1), 10.5);
});

test('open: a bad open on the very first bar falls back to its own close', () => {
  assert.equal(openOf([bar(0, 1, 12, 10, 11, { open_ok: false })], 0), 11);
});

test('open: only an explicit false marks the open unusable', () => {
  assert.equal(openOf([bar(0, 7, 12, 6, 11, { open_ok: true })], 0), 7);
});

test('week key: a Sunday belongs to the week that started the Monday before', () => {
  assert.equal(weekKey('2027-01-10'), '2027-01-04');
});

test('week key: a Monday is its own week key', () => {
  assert.equal(weekKey('2027-01-11'), '2027-01-11');
  assert.equal(weekKey('2027-01-08'), '2027-01-04');
});

test('month key: the year and month of the date', () => {
  assert.equal(monthKey('2027-03-15'), '2027-03');
});

// Monday 4 Jan to Friday 8 Jan, then Monday 11 and Tuesday 12 Jan.
const fortnight = () => [
  bar(0, 10, 12, 9, 11, { v: 100 }), bar(1, 11, 13, 10, 12, { v: 200 }), bar(2, 12, 14, 11, 13),
  bar(3, 13, 15, 12, 14, { v: 50 }), bar(4, 14, 16, 8, 15, { v: 10 }),
  bar(7, 15, 18, 14, 17), bar(8, 17, 19, 16, 18),
];

test('weekly bars: a week still forming on the decision day is left out', () => {
  // Decision on Wednesday 13 Jan: the week of Monday 11 Jan has Monday and Tuesday in it and must be dropped.
  const w = periods(fortnight(), 'week', '2027-01-13');
  assert.equal(w.length, 1);
  assert.equal(w[0].date, '2027-01-04');
});

test('weekly bars: open, high, low, close and volume come from the days of the finished week', () => {
  const [w] = periods(fortnight(), 'week', '2027-01-13');
  assert.deepEqual(w, { date: '2027-01-04', o: 10, h: 16, l: 8, c: 15, v: 360, known_from: 4 });
});

test('weekly bars: a decision on the Monday after keeps the finished week and nothing of the new one', () => {
  const w = periods(fortnight().slice(0, 5), 'week', '2027-01-11');
  assert.equal(w.length, 1);
  assert.equal(w[0].known_from, 4);
});

test('weekly bars: a decision on the Sunday still drops that week', () => {
  // Sunday 10 Jan belongs to the week of Monday 4 Jan, so that week is not finished.
  assert.equal(periods(fortnight().slice(0, 5), 'week', '2027-01-10').length, 0);
});

test('weekly bars: the next week is added once the decision day is past it', () => {
  const w = periods(fortnight(), 'week', '2027-01-18');
  assert.equal(w.length, 2);
  assert.deepEqual(w[1], { date: '2027-01-11', o: 15, h: 19, l: 14, c: 18, v: 0, known_from: 6 });
});

test('weekly bars: a bad open on the first day of a week uses the day before close', () => {
  const bars = [bar(0, 10, 12, 9, 11), bar(7, 1, 18, 14, 17, { open_ok: false })];
  const w = periods(bars, 'week', '2027-01-20');
  assert.equal(w[1].o, 11);
});

test('weekly bars: no bars gives no weeks', () => {
  assert.deepEqual(periods([], 'week', '2027-01-13'), []);
});

test('monthly bars: the month that holds the decision day is left out', () => {
  const bars = [bar(-5, 10, 12, 9, 11), bar(-4, 11, 15, 10, 14), bar(0, 14, 16, 13, 15), bar(1, 15, 17, 14, 16)];
  assert.equal(bars[0].date, '2026-12-30');
  const m = periods(bars, 'month', '2027-01-06');
  assert.equal(m.length, 1);
  assert.deepEqual(m[0], { date: '2026-12-30', o: 10, h: 15, l: 9, c: 14, v: 0, known_from: 1 });
});

test('moving average: nothing until the window is full, then the mean of the last n', () => {
  const out = sma([1, 2, 3, 4, 5], 3);
  assert.equal(Number.isNaN(out[0]) && Number.isNaN(out[1]), true);
  assert.deepEqual(out.slice(2), [2, 3, 4]);
});

test('average true range: Wilder smoothing worked by hand on five bars', () => {
  const bars = [
    bar(0, 10, 12, 10, 11), // range 2
    bar(1, 11, 13, 11, 12), // range 2, gaps 2 and 0
    bar(2, 12, 14, 11, 13), // range 3
    bar(3, 13, 15, 13, 14), // range 2
    bar(4, 14, 13, 9, 10), // range 4, but the low is 5 under the previous close
  ];
  const out = atr(bars, 3);
  assert.equal(Number.isNaN(out[0]) && Number.isNaN(out[1]), true);
  assertClose(out.slice(2), [7 / 3, 20 / 9, 85 / 27]);
});

test('average true range: the first true range is just high minus low', () => {
  assert.equal(atr([bar(0, 10, 15, 11, 12)], 1)[0], 4);
});

test('relative strength: Wilder smoothing worked by hand, nothing until n changes exist', () => {
  const out = rsi([10, 11, 10, 12, 11, 13], 3);
  assert.equal(out.slice(0, 3).every(Number.isNaN), true);
  assertClose(out.slice(3), [75, 100 - 100 / 2.2, 75]);
});

test('relative strength: 100 when nothing fell', () => {
  assert.equal(rsi([1, 2, 3, 4], 3)[3], 100);
});

test('monthly pivots: P, S1 and S2 from the last finished month', () => {
  // December 2026: high 30, low 12, close 24 -> P 22, S1 14, S2 4.
  const bars = [bar(-6, 20, 30, 15, 20), bar(-5, 20, 28, 12, 22), bar(-4, 22, 26, 20, 24), bar(1, 24, 25, 23, 24)];
  assert.equal(bars[2].date, '2026-12-31');
  assert.deepEqual(monthlyPivots(bars, '2027-01-06'), { p: 22, s1: 14, s2: 4, known_from: 2 });
});

test('monthly pivots: none while there is no finished month', () => {
  const bars = [bar(0, 24, 25, 23, 24), bar(1, 24, 25, 23, 24)];
  assert.equal(monthlyPivots(bars, dayAt(20)), null);
});
