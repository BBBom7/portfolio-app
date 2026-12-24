/**
 * The investment planner: steady monthly investing, asked one of three ways. What will it be worth, how much a month
 * does a goal need, or how long does a goal take. An illustration, not a forecast.
 *
 * It grows money exactly as the projection does (rule 8): a steady yearly return, compounded monthly, with the monthly
 * amount added at the end of each month and raised at the start of each year after the first.
 *
 * @module engine/planner
 * @import { PlanInput, Plan, PlanFacts } from './types.js'
 */
import { paths } from './projection.js';

/** The longest time looked for: 50 years. */
export const MOST_MONTHS = 600;

/** The planner's two other returns, 3 points either side of the one chosen; the low one is never a loss. @param {number} rate */
const sides = (rate) => [Math.max(0, rate - 3), rate + 3];

/**
 * The value after a number of months.
 * @param {{ start: number, monthly: number, rate: number, step: number }} p  yearly return and yearly raise in percent
 * @param {number} months
 * @returns {number}
 */
export function valueAfter({ start, monthly, rate, step }, months) {
  let v = start;
  for (let k = 0; k < months; k++) v = v * (1 + rate / 100 / 12) + monthly * Math.pow(1 + step / 100, Math.floor(k / 12));
  return v;
}

/** The monthly amounts paid over a number of months. @param {number} monthly @param {number} step @param {number} months */
function paidOver(monthly, step, months) {
  let paid = 0;
  for (let k = 0; k < months; k++) paid += monthly * Math.pow(1 + step / 100, Math.floor(k / 12));
  return paid;
}

/**
 * The smallest whole-dollar monthly amount that reaches a goal: the goal less what the starting amount grows to, over
 * what $1 a month grows to. With a raise it is the first year's amount. Nothing when the starting amount gets there by
 * itself; null when there is no month to pay in.
 * @param {{ goal: number, start: number, rate: number, step: number }} p
 * @param {number} months      until the goal
 * @param {number} [paying]    how many of the last of those months are paid in; all of them unless given
 * @returns {number | null}
 */
export function monthlyFor({ goal, start, rate, step }, months, paying = months) {
  const left = goal - valueAfter({ start, monthly: 0, rate, step }, months);
  if (left <= 0) return 0;
  if (paying <= 0) return null;
  return Math.ceil(left / valueAfter({ start: 0, monthly: 1, rate, step }, paying) - 1e-7);
}

/**
 * The first month a goal is reached: 0 when it already is, null when it is not within 50 years.
 * @param {{ goal: number, start: number, monthly: number, rate: number, step: number }} p
 * @returns {number | null}
 */
export function monthsTo({ goal, start, monthly, rate, step }) {
  let v = start;
  for (let k = 0; k <= MOST_MONTHS; k++) {
    if (v >= goal) return k;
    v = v * (1 + rate / 100 / 12) + monthly * Math.pow(1 + step / 100, Math.floor(k / 12));
  }
  return null;
}

/**
 * Answers one of the three questions, at the return chosen and at 3 points either side of it.
 *
 * - `value`: the value after the years given.
 * - `monthly`: the monthly amount that reaches the goal in the years given, in whole dollars, rounded up.
 * - `years`: the months until the goal is reached.
 *
 * @param {PlanInput} p
 * @returns {Plan}
 */
export function planner({ find, start, put, monthly, years, rate, step, goal }) {
  const [lowRate, highRate] = sides(rate);
  /** @param {number} r */
  const ask = (r) => (find === 'monthly' ? monthlyFor({ goal, start, rate: r, step }, years * 12)
    : find === 'years' ? monthsTo({ goal, start, monthly, rate: r, step })
      : valueAfter({ start, monthly, rate: r, step }, years * 12));
  const answer = ask(rate);
  const each = find === 'monthly' ? Number(answer) : monthly;
  const months = find === 'years' ? answer ?? MOST_MONTHS : years * 12;
  const rows = paths({ start, put, monthly: each, years: Math.max(1, Math.ceil(months / 12)), step, rate });
  const putIn = put + paidOver(each, step, months);
  return {
    find, answer, low: ask(lowRate), high: ask(highRate), low_rate: lowRate, high_rate: highRate, months, monthly: each, put_in: putIn, rows,
    facts: answer === null ? null : factsAt({ start, monthly: each, rate, step }, months, putIn, find, goal),
  };
}

/**
 * What the answer means when its time is up, on the return chosen: growth = the value less the money put in; real = the
 * value in today's money at 2.5% inflation a year; income = 4% of the value a year ÷ 12; a fall = the value halfway,
 * then 35% lower; fees = the value less the same plan at 1.85 points less a year; an extra $100 a month = what it grows
 * to; a start one year later = the value it costs, or how much more a month the goal then needs.
 *
 * @param {{ start: number, monthly: number, rate: number, step: number }} p
 * @param {number} months
 * @param {number} putIn
 * @param {PlanInput['find']} find
 * @param {number} goal
 * @returns {PlanFacts}
 */
function factsAt(p, months, putIn, find, goal) {
  const end = valueAfter(p, months), half = Math.round(months / 24), before = valueAfter(p, half * 12);
  const paying = Math.max(0, months - 12), late = find === 'monthly' ? monthlyFor({ ...p, goal }, months, paying) : null;
  const delay = !(p.monthly > 0) || find === 'years' ? null
    : find === 'monthly' ? (late === null ? null : late - p.monthly)
      : end - valueAfter({ ...p, monthly: 0 }, months) - valueAfter({ ...p, start: 0 }, paying);
  return {
    end, growth: end - putIn, growth_share: end > 0 ? (end - putIn) / end * 100 : 0, real: end / Math.pow(1.025, months / 12), income: end * 0.04 / 12,
    crash_year: half, crash_before: before, crash_after: before * 0.65,
    fee_lost: end - valueAfter({ ...p, rate: p.rate - 1.85 }, months),
    extra100: valueAfter({ start: 0, monthly: 100, rate: p.rate, step: 0 }, months), delay,
  };
}
