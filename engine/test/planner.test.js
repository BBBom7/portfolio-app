// The investment planner: a value, a monthly amount or a time to a goal. Made-up amounts; expected values come from
// the closed-form annuity formulas, never from the code under test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planner, valueAfter, monthlyFor, monthsTo, MOST_MONTHS } from '../planner.js';
import { projection } from '../projection.js';
import { assertClose } from './helpers.js';

/** @import { PlanInput } from '../types.js' */

/** The value of a level monthly amount after n months. @param {number} start @param {number} monthly @param {number} rate yearly percent @param {number} n */
function closed(start, monthly, rate, n) {
  const q = 1 + rate / 1200;
  return rate === 0 ? start + monthly * n : start * q ** n + monthly * (q ** n - 1) / (q - 1);
}

/** @param {Partial<PlanInput>} o @returns {PlanInput} */
const plan = (o) => ({ find: 'value', start: 10000, put: 9000, monthly: 500, years: 20, rate: 7, step: 0, goal: 500000, ...o });

test('planner: a value after some months is the annuity formula, the monthly amount added at each month\'s end', () => {
  for (const [start, monthly, rate, n] of [[10000, 500, 7, 240], [0, 1000, 12, 1], [5000, 0, 5, 36], [2000, 100, 0, 24]]) {
    assertClose(valueAfter({ start, monthly, rate, step: 0 }, n), closed(start, monthly, rate, n), `${start} ${monthly} ${rate} ${n}`);
  }
  assert.equal(valueAfter({ start: 10000, monthly: 500, rate: 7, step: 0 }, 0), 10000);
});

test('planner: the yearly raise lifts the monthly amount at the start of each year after the first', () => {
  assertClose(valueAfter({ start: 0, monthly: 1000, rate: 0, step: 10 }, 36), 12000 + 13200 + 14520);
  assertClose(valueAfter({ start: 0, monthly: 1000, rate: 0, step: 10 }, 13), 12000 + 1100);
});

test('planner: "value" gives the projection\'s own figures for every choice the two share', () => {
  const summary = /** @type {any} */ ([{ total: 10000, invested: 9000 }]), action = /** @type {any} */ ([{ state: 'done', amount_usd: 500, monthly_usd: 500 }]);
  for (const years of [10, 20, 30]) for (const step of [0, 3, 5]) for (const rate of [5, 7, 10]) {
    const rows = projection(summary, action, { proj_years: years, proj_step: step, proj_rate: rate });
    const p = planner(plan({ years, step, rate }));
    assert.deepEqual(p.rows, rows);
    assert.deepEqual([p.answer, p.low, p.high], [rows[years].mid, rows[years].low, rows[years].high]);
    assertClose(p.put_in, rows[years].put_in);
  }
});

test('planner: "monthly" is the smallest whole-dollar amount that reaches the goal in the years given', () => {
  // by hand: 10,000 grows to 40,387.39 in 20 years at 7%; $1 a month to 520.9267; (500,000 - 40,387.39) / 520.9267 = 882.30
  const p = planner(plan({ find: 'monthly' }));
  assert.equal(p.answer, 883);
  assert.ok(closed(10000, 883, 7, 240) >= 500000);
  assert.ok(closed(10000, 882, 7, 240) < 500000);
  assert.equal(p.rows[20].monthly, 883);
  assert.equal(p.put_in, 9000 + 883 * 240);
  // a lower return needs more a month, a higher one less
  assert.equal(p.low, monthlyFor({ goal: 500000, start: 10000, rate: 4, step: 0 }, 240));
  assert.equal(p.high, monthlyFor({ goal: 500000, start: 10000, rate: 10, step: 0 }, 240));
  assert.ok(Number(p.low) > 883 && Number(p.high) < 883);
});

test('planner: an amount that reaches the goal exactly is not rounded up by a rounding error', () => {
  assert.equal(monthlyFor({ goal: closed(0, 250, 7, 120), start: 0, rate: 7, step: 0 }, 120), 250);
  assert.equal(monthlyFor({ goal: 24000, start: 0, rate: 0, step: 0 }, 24), 1000);
});

test('planner: with a raise, "monthly" is the first year\'s amount', () => {
  const m = Number(monthlyFor({ goal: 39720, start: 0, rate: 0, step: 10 }, 36));
  assert.equal(m, 1000);   // 12,000 + 13,200 + 14,520
});

