// The planner's words, limits and opening figures (24 Dec 2026). Made-up amounts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, ASKS, openingChoice, openingFrom, inputOf, isChanged, nearest, typedValue, fieldNote, timeParts, monthAfter, answerWords, meaning } from '../js/views/planner.js';
import { planner } from '../../engine/index.js';

/** @typedef {import('../js/views/planner.js').PlannerChoice} PlannerChoice */
const own = { start: 10000, put: 9000, monthly: 500, goal: 500000, pending: 0, today: '2027-02-10' };
/** The words for a choice. @param {Partial<PlannerChoice>} c @param {typeof own} [o] */
const words = (c, o = own) => { const i = inputOf({ ...openingChoice(), ...c }, o); return answerWords(planner(i), i, o); };

test('it opens on the portfolio: its value with what is still to invest, the plan\'s amount, and the next round goal', () => {
  const result = /** @type {any} */ ({
    action: [{ state: 'due', amount_usd: 500, monthly_usd: 500, today_iso: '2027-02-10' }], projection: [{ mid: 10500, put_in: 9500 }], proj_facts: [{ end_mid: 262000 }],
  });
  assert.deepEqual(openingFrom(result), { start: 10500, put: 9500, monthly: 500, goal: 500000, pending: 500, today: '2027-02-10' });
  const goal = (/** @type {number} */ end) => openingFrom({ ...result, proj_facts: [{ end_mid: end }] }).goal;
  assert.deepEqual([goal(0), goal(99999), goal(100000), goal(600000), goal(5e7)], [100000, 100000, 250000, 1000000, 10000000]);
  assert.equal(openingFrom({ ...result, action: [{ ...result.action[0], state: 'done' }] }).pending, 0);
});

test('a figure left alone follows the portfolio; a typed start is also the money put in', () => {
  assert.deepEqual(inputOf(openingChoice(), own), { find: 'value', start: 10000, put: 9000, monthly: 500, goal: 500000, years: 20, rate: 7, step: 0 });
  const typed = inputOf({ ...openingChoice(), start: 2000, monthly: 0 }, own);
  assert.deepEqual([typed.start, typed.put, typed.monthly], [2000, 2000, 0]);
  assert.equal(isChanged(openingChoice()), false);
  assert.equal(isChanged({ ...openingChoice(), find: 'years', field: 'goal' }), false, 'another question changes no figure');
  for (const c of [{ monthly: 500 }, { start: 1 }, { goal: 1 }, { years: 19 }, { rate: 6 }, { step: 1 }]) assert.equal(isChanged({ ...openingChoice(), ...c }), true, JSON.stringify(c));
});

test('every field\'s values rise, without a gap in the order or a repeat, and stay inside what can be typed', () => {
  for (const [key, f] of Object.entries(FIELDS)) {
    f.values.forEach((v, i) => { if (i) assert.ok(v > f.values[i - 1], `${key}: ${v} after ${f.values[i - 1]}`); });
    assert.ok(f.values[0] >= f.min && f.values[f.values.length - 1] <= f.max, key);
  }
  // each lettered mark of an amount is a round one
  const marks = (/** @type {'monthly' | 'goal' | 'start'} */ k) => FIELDS[k].values.filter(FIELDS[k].major).map(FIELDS[k].mark);
  assert.deepEqual(marks('monthly').slice(0, 7), ['$0', '$250', '$500', '$750', '$1,000', '$1,500', '$2,000']);
  assert.deepEqual(marks('goal').slice(0, 10), ['$1,000', '$25K', '$50K', '$75K', '$100K', '$200K', '$300K', '$400K', '$500K', '$750K']);
  assert.equal(marks('goal').at(-1), '$10M');
  assert.deepEqual(marks('start').slice(3, 7), ['$7,500', '$10K', '$20K', '$30K']);
  // the figure worked out is never one that goes in
  for (const [find, keys] of Object.entries(ASKS)) assert.ok(!keys.some((k) => k === find) && keys.length === 5 && keys.includes('goal') === (find !== 'value'), find);
});

test('the ruler rests on the mark nearest a typed figure', () => {
  assert.equal(FIELDS.monthly.values[nearest(FIELDS.monthly.values, 1234)], 1200);
  assert.equal(FIELDS.monthly.values[nearest(FIELDS.monthly.values, 90000)], 20000);
});

test('a typed figure is read with or without its signs, held inside its limits, and refused when it is no number', () => {
  assert.equal(typedValue('monthly', '$1,250'), 1250);
  assert.equal(typedValue('monthly', '1250.6'), 1251);
  assert.equal(typedValue('rate', '7.25%'), 7.3);
  assert.equal(typedValue('rate', '.5'), 0.5);
  assert.equal(typedValue('years', '80'), 50);
  assert.equal(typedValue('years', '0'), 1);
  assert.equal(typedValue('rate', '40'), 15);
  assert.equal(typedValue('goal', '5'), 1000);
  for (const bad of ['', ' ', 'abc', '1.2.3', '-5', '$']) assert.equal(typedValue('monthly', bad), null, bad);
});

