// The projection and what it means. Made-up amounts; expected values come from the closed-form formulas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projection, projFacts } from '../projection.js';
import { assertClose } from './helpers.js';

/** @param {Partial<import('../types.js').Summary>} s */
const sum = (s) => [/** @type {import('../types.js').Summary} */ (s)];
/** @param {Partial<import('../types.js').Action>} a */
const act = (a) => [/** @type {import('../types.js').Action} */ (a)];

/**
 * Value after n years of monthly compounding with a level monthly amount: the standard annuity formula.
 * @param {number} start
 * @param {number} monthly
 * @param {number} rate yearly, as a fraction
 * @param {number} years
 */
function closedForm(start, monthly, rate, years) {
  const q = 1 + rate / 12, n = years * 12;
  return start * q ** n + monthly * (q ** n - 1) / (q - 1);
}

const base = () => projection(sum({ total: 10000, invested: 9000 }), act({ state: 'done', amount_usd: 500, monthly_usd: 500 }), {});

test('projection: twenty years by default, starting from today\'s value', () => {
  const rows = base();
  assert.equal(rows.length, 21);
  assert.deepEqual(rows[0], { year: 0, put_in: 9000, low: 10000, mid: 10000, high: 10000, real: 10000, monthly: 500, step: 0, years: 20 });
  assert.deepEqual(rows.map((r) => r.year), Array.from({ length: 21 }, (_, i) => i));
});

test('projection: grows at 4%, 7% and 10% a year, compounded monthly, with the monthly amount added each month', () => {
  const rows = base();
  for (const y of [1, 7, 20]) {
    assertClose(rows[y].low, closedForm(10000, 500, 0.04, y), `low year ${y}`);
    assertClose(rows[y].mid, closedForm(10000, 500, 0.07, y), `mid year ${y}`);
    assertClose(rows[y].high, closedForm(10000, 500, 0.10, y), `high year ${y}`);
  }
});

test('projection: "put in" adds twelve monthly amounts a year; "real" removes 2.5% inflation a year', () => {
  const rows = base();
  assert.equal(rows[1].put_in, 15000);
  assert.equal(rows[20].put_in, 9000 + 500 * 12 * 20);
  assertClose(rows[10].real, rows[10].mid / 1.025 ** 10);
});

test('projection: money still to invest this month is counted from the start, unless the month is done', () => {
  const due = projection(sum({ total: 10000, invested: 9000 }), act({ state: 'due', amount_usd: 500, monthly_usd: 500 }), {});
  assert.deepEqual([due[0].mid, due[0].put_in], [10500, 9500]);
  assert.deepEqual([base()[0].mid, base()[0].put_in], [10000, 9000]);
});

test('projection: the yearly step-up raises the monthly amount each year', () => {
  const rows = projection(sum({ total: 0, invested: 0 }), act({ state: 'done', monthly_usd: 1000 }), { proj_step: 5 });
  assert.equal(rows[0].step, 5);
  assertClose(rows[1].put_in, 12000);
  assertClose(rows[2].put_in, 12000 + 12600);
  assertClose(rows[3].put_in, 12000 + 12600 + 13230);
  // Year two at 7%: year one's value grows for a year while $1,050 a month is added.
  assertClose(rows[2].mid, closedForm(closedForm(0, 1000, 0.07, 1), 1050, 0.07, 1));
});

test('projection: only 10, 20 or 30 years and step-ups of 0, 3 or 5% are accepted; a typed monthly amount wins', () => {
  const run = (/** @type {import('../types.js').Params} */ p) => projection(sum({ total: 1000, invested: 1000 }), act({ state: 'done', monthly_usd: 500 }), p)[0];
  assert.deepEqual([run({ proj_years: 10 }).years, run({ proj_years: 30 }).years, run({ proj_years: 15 }).years, run({ proj_years: null }).years], [10, 30, 20, 20]);
  assert.deepEqual([run({ proj_step: 3 }).step, run({ proj_step: 5 }).step, run({ proj_step: 4 }).step, run({}).step], [3, 5, 0, 0]);
  assert.deepEqual([run({ proj_monthly: 750 }).monthly, run({ proj_monthly: '900' }).monthly, run({ proj_monthly: 0 }).monthly], [750, 900, 500]);
  assert.equal(projection(sum({ total: 1000, invested: 1000 }), act({ state: 'done', monthly_usd: 500 }), { proj_years: 30 }).length, 31);
});

test('projection: works from nothing', () => {
  const rows = projection([], [], null);
  assert.equal(rows.length, 21);
  assert.deepEqual(rows[20], { year: 20, put_in: 0, low: 0, mid: 0, high: 0, real: 0, monthly: 0, step: 0, years: 20 });
});

