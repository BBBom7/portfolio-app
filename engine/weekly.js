/**
 * The weekly summary text: the portfolio's value, the week's move, the mix against its targets, and a health line
 * on the jobs. One notification, built from one engine result, so the phone and the summary agree. The week's
 * move is the same calculation as "today" and "this month" on Today (rule 12).
 *
 * @module engine/weekly
 * @import { Result } from './types.js'
 * @import { Move } from './moves.js'
 */
import { DISCLAIMER, TITLE } from './alert-text.js';

const MINUS = '\u2212';

/**
 * What the jobs and the phone know about the week, for the health line.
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
/** @param {number} n a percent */
const pct = (n) => `${Number(n.toFixed(1))}%`;
/** @param {number} n @param {string} one */
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** @param {string} s */
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** @param {number} left */
function tokenSentence(left) {
  if (left < 0) return `token expired ${count(-left, 'day')} ago`;
  return left === 0 ? 'token expires today' : `token expires in ${count(left, 'day')}`;
}

/**
 * @param {Result} result  one engine run
 * @param {{ week: Move | null, health: Health, appUrl: string }} options
 * @returns {{ short: { title: string, body: string }, full: string }}
 */
export function buildWeekly(result, { week, health, appUrl }) {
  const total = result.summary[0].total;
  const move = week ? `, this week ${week.usd < 0 && Math.round(week.usd) !== 0 ? MINUS : '+'}${usd(week.usd)}` : '';
  const mix = result.sleeves.map((s) => `${s.sleeve} ${pct(s.weight)} of ${pct(s.target)}`).join(', ');
  const parts = [
    health.morningsDue > 0 ? `morning runs on time ${health.morningsOnTime} of ${health.morningsDue}` : null,
    `stale funds ${health.stale.length}${health.stale.length ? `: ${health.stale.join(', ')}` : ''}`,
    health.tokenDaysLeft == null ? null : tokenSentence(health.tokenDaysLeft),
  ].filter((p) => p !== null);
  const lines = [
    `Weekly summary: value ${usd(total)}${move}.`,
    `Mix against target: ${mix}.`,
    `Health: ${parts.map((p, i) => (i ? cap(p) : p)).join('. ')}.`,
  ];
  return { short: { title: TITLE, body: [...lines, DISCLAIMER].join('\n') }, full: [...lines, '', appUrl, DISCLAIMER].join('\n') };
}
