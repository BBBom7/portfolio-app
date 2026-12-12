// The parts of the views that decide something without drawing: when a pulled sheet closes, how a gap is worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../js/views/sheet.js';
import { gapText, barScale } from '../js/views/bars.js';
import { extraLine, noExtraReason, stepsLine } from '../js/views/gauge.js';
import { sizedAgain } from '../js/views/tickets.js';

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

const DIP = { t1: 10, t2: 15, t3: 22, set_by: '1m', set_drop: 15.7, level: 2 };

test('the line under a dip\'s steps says the drop, its period and where the next level starts', () => {
  assert.equal(stepsLine(/** @type {any} */ (DIP)), 'Down 15.7% over a month. Next level, Exceptional, at 22%.');
  assert.equal(stepsLine(/** @type {any} */ ({ ...DIP, level: 1, set_drop: 10 })), 'Down 10% over a month. Next level, Very good, at 15%.');
  assert.equal(stepsLine(/** @type {any} */ ({ ...DIP, set_by: '3m', set_drop: 24.26, level: 2 })), 'Down 24.3% over three months. Next level, Exceptional, at 33%.');
  assert.equal(stepsLine(/** @type {any} */ ({ ...DIP, level: 3, set_drop: 31 })), 'Down 31% over a month. The deepest level.');
});

test('an order sized again at IBKR\'s price says the new order, its cost and the order it replaces', () => {
  const planned = { shares: 2, limit: 215.05, cost: 430.1 };
  assert.deepEqual(sizedAgain({ shares: 1, limit: 217.4, cost: 217.4 }, planned, true),
    { lead: 'Sized again: ', order: '1 share at 217.40', rest: ', $217.40, in place of 2 at 215.05. The month\u2019s total stays within the budget.' });
  assert.deepEqual(sizedAgain({ shares: 3, limit: 140, cost: 420 }, planned, true),
    { lead: 'Sized again: ', order: '3 shares at 140.00', rest: ', $420.00, in place of 2 at 215.05. The month\u2019s total stays within the budget.' });
  // the budget sentence is said only when the engine's total says so
  assert.equal(sizedAgain({ shares: 1, limit: 217.4, cost: 217.4 }, planned, false)?.rest, ', $217.40, in place of 2 at 215.05.');
  // a fund that was not on the planned list replaces nothing
  assert.equal(sizedAgain({ shares: 1, limit: 217.4, cost: 217.4 }, null, true)?.rest, ', $217.40. The month\u2019s total stays within the budget.');
  // the same order as planned is not "sized again", and neither is nothing to buy
  assert.equal(sizedAgain({ shares: 2, limit: 215.05, cost: 430.1 }, planned, true), null);
  assert.equal(sizedAgain({ shares: 0, limit: 500, cost: 0 }, planned, true), null);
});
