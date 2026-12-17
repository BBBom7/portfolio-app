/**
 * The weekly summary text: whether there is anything to do, the portfolio's value and the week's move, the next buy,
 * the dips open, and a line on the jobs or the phone only when one needs the owner (B, 17 Dec 2026). One notification,
 * built from one engine result, so the phone and the summary agree. The week's move is the same calculation as
 * "today" and "this month" on Today (rule 12).
 *
 * @module engine/weekly
 * @import { Result } from './types.js'
 * @import { Move } from './moves.js'
 */

const MINUS = '−';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A token this many days or fewer from its end is mentioned. */
const TOKEN_WARN_DAYS = 30;

/**
 * What the jobs and the phone know about the week. Each part is said only when it needs the owner.
 * @typedef {object} Health
 * @property {number} morningsOnTime  morning runs that finished before 12:00 Muscat time on their own day this week
 * @property {number} morningsDue     morning slots this week up to now; 0 when the log has none to count
 * @property {string[]} stale         funds whose price could not be refreshed
 * @property {number | null} tokenDaysLeft  days until the phone's GitHub token ends; null when unknown
 */

/** @param {string} digits */
const grouped = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** @param {number} n */
const usd = (n) => '$' + grouped(String(Math.round(Math.abs(n))));
/** @param {number} n */
const orderCount = (n) => (n === 1 ? '1 order' : `${n} orders`);
/** @param {string} iso YYYY-MM-DD  @returns {string} "Mon 04 Jan" */
const dayName = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return `${DAYS[d.getUTCDay()]} ${iso.slice(8, 10)} ${MONTHS[d.getUTCMonth()]}`; };

/** @param {Health} health  @returns {string[]} what needs the owner, if anything */
function needs(health) {
  const out = [];
  const late = health.morningsDue - health.morningsOnTime;
  if (late > 0) out.push(`${late === 1 ? 'A morning price run was' : `${late} morning price runs were`} late or missing this week. Keep your PC on overnight: it starts them.`);
  if (health.stale.length) out.push(`Prices for ${health.stale.join(', ')} could not be updated.`);
  const left = health.tokenDaysLeft;
  if (left != null && left <= TOKEN_WARN_DAYS) {
    out.push(left < 0 ? `Your phone's GitHub key ended ${-left === 1 ? '1 day' : `${-left} days`} ago. Make a new one.`
      : left === 0 ? "Your phone's GitHub key ends today. Make a new one."
      : `Your phone's GitHub key ends in ${left === 1 ? '1 day' : `${left} days`}. Make a new one before then.`);
  }
  return out;
}

/**
 * @param {Result} result  one engine run
 * @param {{ week: Move | null, health: Health, appUrl: string, nextBuy: string | null }} options  `nextBuy` is the
 *   next buying day, YYYY-MM-DD: the first London trading day of next month
 * @returns {{ short: { title: string, body: string }, full: string }}
 */
export function buildWeekly(result, { week, health, appUrl, nextBuy }) {
  const a = result.action[0];
  const done = a.state === 'done';
  const title = done ? 'Nothing to do this week' : 'This month’s buy is still to do';
  const move = week ? `, ${week.usd < 0 && Math.round(week.usd) !== 0 ? MINUS : '+'}${usd(week.usd)} this week` : '';
  const orders = result.buy_plan.length;
  const next = done ? (nextBuy ? `Next buy ${dayName(nextBuy)}.` : '') : `${usd(a.amount_usd)} to place${orders ? ` in ${orderCount(orders)}` : ''}.`;
  const open = result.dips.filter((d) => !d.no_extra).length;
  const dips = open ? `${open === 1 ? '1 dip is' : `${open} dips are`} open if you have spare cash.` : '';
  const body = [`Portfolio ${usd(result.summary[0].total)}${move}.`, next, dips, ...needs(health)].filter(Boolean).join(' ');
  return { short: { title, body }, full: [title, body, '', appUrl].join('\n') };
}
