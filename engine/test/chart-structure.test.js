// Market structure: swings, breaks of structure, changes of character. Made-up bars and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { swings, structure } from '../chart/structure.js';
import { chartContext } from '../chart/models.js';
import { bar, dayAt, flat, swing } from './chart-helpers.js';

/** Bars from [open, high, low, close] rows. @param {number[][]} rows */
const rows = (rows) => rows.map(([o, h, l, c], i) => bar(i, o, h, l, c));

test('swing low: lower than the bars before, no higher than the bars after, known n bars later', () => {
  const bars = rows([[10, 11, 9, 10], [9, 10, 8, 9], [8, 9, 5, 7], [8, 9, 7, 8], [9, 10, 8, 9]]);
  const sw = swings(bars, 2);
  assert.deepEqual(sw, [{ type: 'low', index: 2, price: 5, known_from: 4 }]);
});

test('swing high: higher than the bars before, no lower than the bars after, known n bars later', () => {
  const bars = rows([[5, 6, 4, 5], [6, 7, 5, 6], [8, 12, 7, 9], [8, 9, 6, 7], [7, 8, 5, 6]]);
  assert.deepEqual(swings(bars, 2), [{ type: 'high', index: 2, price: 12, known_from: 4 }]);
});

test('swing low: of two equal lows only the first counts, the second does not beat its predecessor', () => {
  const bars = rows([[6, 7, 5, 6], [5, 6, 3, 4], [5, 6, 3, 5], [6, 7, 4, 6]]);
  const lows = swings(bars, 1).filter((s) => s.type === 'low');
  assert.deepEqual(lows.map((s) => s.index), [1]);
});

test('swing high: of two equal highs only the first counts', () => {
  const bars = rows([[4, 5, 3, 4], [5, 9, 4, 8], [8, 9, 5, 6], [6, 7, 4, 5]]);
  const highs = swings(bars, 1).filter((s) => s.type === 'high');
  assert.deepEqual(highs.map((s) => s.index), [1]);
});

test('swings: a bar that is higher and lower than its neighbors is both a high and a low', () => {
  const bars = rows([[5, 6, 4, 5], [5, 9, 1, 5], [5, 6, 4, 5]]);
  assert.deepEqual(swings(bars, 1).map((s) => s.type), ['high', 'low']);
});

test('swings: too few bars give none', () => {
  assert.deepEqual(swings(rows([[5, 6, 4, 5], [5, 6, 4, 5]]), 1), []);
});

// Trap T1: a pivot needs n bars after it, so it must not be seen before its last confirming bar exists.
const pivotBars = () => rows([
  [10, 11, 10, 10.5], [9, 10, 9, 9.5], [8, 9, 8, 8.5], [7, 8, 7, 7.5], [6, 6.5, 5, 6], [7, 8, 7, 7.5], [8, 9, 8, 8.5], [9, 10, 9, 9.5], [10, 11, 10, 10.5],
]);

test('look-ahead: a swing low with 3 bars each side appears only once its third following bar exists', () => {
  const all = pivotBars();
  assert.deepEqual(swings(all.slice(0, 7), 3), []);
  assert.deepEqual(swings(all.slice(0, 8), 3), [{ type: 'low', index: 4, price: 5, known_from: 7 }]);
});

test('look-ahead: the decision context sees the swing at the known-from bar and not the bar before', () => {
  const all = pivotBars();
  const before = chartContext(all, 6, 'Core', dayAt(7));
  const at = chartContext(all, 7, 'Core', dayAt(8));
  assert.deepEqual(before.swings, []);
  assert.deepEqual(at.swings, [{ type: 'low', index: 4, price: 5, known_from: 7 }]);
});

// Hand-set swings: a high of 10 and a low of 5 on bar 0, both known after bar 1.
const levels = () => [swing('high', 0, 10, 1), swing('low', 0, 5, 1)];
const quiet = () => [[7, 10, 5, 7], [7, 8, 6, 7]];

test('break of structure: a close above the swing high with no trend yet', () => {
  const bars = rows([...quiet(), [7, 12, 6, 11]]);
  const { events, trend } = structure(bars, levels(), flat(3, 5), 1);
  assert.deepEqual(events, [{ kind: 'bos', dir: 'up', index: 2, level: 10, swing: 0, displacement: false, known_from: 2 }]);
  assert.equal(trend, 'up');
});

test('no break: a close exactly at the swing high', () => {
  const bars = rows([...quiet(), [7, 12, 6, 10]]);
  assert.deepEqual(structure(bars, levels(), flat(3, 5), 1), { events: [], trend: 'none' });
});

test('no break: a wick through the swing high with the close back inside', () => {
  const bars = rows([...quiet(), [7, 12, 6, 9.5]]);
  assert.deepEqual(structure(bars, levels(), flat(3, 5), 1).events, []);
});

test('no break: a close exactly at the swing low', () => {
  const bars = rows([...quiet(), [7, 8, 3, 5]]);
  assert.deepEqual(structure(bars, levels(), flat(3, 5), 1).events, []);
});

test('no break: a wick under the swing low with the close back inside', () => {
  const bars = rows([...quiet(), [7, 8, 3, 5.5]]);
  assert.deepEqual(structure(bars, levels(), flat(3, 5), 1).events, []);
});

