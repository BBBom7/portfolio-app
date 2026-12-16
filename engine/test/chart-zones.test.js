// Price zones: dealing range, optimal entry, order blocks, breakers, fair value gaps. Made-up bars and prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dealingRange, optimalEntry, orderBlocks, fairValueGaps } from '../chart/zones.js';
import { assertClose } from './helpers.js';
import { bar, flat, swing } from './chart-helpers.js';

/** Bars from [open, high, low, close] rows. @param {number[][]} rows */
const rows = (rows) => rows.map(([o, h, l, c], i) => bar(i, o, h, l, c));

// ---- fair value gaps (average true range 2, minimum 0.5 of it = 1) ----

const up3 = (/** @type {number[][]} */ rest = []) => rows([[9, 10, 8, 9.5], [10, 12, 9.5, 11.5], [11.5, 13, 11, 12.5], ...rest]);

test('gap up: the third low above the first high, between them, known at the third bar', () => {
  const gaps = fairValueGaps(up3(), flat(3, 2), 0.5);
  assert.deepEqual(gaps, [{ kind: 'fvg', dir: 'up', top: 11, bottom: 10, index: 1, known_from: 2, revisited_at: null, filled_at: null }]);
});

test('gap up: revisited by the first later low under the top, filled by the first later low at the bottom', () => {
  const gaps = fairValueGaps(up3([[12.5, 13, 11.5, 12.8], [12.8, 13, 10.5, 11], [11, 11.5, 10.2, 11], [11, 11, 10, 10.5]]), flat(7, 2), 0.5);
  assert.equal(gaps[0].revisited_at, 4);
  assert.equal(gaps[0].filled_at, 6);
});

test('gap up: a later low exactly at the top does not yet revisit it', () => {
  const gaps = fairValueGaps(up3([[12.5, 13, 11, 12.8]]), flat(4, 2), 0.5);
  assert.equal(gaps[0].revisited_at, null);
});

test('no gap: the third low exactly equal to the first high', () => {
  const bars = rows([[9, 10, 8, 9.5], [10, 12, 9.5, 11.5], [11.5, 13, 10, 12.5]]);
  assert.deepEqual(fairValueGaps(bars, flat(3, 2), 0.5), []);
});

test('no gap: a gap smaller than the minimum in average true ranges', () => {
  const bars = rows([[9, 10, 8, 9.5], [10, 12, 9.5, 11.5], [11.5, 13, 10.5, 12.5]]);
  assert.deepEqual(fairValueGaps(bars, flat(3, 2), 0.5), []); // 0.5 gap, minimum 1
});

test('gap up: a gap exactly the minimum size still counts', () => {
  assert.equal(fairValueGaps(up3(), flat(3, 2), 0.5).length, 1); // 1 gap, minimum 1
});

test('gap down: the third high under the first low, between them, with highs for revisit and fill', () => {
  const bars = rows([[21, 22, 20, 20.5], [20, 20.5, 18, 18.5], [18.5, 19, 17, 17.5], [17.5, 19.5, 17, 19], [19, 20.5, 18.5, 20]]);
  const gaps = fairValueGaps(bars, flat(5, 2), 0.5);
  assert.deepEqual(gaps, [{ kind: 'fvg', dir: 'down', top: 20, bottom: 19, index: 1, known_from: 2, revisited_at: 3, filled_at: 4 }]);
});

test('no gap down: the third high exactly at the first low, or a gap that is too small', () => {
  const equal = rows([[21, 22, 20, 20.5], [20, 20.5, 18, 18.5], [18.5, 20, 17, 17.5]]);
  const small = rows([[21, 22, 20, 20.5], [20, 20.5, 18, 18.5], [18.5, 19.5, 17, 17.5]]);
  assert.deepEqual(fairValueGaps(equal, flat(3, 2), 0.5), []);
  assert.deepEqual(fairValueGaps(small, flat(3, 2), 0.5), []);
});

test('no gap: an unknown or zero average true range on the middle candle', () => {
  assert.deepEqual(fairValueGaps(up3(), flat(3, NaN), 0.5), []);
  assert.deepEqual(fairValueGaps(up3(), flat(3, 0), 0.5), []);
});

// ---- order blocks and breakers (average true range 2, displacement 1: a body of 2 or more) ----

// Bar 1 is the last down candle before the big up candle on bar 3.
const obBars = (/** @type {number} */ close3, /** @type {number[][]} */ rest = []) => rows([
  [10, 11, 9, 10.5], [10.5, 10.8, 9.5, 9.8], [9.8, 10.5, 9.7, 10.2], [10.2, 13, 10.1, close3], ...rest,
]);

