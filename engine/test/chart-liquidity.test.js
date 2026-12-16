// Sell-side liquidity: prior lows, equal lows, sweeps. Made-up bars and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { priorLows, equalLows, sweeps } from '../chart/liquidity.js';
import { bar, lowClose, swing, flat } from './chart-helpers.js';

/**
 * Three quiet bars with a swing low of 10 on bar 1 (known after bar 2), then the bars given.
 * @param {import('./chart-helpers.js').Bar[]} after
 */
const withLevelAt10 = (after) => {
  const bars = [bar(0, 12, 13, 11, 12), bar(1, 11, 12, 10, 11), bar(2, 11, 12, 10.5, 11.5), ...after];
  return { bars, sw: [swing('low', 1, 10, 2), swing('high', 0, 13, 2)] };
};

test('prior lows: only swing lows, each with the first later bar that trades below it', () => {
  const { bars, sw } = withLevelAt10([lowClose(3, 10.5, 11), lowClose(4, 9.5, 10.5)]);
  assert.deepEqual(priorLows(bars, sw), [{ kind: 'low', price: 10, index: 1, known_from: 2, taken_at: 4 }]);
});

test('prior lows: a low that is never traded below stays untaken', () => {
  const { bars, sw } = withLevelAt10([lowClose(3, 10.5, 11)]);
  assert.equal(priorLows(bars, sw)[0].taken_at, null);
});

test('not taken: a bar whose low is exactly the level', () => {
  const { bars, sw } = withLevelAt10([lowClose(3, 10, 11)]);
  const lows = priorLows(bars, sw);
  assert.equal(lows[0].taken_at, null);
  assert.deepEqual(sweeps(bars, lows), []);
});

test('sweep: a bar trades under a known low and closes back above it', () => {
  const { bars, sw } = withLevelAt10([lowClose(3, 9.5, 10.5)]);
  const lows = priorLows(bars, sw);
  assert.deepEqual(sweeps(bars, lows), [{ level: lows[0], index: 3, known_from: 3 }]);
});

test('no sweep: a bar trades under the low and closes under it too, the level is just taken', () => {
  const { bars, sw } = withLevelAt10([lowClose(3, 9.5, 9.8)]);
  const lows = priorLows(bars, sw);
  assert.equal(lows[0].taken_at, 3);
  assert.deepEqual(sweeps(bars, lows), []);
});

test('no sweep: a bar trades under the low and closes exactly on it', () => {
  const { bars, sw } = withLevelAt10([lowClose(3, 9.5, 10)]);
  assert.deepEqual(sweeps(bars, priorLows(bars, sw)), []);
});

test('sweep: only the first bar under the level counts, a later recovery is not a second sweep', () => {
  const { bars, sw } = withLevelAt10([lowClose(3, 9.5, 9.8), lowClose(4, 9.0, 10.5)]);
  assert.deepEqual(sweeps(bars, priorLows(bars, sw)), []);
});

// Equal lows: a pair of swing lows 10 and 10.2 with a tolerance of 0.25 average true ranges of 1.
const pairBars = (/** @type {number[]} */ lows) => lows.map((l, i) => bar(i, l + 1, l + 2, l, l + 1));
const pairLows = (y = 10.2) => [swing('low', 1, 10, 2), swing('low', 5, y, 6)];

test('equal lows: two swing lows within the tolerance make a pool at the lower price', () => {
  const bars = pairBars([12, 10, 11, 11.5, 11, 10.2, 11, 9.9, 11]);
  const lows = priorLows(bars, pairLows());
  const pools = equalLows(bars, lows, flat(9, 1), 0.25);
  assert.deepEqual(pools, [{ kind: 'equal_lows', price: 10, index: 5, known_from: 6, taken_at: 7 }]);
});

test('equal lows: two swing lows further apart than the tolerance make no pool', () => {
  const bars = pairBars([12, 10, 11, 11.5, 11, 10.3, 11, 9.9, 11]);
  const lows = priorLows(bars, pairLows(10.3));
  assert.deepEqual(equalLows(bars, lows, flat(9, 1), 0.25), []);
});

test('equal lows: a gap exactly at the tolerance still counts', () => {
  const bars = pairBars([12, 10, 11, 11.5, 11, 10.5, 11, 12, 11]);
  const lows = priorLows(bars, pairLows(10.5));
  assert.equal(equalLows(bars, lows, flat(9, 2), 0.25).length, 1);
});

test('equal lows: no pool when the earlier low was taken before the later one formed', () => {
  const bars = pairBars([12, 10, 11, 9.8, 11, 10.2, 11, 12, 11]);
  const lows = priorLows(bars, pairLows());
  assert.equal(lows[0].taken_at, 3);
  assert.deepEqual(equalLows(bars, lows, flat(9, 1), 0.25), []);
});

test('equal lows: no pool when the average true range is not known', () => {
  const bars = pairBars([12, 10, 11, 11.5, 11, 10.2, 11, 12, 11]);
  const lows = priorLows(bars, pairLows());
  assert.deepEqual(equalLows(bars, lows, flat(9, NaN), 0.25), []);
  assert.deepEqual(equalLows(bars, lows, flat(9, 0), 0.25), []);
});

test('equal lows: a later low that is lower has taken the earlier one, so there is no pool', () => {
  const bars = pairBars([12, 10.2, 11, 11.5, 11, 10, 11, 12, 11]);
  const lows = priorLows(bars, [swing('low', 1, 10.2, 2), swing('low', 5, 10, 6)]);
  assert.equal(lows[0].taken_at, 5);
  assert.deepEqual(equalLows(bars, lows, flat(9, 1), 0.25), []);
});

test('sweep: an equal-lows pool is swept the same way, and sweeps come in bar order', () => {
  const bars = pairBars([12, 10, 11, 11.5, 11, 10.2, 11, 9.9, 11]);
  bars[7] = lowClose(7, 9.9, 10.5);
  const lows = priorLows(bars, pairLows());
  const pools = equalLows(bars, lows, flat(9, 1), 0.25);
  const found = sweeps(bars, [...pools, ...lows]);
  assert.equal(found.length, 3);
  assert.deepEqual(found.map((s) => s.index), [7, 7, 7]);
  // Two levels taken at different bars come back in bar order, whatever order they were given in.
  const later = [{ ...lows[0], taken_at: 8 }, { ...lows[1], taken_at: 7 }];
  bars[8] = lowClose(8, 9, 11);
  assert.deepEqual(sweeps(bars, later).map((s) => s.index), [7, 8]);
});