test('break of structure down: a close under the swing low with no trend yet', () => {
  const bars = rows([...quiet(), [7, 8, 3, 4]]);
  const { events, trend } = structure(bars, levels(), flat(3, 5), 1);
  assert.deepEqual(events.map((e) => [e.kind, e.dir, e.level]), [['bos', 'down', 5]]);
  assert.equal(trend, 'down');
});

test('each swing breaks only once', () => {
  const bars = rows([...quiet(), [7, 12, 6, 11], [11, 13, 10, 12]]);
  assert.equal(structure(bars, levels(), flat(4, 5), 1).events.length, 1);
});

test('a swing is not a level until the bar after it is known', () => {
  const bars = rows([[7, 10, 5, 7], [7, 12, 6, 11], [11, 13, 10, 12]]);
  // Known from bar 1: bar 1 itself cannot break it, bar 2 can.
  const { events } = structure(bars, levels(), flat(3, 5), 1);
  assert.deepEqual(events.map((e) => e.index), [2]);
});

// An up trend: two breaks up, then a new swing low appears and a close under it changes the character.
const trendBars = (last = [11, 11.2, 7, 7.5]) => rows([
  [7, 10, 5, 7], [7, 8, 6, 7], [7, 12, 6, 11], // bar 2 breaks 10
  [11, 12, 9, 10], [10, 11, 8, 9], [9, 11.5, 8.5, 10], // swing low 8 on bar 4, known after bar 5
  last,
]);
const trendSwings = () => [...levels(), swing('low', 4, 8, 5)];

test('change of character: a close under the latest swing low after an up trend, with displacement', () => {
  const { events, trend } = structure(trendBars([10, 10.2, 7, 7.5]), trendSwings(), flat(7, 2), 1);
  assert.deepEqual(events.map((e) => [e.kind, e.dir, e.level, e.swing, e.displacement]), [
    ['bos', 'up', 10, 0, true],
    ['choch', 'down', 8, 4, true],
  ]);
  assert.equal(trend, 'down');
});

test('change of character: without displacement when the breaking body is small', () => {
  const { events } = structure(trendBars([8.2, 8.3, 7, 7.9]), trendSwings(), flat(7, 2), 1);
  assert.deepEqual(events.map((e) => [e.kind, e.displacement]), [['bos', true], ['choch', false]]);
});

test('change of character: a close exactly at the swing low is not a break', () => {
  const { events, trend } = structure(trendBars([10, 10.2, 7, 8]), trendSwings(), flat(7, 2), 1);
  assert.deepEqual(events.map((e) => e.kind), ['bos']);
  assert.equal(trend, 'up');
});

test('change of character: a wick under the swing low with the close back inside is not a break', () => {
  const { events } = structure(trendBars([9, 9.5, 7, 8.5]), trendSwings(), flat(7, 2), 1);
  assert.deepEqual(events.map((e) => e.kind), ['bos']);
});

test('break with the trend is a break of structure; a second break the other way is a change of character', () => {
  const bars = rows([...quiet(), [7, 8, 3, 4], [4, 12, 4, 11]]);
  const { events } = structure(bars, levels(), flat(4, 5), 1);
  assert.deepEqual(events.map((e) => [e.kind, e.dir]), [['bos', 'down'], ['choch', 'up']]);
});

test('displacement: the body must be in the direction of the break', () => {
  // A close above the high from a gap up with a falling body is a break, but not a displacement.
  const bars = rows([...quiet(), [20, 21, 10.5, 11]]);
  const { events } = structure(bars, levels(), flat(3, 1), 1);
  assert.equal(events[0].displacement, false);
});

test('displacement: the body must be at least the size of the bar before, in average true ranges', () => {
  const bars = rows([...quiet(), [9.5, 12, 9, 11]]);
  assert.equal(structure(bars, levels(), flat(3, 1.5), 1).events[0].displacement, true); // body 1.5, size 1.5
  assert.equal(structure(bars, levels(), flat(3, 1.51), 1).events[0].displacement, false);
});

test('displacement: a bad open is replaced by the previous close when the body is measured', () => {
  const bars = [...rows(quiet()), bar(2, 1, 12, 6, 11, { open_ok: false })];
  // The previous close is 7, so the body is 4; the bad open 1 would have made it 10.
  assert.equal(structure(bars, levels(), flat(3, 5), 1).events[0].displacement, false);
  assert.equal(structure(bars, levels(), flat(3, 4), 1).events[0].displacement, true);
});

test('displacement: false when the average true range is not known yet', () => {
  const bars = rows([...quiet(), [7, 12, 6, 11]]);
  assert.equal(structure(bars, levels(), [NaN, NaN, NaN], 1).events[0].displacement, false);
  assert.equal(structure(bars, levels(), [0, 0, 0], 1).events[0].displacement, false);
});

test('structure: no swings, no events', () => {
  assert.deepEqual(structure(rows(quiet()), [], flat(2, 1), 1), { events: [], trend: 'none' });
});

test('structure: a break on the very first bar cannot happen, there is no swing known yet', () => {
  assert.deepEqual(structure(rows([[7, 12, 6, 11]]), [swing('high', 0, 10, 0)], [NaN], 1).events, []);
});