test('order block: the last down candle before an up displacement candle, known at that candle', () => {
  const blocks = orderBlocks(obBars(12.5), flat(4, 2), 1, 10);
  assert.deepEqual(blocks, [{ kind: 'order_block', dir: 'up', top: 10.8, bottom: 9.5, index: 1, known_from: 3, revisited_at: null, filled_at: null }]);
});

test('order block: the body must be the displacement size, a body just under it is no block', () => {
  assert.deepEqual(orderBlocks(obBars(12.1), flat(4, 2), 1, 10), []); // body 1.9
  assert.equal(orderBlocks(obBars(12.2), flat(4, 2), 1, 10).length, 1); // body 2
});

test('order block: mitigated by the first later bar whose low reaches its top', () => {
  const blocks = orderBlocks(obBars(12.5, [[12.5, 13, 11.5, 12.8], [12.8, 13, 10.8, 11]]), flat(6, 2), 1, 10);
  assert.equal(blocks[0].revisited_at, 5);
});

test('order block: not mitigated while later lows stay above its top', () => {
  const blocks = orderBlocks(obBars(12.5, [[12.5, 13, 10.9, 12.8]]), flat(5, 2), 1, 10);
  assert.equal(blocks[0].revisited_at, null);
});

test('order block: a down candle further back than the lookback is not used', () => {
  assert.deepEqual(orderBlocks(obBars(12.5), flat(4, 2), 1, 1), []);
  assert.equal(orderBlocks(obBars(12.5), flat(4, 2), 1, 2).length, 1);
});

test('order block: an up displacement with only up candles before it has no block', () => {
  const bars = rows([[10, 11, 9, 10.5], [10.5, 11, 10, 10.8], [10.8, 14, 10.7, 13.5]]);
  assert.deepEqual(orderBlocks(bars, flat(3, 2), 1, 10), []);
});

test('order block: two displacement candles in a row share one block', () => {
  const bars = obBars(12.5, [[12.5, 16, 12.4, 15.5]]);
  assert.equal(orderBlocks(bars, flat(5, 2), 1, 10).length, 1);
});

test('order block: nothing when the average true range is not known', () => {
  assert.deepEqual(orderBlocks(obBars(12.5), flat(4, NaN), 1, 10), []);
});

test('order block: a displacement body is measured from the previous close when the open is bad', () => {
  const bars = obBars(12.5);
  bars[3] = { ...bars[3], o: 1, c: 10.8, open_ok: false }; // body from the previous close 10.2 is 0.6
  assert.deepEqual(orderBlocks(bars, flat(4, 2), 1, 10), []);
});

// An up candle on bar 1, then a big down candle on bar 2: a down block of 10.2 to 11.
const downBars = (/** @type {number} */ close5, /** @type {number[][]} */ rest = []) => rows([
  [10, 10.5, 9.8, 10.4], [10.4, 11, 10.2, 10.8], [10.8, 10.9, 8, 8.3], [8.3, 9, 8.2, 8.8], [8.8, 10.3, 8.7, 9.5], [9.5, 11.5, 9.4, close5], ...rest,
]);

test('order block down: the last up candle before a down displacement, revisited by a high reaching its bottom', () => {
  const [block] = orderBlocks(downBars(10.9), flat(6, 2), 1, 10);
  assert.deepEqual(block, { kind: 'order_block', dir: 'down', top: 11, bottom: 10.2, index: 1, known_from: 2, revisited_at: 4, filled_at: null });
});

test('breaker: a down block that a later close breaks above becomes an up breaker, known at that close', () => {
  const bars = downBars(11.2, [[11.2, 11.4, 10.9, 11.3]]);
  const found = orderBlocks(bars, flat(7, 2), 1, 10);
  assert.deepEqual(found.map((z) => [z.kind, z.dir, z.known_from]), [['order_block', 'down', 2], ['breaker', 'up', 5]]);
  assert.deepEqual(found[1], { kind: 'breaker', dir: 'up', top: 11, bottom: 10.2, index: 1, known_from: 5, revisited_at: 6, filled_at: null });
});

test('no breaker: a close exactly at the top of the down block', () => {
  const found = orderBlocks(downBars(11), flat(6, 2), 1, 10);
  assert.deepEqual(found.map((z) => z.kind), ['order_block']);
});

test('breaker: not revisited while later lows stay above its top', () => {
  const found = orderBlocks(downBars(11.2, [[11.2, 12, 11.1, 11.9]]), flat(7, 2), 1, 10);
  assert.equal(found[1].revisited_at, null);
});