test('planner: a goal the starting amount reaches by itself needs nothing a month', () => {
  assert.equal(monthlyFor({ goal: 20000, start: 10000, rate: 7, step: 0 }, 240), 0);
  const p = planner(plan({ find: 'monthly', goal: 20000 }));
  assert.equal(p.answer, 0);
  assert.equal(p.put_in, 9000);
});

test('planner: no monthly amount can reach a goal in no time', () => {
  assert.equal(monthlyFor({ goal: 20000, start: 10000, rate: 7, step: 0 }, 0), null);
});

test('planner: "years" is the first month the middle path reaches the goal', () => {
  const p = planner(plan({ find: 'years' })), n = Number(p.answer);
  assert.ok(closed(10000, 500, 7, n) >= 500000);
  assert.ok(closed(10000, 500, 7, n - 1) < 500000);
  assert.equal(p.months, n);
  assert.equal(p.put_in, 9000 + 500 * n);
  assert.equal(p.rows.length, Math.ceil(n / 12) + 1);
  assert.ok(Number(p.low) > n && Number(p.high) < n);
});

test('planner: a goal already reached takes no time, and one not reached in 50 years has no answer', () => {
  assert.equal(monthsTo({ goal: 10000, start: 10000, monthly: 0, rate: 7, step: 0 }), 0);
  assert.equal(monthsTo({ goal: 1e9, start: 0, monthly: 100, rate: 1, step: 0 }), null);
  const reached = planner(plan({ find: 'years', goal: 5000 }));
  assert.equal(reached.answer, 0);
  assert.equal(reached.rows.length, 2, 'the picture still has a year to draw');
  const never = planner(plan({ find: 'years', goal: 1e9, monthly: 0 }));
  assert.equal(never.answer, null);
  assert.equal(never.months, MOST_MONTHS);
  assert.equal(never.rows.length, 51);
  assert.equal(never.facts, null);
});

test('planner: the low path is never below no growth at all', () => {
  const p = planner(plan({ rate: 2 }));
  assertClose(Number(p.low), 10000 + 500 * 240);
  assert.equal(p.low_rate, 0);
  assert.equal(p.high_rate, 5);
});

test('planner: what it means: growth, today\'s money, income, a fall halfway and fees', () => {
  const p = planner(plan({})), end = closed(10000, 500, 7, 240), f = /** @type {NonNullable<typeof p.facts>} */ (p.facts);
  assertClose(f.growth, end - 129000);
  assertClose(f.growth_share, (end - 129000) / end * 100);
  assertClose(f.real, end / 1.025 ** 20);
  assertClose(f.income, end * 0.04 / 12);
  assertClose(f.crash_before, closed(10000, 500, 7, 120));
  assertClose(f.crash_after, closed(10000, 500, 7, 120) * 0.65);
  assert.equal(f.crash_year, 10);
  assertClose(f.fee_lost, end - closed(10000, 500, 5.15, 240));
  assertClose(Number(f.extra100), closed(0, 100, 7, 240));
});

test('planner: a start one year later costs value, or a larger amount each month', () => {
  const value = planner(plan({})).facts, want = closed(10000, 500, 7, 240) - (closed(10000, 0, 7, 240) + closed(0, 500, 7, 228));
  assertClose(Number(value?.delay), want);
  const monthly = planner(plan({ find: 'monthly' })), left = 500000 - closed(10000, 0, 7, 240);
  assert.equal(monthly.facts?.delay, Math.ceil(left / closed(0, 1, 7, 228)) - 883);
  // nothing to delay: no monthly amount, one year only, or a time to a goal
  assert.equal(planner(plan({ monthly: 0 })).facts?.delay, null);
  assert.equal(planner(plan({ find: 'monthly', goal: 20000 })).facts?.delay, null);
  assert.equal(planner(plan({ find: 'monthly', years: 1 })).facts?.delay, null);
  assert.equal(planner(plan({ find: 'years' })).facts?.delay, null);
});

test('planner: an empty plan has no growth share to divide by', () => {
  const p = planner(plan({ start: 0, put: 0, monthly: 0 }));
  assert.equal(p.answer, 0);
  assert.equal(p.facts?.growth_share, 0);
});