test('projection facts: growth, income, milestones, crash check, fee drag and the value of an extra $100 a month', () => {
  const rows = base();
  const [f] = projFacts(rows);
  const end = rows[20];
  assert.equal(f.years, 20);
  assert.deepEqual([f.end_mid, f.end_low, f.end_high, f.put_in, f.real, f.monthly], [end.mid, end.low, end.high, end.put_in, end.real, 500]);
  assertClose(f.growth, end.mid - end.put_in);
  assertClose(f.growth_share, (end.mid - end.put_in) / end.mid * 100);
  assertClose(f.income, end.mid * 0.04 / 12);
  // By the annuity formula the 7% path is about $93,700 after 9 years, $106,600 after 10, $232,000 after 17,
  // $250,500 after 18 and $300,900 after 20: it passes $100,000 in year 10 and $250,000 in year 18.
  /** @param {number} v */
  const firstYear = (v) => { for (let y = 0; y <= 20; y++) if (closedForm(10000, 500, 0.07, y) >= v) return y; return null; };
  assert.deepEqual([firstYear(1e5), firstYear(2.5e5), firstYear(5e5), firstYear(1e6)], [10, 18, null, null]);
  assert.deepEqual([f.m100k, f.m250k, f.m500k, f.m1m], [10, 18, null, null]);
  assert.equal(f.crash_year, 10);
  assert.deepEqual([f.crash_before, f.crash_after], [rows[10].mid, rows[10].mid * 0.65]);
  // Fee drag: the same plan at 7% against 7% − 1.85%.
  assertClose(f.fee_saved, closedForm(10000, 500, 0.07, 20) - closedForm(10000, 500, 0.07 - 0.0185, 20));
  assertClose(f.extra100, closedForm(0, 100, 0.07, 20));
});

test('projection facts: an empty projection gives no facts, and a zero path has no growth share', () => {
  assert.deepEqual(projFacts([]), []);
  const [f] = projFacts(projection([], [], null));
  assert.deepEqual([f.end_mid, f.growth, f.growth_share, f.m100k], [0, 0, 0, null]);
});

// The middle return (B, 18 Dec 2026): 5%, 7% or 10% a year, the low and high paths 3 points either side. Not given, or
// anything else, it is 7%, so every result before this choice is unchanged.
test('projection: a middle return of 5% or 10% moves all three paths, 3 points apart; anything else is 7%', () => {
  const s = sum({ total: 10000, invested: 9000 }), a = act({ state: 'done', amount_usd: 500, monthly_usd: 500 });
  const ten = projection(s, a, { proj_rate: 10 }), five = projection(s, a, { proj_rate: '5' });
  for (const y of [1, 20]) {
    assertClose(ten[y].low, closedForm(10000, 500, 0.07, y), `low at 10%, year ${y}`);
    assertClose(ten[y].mid, closedForm(10000, 500, 0.10, y), `mid at 10%, year ${y}`);
    assertClose(ten[y].high, closedForm(10000, 500, 0.13, y), `high at 10%, year ${y}`);
    assertClose(five[y].low, closedForm(10000, 500, 0.02, y), `low at 5%, year ${y}`);
    assertClose(five[y].mid, closedForm(10000, 500, 0.05, y), `mid at 5%, year ${y}`);
    assertClose(five[y].high, closedForm(10000, 500, 0.08, y), `high at 5%, year ${y}`);
  }
  assertClose(ten[20].real, ten[20].mid / 1.025 ** 20, 'real follows the middle path');
  for (const other of [undefined, null, 0, 8, 12, 'x']) assert.deepEqual(projection(s, a, { proj_rate: other }), base(), String(other));
});

test('projection facts follow the middle return they are given, and are the 7% facts without one', () => {
  const s = sum({ total: 10000, invested: 9000 }), a = act({ state: 'done', amount_usd: 500, monthly_usd: 500 });
  assert.deepEqual(projFacts(base(), 7), projFacts(base()));
  assert.deepEqual(projFacts(base(), 9), projFacts(base()));   // not an allowed choice: 7%
  const rows = projection(s, a, { proj_rate: 10 }), f = projFacts(rows, 10)[0];
  assertClose(f.extra100, closedForm(0, 100, 0.10, 20), 'each extra $100 a month, at 10%');
  assertClose(f.growth, rows[20].mid - rows[20].put_in, 'growth on the middle path');
  // the fee drag compares 10% with 8.15%: the same plan at the lower return, from the same start
  assertClose(f.fee_saved, closedForm(10000, 500, 0.10, 20) - closedForm(10000, 500, 0.10 - 0.0185, 20), 'fee drag at 10%');
  assert.equal(f.m100k, rows.find((r) => r.mid >= 1e5)?.year ?? null);
});