// ---- dealing range ----

const closeAt = (/** @type {number} */ c, n = 8) => Array.from({ length: n }, (_, i) => bar(i, c, c + 1, c - 1, c));
const rangeSwings = () => [swing('low', 1, 10, 3), swing('high', 2, 20, 4)];

test('dealing range: the latest known swing low and high, with the last close as a position in it', () => {
  const r = dealingRange(closeAt(12), rangeSwings());
  assertClose(r, { low: 10, high: 20, mid: 15, position: 0.2, half: 'discount', known_from: 4 });
});

test('dealing range: a close exactly at the midpoint counts as premium, above it too', () => {
  assert.equal(dealingRange(closeAt(15), rangeSwings())?.half, 'premium');
  assert.equal(dealingRange(closeAt(14.99), rangeSwings())?.half, 'discount');
});

test('dealing range: the position can fall outside 0 to 1', () => {
  assertClose(dealingRange(closeAt(25), rangeSwings())?.position, 1.5);
  assertClose(dealingRange(closeAt(5), rangeSwings())?.position, -0.5);
});

test('dealing range: the latest of several swings is used', () => {
  const sw = [swing('low', 0, 4, 2), swing('high', 1, 30, 3), ...rangeSwings()];
  const r = dealingRange(closeAt(12), sw);
  assert.deepEqual([r?.low, r?.high], [10, 20]);
});

test('dealing range: none without a swing high, without a swing low, or with a high under the low', () => {
  assert.equal(dealingRange(closeAt(12), [swing('low', 1, 10, 3)]), null);
  assert.equal(dealingRange(closeAt(12), [swing('high', 1, 20, 3)]), null);
  assert.equal(dealingRange(closeAt(12), [swing('low', 1, 10, 3), swing('high', 2, 10, 4)]), null);
  assert.equal(dealingRange(closeAt(12), [swing('low', 1, 10, 3), swing('high', 2, 9, 4)]), null);
});

test('dealing range: a swing not yet known at the last bar is ignored', () => {
  assert.equal(dealingRange(closeAt(12, 5), [swing('low', 1, 10, 3), swing('high', 2, 20, 5)]), null);
});

// ---- optimal trade entry ----

test('optimal entry: from 62% to 79% back down the latest up leg, known when both swings are', () => {
  const sw = [swing('low', 2, 10, 5), swing('high', 5, 20, 8)];
  const z = optimalEntry(closeAt(15, 10), sw, 0.62, 0.79);
  assertClose(z, { kind: 'ote', dir: 'up', top: 13.8, bottom: 12.1, index: 5, known_from: 8, revisited_at: null, filled_at: null });
});

test('optimal entry: still valid when a close sits exactly on the leg low', () => {
  const bars = closeAt(15, 10);
  bars[7] = bar(7, 10, 11, 9, 10);
  assert.notEqual(optimalEntry(bars, [swing('low', 2, 10, 5), swing('high', 5, 20, 8)], 0.62, 0.79), null);
});

test('optimal entry: gone once a close falls below the leg low', () => {
  const bars = closeAt(15, 10);
  bars[7] = bar(7, 10, 11, 9, 9.9);
  assert.equal(optimalEntry(bars, [swing('low', 2, 10, 5), swing('high', 5, 20, 8)], 0.62, 0.79), null);
});

test('optimal entry: a close under the low before the high formed does not end the leg', () => {
  const bars = closeAt(15, 10);
  bars[3] = bar(3, 10, 11, 9, 9.9);
  assert.notEqual(optimalEntry(bars, [swing('low', 2, 10, 5), swing('high', 5, 20, 8)], 0.62, 0.79), null);
});

test('optimal entry: none without a high, without a low before the high, or with a high under that low', () => {
  const bars = closeAt(15, 10);
  assert.equal(optimalEntry(bars, [swing('low', 2, 10, 5)], 0.62, 0.79), null);
  assert.equal(optimalEntry(bars, [swing('high', 2, 20, 5), swing('low', 5, 10, 8)], 0.62, 0.79), null);
  assert.equal(optimalEntry(bars, [swing('low', 2, 20, 5), swing('high', 5, 20, 8)], 0.62, 0.79), null);
});

test('optimal entry: a high not yet known at the last bar gives no zone', () => {
  assert.equal(optimalEntry(closeAt(15, 7), [swing('low', 2, 10, 5), swing('high', 5, 20, 8)], 0.62, 0.79), null);
});
