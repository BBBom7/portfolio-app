/**
 * CapitalOS rules engine.
 *
 * Pure functions only: every input, including the current time and any typed amount, is passed in.
 * No network, storage, clock reads or randomness inside this folder. The app and the scheduled jobs
 * both import from here, so the screen and the alerts always agree.
 *
 * Every rule is described in RULES.md.
 *
 * @module engine
 * @import { Inputs, RunOptions, Result } from './types.js'
 */

import { positions } from './positions.js';
import { summary } from './summary.js';
import { sleeves } from './sleeves.js';
import { temp } from './market.js';
import { action } from './month.js';
import { buyPlan, orderTotal } from './orders.js';
import { dips } from './dips.js';
import { projection, projFacts } from './projection.js';

export { positions, summary, sleeves, temp, action, buyPlan, orderTotal, dips, projection, projFacts };
export { planner } from './planner.js';
export { periodChange, isTradingDay } from './performance.js';
export { buildAlert, buildReminder, DISCLAIMER } from './alert-text.js';
export { valueSeries, moves, mondayOf } from './moves.js';
export { liveView } from './live-value.js';
export { buildWeekly } from './weekly.js';
export { TITLE } from './alert-text.js';

/**
 * The date the rules were last decided. Every result carries it, and the scheduled jobs record it with each
 * alert, so the app can tell when a job ran different rules from its own.
 */
export const RULES_VERSION = '2026-12-11';

/**
 * Runs every rule once and returns the rules version and the tables, keyed by the old tracker's ids.
 *
 * @param {Inputs} inputs
 * @param {RunOptions} options  `now` is required; `params` holds any typed amounts
 * @returns {Result}
 */
export function run(inputs, options) {
  const { now, params } = options;
  const pos = positions(inputs.plan, inputs.holdings, inputs.buys, inputs.quotes);
  const sum = summary(pos);
  const slv = sleeves(pos, inputs.sleeves);
  const tmp = temp(inputs.market);
  const act = action(inputs.settings, inputs.prefs, inputs.buys, inputs.holdings, tmp, now);
  const plan = buyPlan(pos, inputs.buys, inputs.settings, act, params);
  const tot = orderTotal(plan, inputs.settings, act, params);
  const proj = projection(sum, act, params);
  const facts = projFacts(proj);
  const dip = dips(pos, act, plan);
  return {
    rules_version: RULES_VERSION,
    positions: pos, summary: sum, sleeves: slv, temp: tmp, action: act, buy_plan: plan, order_total: tot,
    projection: proj, proj_facts: facts, dips: dip,
  };
}