test('time is said in years and months, and the month it ends in', () => {
  assert.deepEqual(timeParts(258), [['21', 'years'], ['6', 'months']]);
  assert.deepEqual(timeParts(12), [['1', 'year']]);
  assert.deepEqual(timeParts(13), [['1', 'year'], ['1', 'month']]);
  assert.deepEqual(timeParts(5), [['5', 'months']]);
  assert.equal(monthAfter('2027-02-10', 0), 'Feb 2027');
  assert.equal(monthAfter('2027-02-10', 11), 'Jan 2028');
  assert.equal(monthAfter('2026-12-24', 258), 'Jun 2048');
});

test('the value is set against the plan\'s own amount over the same years and return', () => {
  assert.deepEqual([words({}).label, words({}).line], ['Value in 2047', 'At the plan’s $500 a month']);
  assert.match(words({ monthly: 600 }).line, /^\$52,092 more than at the plan’s \$500 a month$/);
  assert.match(words({ monthly: 400 }).line, /^\$52,093 less than at the plan’s \$500 a month$/);
  assert.equal(words({ years: 30, rate: 5 }).line, 'At the plan’s $500 a month');
  // a raise or another start is part of the difference, so the line does not put it down to the monthly amount
  assert.match(words({ monthly: 600, step: 5 }).line, /^\$[\d,]+ more than with the plan’s own amounts$/);
  assert.match(words({ start: 0 }).line, /^\$[\d,]+ less than with the plan’s own amounts$/);
  assert.deepEqual(words({ rate: 2 }).three.map((t) => t[0]), ['At 0% a year', 'At 5% a year', 'Put in']);
});

test('the monthly amount is set against the plan\'s, and is the first year\'s when it is raised', () => {
  const w = words({ find: 'monthly' });
  assert.deepEqual([w.label, w.lead, w.line], ['Each month, for $500,000 by 2047', [['$883', '']], '$383 more than the plan’s $500']);
  assert.equal(words({ find: 'monthly', step: 3 }).label, 'Each month in year 1, for $500,000');
  assert.match(words({ find: 'monthly', goal: 200000 }).line, /^\$\d+ less than the plan’s \$500$/);
  assert.equal(words({ find: 'monthly' }, { ...own, monthly: 883 }).line, 'The plan’s monthly amount');
  const none = words({ find: 'monthly', goal: 20000, step: 3 });
  assert.deepEqual([none.label, none.lead, none.line], ['Each month, for $20,000 by 2047', [['$0', '']], 'The start reaches the goal by itself']);
});

test('the time to a goal says the month it is reached, that it is already reached, or that it is not in 50 years', () => {
  const w = words({ find: 'years' });
  assert.equal(w.label, 'Time to $500,000');
  assert.match(w.line, /^Reached in [A-Z][a-z]{2} 20\d\d$/);
  const there = words({ find: 'years', goal: 9000 });
  assert.deepEqual([there.lead, there.line, there.three[0][1]], [[['Reached', '']], 'The start is already past the goal', 'Now']);
  const never = words({ find: 'years', goal: 1e8, monthly: 0 });
  assert.deepEqual([never.lead, never.line, never.three[1][1]], [[['50+', 'years']], 'Not reached in 50 years at 7% a year', '50+ yr']);
});

test('large amounts are shortened in the narrow columns, never in the headline', () => {
  const w = words({ monthly: 100000, years: 50, rate: 15 });
  assert.match(w.lead[0][0], /^\$[\d,]{13,}$/);
  for (const [, v] of w.three) assert.match(v, /^\$\d+\.\d[MB]$/);
});

test('what it means has a row only for what applies to the question', () => {
  const keys = (/** @type {Partial<PlannerChoice>} */ c) => meaning(planner(inputOf({ ...openingChoice(), ...c }, own)), own).map((r) => r[2]);
  assert.deepEqual(keys({}), ['growth', 'real', 'income', 'extra', 'delay', 'crash', 'fees']);
  assert.deepEqual(keys({ find: 'monthly' }), ['growth', 'real', 'income', 'delay', 'crash', 'fees']);
  assert.deepEqual(keys({ find: 'years' }), ['growth', 'real', 'income', 'extra', 'crash', 'fees']);
  assert.deepEqual(keys({ find: 'years', goal: 9000 }), []);
  assert.deepEqual(keys({ find: 'years', goal: 1e8, monthly: 0 }), []);
});

test('a note under the ruler where a figure needs one: the evidence for a return, what a raise is, where the start comes from', () => {
  const c = openingChoice();
  assert.match(fieldNote('rate', c, own), /S&P 500.*10%.*J\.P\. Morgan.*6\.7%/);
  assert.match(fieldNote('step', c, own), /Not a return/);
  assert.equal(fieldNote('start', c, own), 'The portfolio’s value now.');
  assert.equal(fieldNote('start', c, { ...own, pending: 500 }), 'The portfolio’s value now and this month’s $500, still to invest.');
  assert.equal(fieldNote('start', { ...c, start: 1 }, own), '');
  assert.equal(fieldNote('monthly', c, own), '');
});
