// The parts of the views that decide something without drawing: when a pulled sheet closes, how a gap is worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../js/views/sheet.js';
import { gapText, barScale } from '../js/views/bars.js';
import { extraLine, noExtraReason } from '../js/views/gauge.js';

test('a sheet let go closes when it is more than 30% of the way down, or flicked down, and otherwise goes back', () => {
  assert.equal(settle({ dy: 0, vy: 0, height: 600 }), 'stay');
  assert.equal(settle({ dy: 180, vy: 0, height: 600 }), 'stay');     // exactly 30% is not more than 30%
  assert.equal(settle({ dy: 181, vy: 0, height: 600 }), 'close');
  assert.equal(settle({ dy: 60, vy: 0.6, height: 600 }), 'close');   // a flick
  assert.equal(settle({ dy: 60, vy: 0.4, height: 600 }), 'stay');    // too slow to be one
  assert.equal(settle({ dy: 20, vy: 3, height: 600 }), 'stay');      // a twitch, not a pull
  assert.equal(settle({ dy: 60, vy: -2, height: 600 }), 'stay');     // moving back up
});

test('a gap is said in whole dollars, under or over the target; within 50 cents it is on target', () => {
  assert.equal(gapText(215.4), '$215 under target');
  assert.equal(gapText(-288.2), '$288 over target');
  assert.equal(gapText(0.49), 'On target');
  assert.equal(gapText(-0.49), 'On target');
  assert.equal(gapText(null), '');
  assert.equal(gapText(Number.NaN), '');
});

test('the bars in one list share a scale a little past the largest weight or target', () => {
  assert.ok(Math.abs(barScale([{ weight: 45, target: 40 }, { weight: 5, target: 10 }]) - 49.5) < 1e-9);
  assert.equal(barScale([]), 0);
});

test('a dip says the most extra it suggests, or that it suggests none', () => {
  assert.equal(extraLine(/** @type {any} */ ({ no_extra: false, range_high: 750 })), 'Extra up to $750');
  assert.equal(extraLine(/** @type {any} */ ({ no_extra: true, range_high: 0, capped: true, cap_usd: 120, weight: 19 })), 'No extra: near twice its target');
});

test('why a dip suggests no extra: near twice its target, nothing owned yet, or an amount too small', () => {
  assert.equal(noExtraReason({ capped: true, cap_usd: 120, weight: 19, base_high: 750 }), 'near twice its target');
  assert.equal(noExtraReason({ capped: true, cap_usd: 0, weight: 0, base_high: 750 }), 'nothing is owned yet');
  assert.equal(noExtraReason({ capped: false, cap_usd: null, weight: 5, base_high: 140 }), 'the amount is too small');
});
