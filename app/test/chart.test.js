// The geometry behind the charts: a dip gauge's three steps, how a line is scaled into its box, the
// portfolio's value day by day. Made-up figures throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gauge, targetBar, linePath, bandPaths } from '../js/chart.js';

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

test('the projection band: low to high as one closed shape, the middle and the money put in as lines, on one scale', () => {
  const rows = /** @type {any} */ ([{ year: 0, low: 0, mid: 0, high: 0, put_in: 0 }, { year: 1, low: 50, mid: 100, high: 200, put_in: 80 }]);
  const b = bandPaths(rows, { width: 100, height: 100, pad: 0 });
  assert.equal(b.max, 200);
  assert.equal(b.mid, 'M0 100L100 50');
  assert.equal(b.putIn, 'M0 100L100 60');
  assert.equal(b.band, 'M0 100L100 0L100 75L0 100Z');
  assert.deepEqual(bandPaths([], { width: 100, height: 100, pad: 0 }), { max: 0, band: '', mid: '', putIn: '' });
});
