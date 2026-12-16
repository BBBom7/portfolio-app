// Divergence between two series, the pair passed in. Made-up bars and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { divergences } from '../chart/divergence.js';
import { bar } from './chart-helpers.js';

/**
 * A series from [day, low, high] rows; open and close sit in the middle.
 * @param {number[][]} rows
 */
const series = (rows) => rows.map(([d, l, h]) => bar(d, (l + h) / 2, h, l, (l + h) / 2));
/** Lows by day with a flat high of 20. @param {number[]} lows @param {number[]} [days] */
const lows = (lows, days = lows.map((_, i) => i)) => series(lows.map((l, i) => [days[i], l, 20]));
/** Highs by day with a flat low of 5. @param {number[]} highs */
const highs = (highs) => series(highs.map((h, i) => [i, 5, h]));

test('up divergence: the first series makes a lower low and the second does not', () => {
  assert.deepEqual(divergences(lows([10, 10, 10, 9]), lows([10, 10, 10, 10]), 3), [
    { dir: 'up', leader: 'a', date: '2027-01-07', known_from: 3 },
  ]);
});

test('up divergence: the mirror, the second series makes the lower low', () => {
  assert.deepEqual(divergences(lows([10, 10, 10, 10]), lows([10, 10, 10, 9]), 3), [
    { dir: 'up', leader: 'b', date: '2027-01-07', known_from: 3 },
  ]);
});

test('no divergence: both series make a lower low', () => {
  assert.deepEqual(divergences(lows([10, 10, 10, 9]), lows([10, 10, 10, 8]), 3), []);
});

test('no divergence: a low equal to the lowest of the bars before is not a lower low', () => {
  assert.deepEqual(divergences(lows([10, 10, 10, 10]), lows([10, 10, 10, 10]), 3), []);
  assert.deepEqual(divergences(lows([10, 10, 10, 10]), lows([10, 10, 10, 9]).map((b, i) => (i === 3 ? { ...b, l: 10 } : b)), 3), []);
});

test('down divergence: the first series makes a higher high and the second does not', () => {
  assert.deepEqual(divergences(highs([20, 20, 20, 21]), highs([20, 20, 20, 20]), 3), [
    { dir: 'down', leader: 'a', date: '2027-01-07', known_from: 3 },
  ]);
});

test('down divergence: the mirror, the second series makes the higher high', () => {
  assert.deepEqual(divergences(highs([20, 20, 20, 20]), highs([20, 20, 20, 21]), 3)[0].leader, 'b');
});

test('no divergence: both series make a higher high', () => {
  assert.deepEqual(divergences(highs([20, 20, 20, 21]), highs([20, 20, 20, 22]), 3), []);
});

test('dates present in only one series are skipped', () => {
  // The first series has a very low bar on day 1 that the second lacks; it must not count in the window.
  const a = lows([10, 1, 10, 10, 9]);
  const b = lows([10, 10, 10, 9.5, 10].filter((_, i) => i !== 1), [0, 2, 3, 4]).concat(lows([0.5], [9]));
  b[3] = { ...b[3], l: 10 };
  assert.deepEqual(divergences(a, b, 3), [{ dir: 'up', leader: 'a', date: '2027-01-08', known_from: 4 }]);
});

test('fewer common dates than the window gives nothing', () => {
  assert.deepEqual(divergences(lows([10, 10, 9]), lows([10, 10, 10]), 3), []);
  assert.deepEqual(divergences([], [], 3), []);
});
