/**
 * Checks the app makes on what it shows: whether the jobs ran the same rules and code, how old the token is,
 * and whether the prices are older than they should be. Each returns plain facts; the screens word them.
 *
 * @module app/checks
 */
import { expectedCloseDate, previousTradingDay } from '../../job/calendar.js';

const DAY_MS = 86400000;

/**
 * The jobs record the rules version they ran. A difference from the app's own is worth a notice: the alert and
 * the screen would then come from different rules.
 *
 * The commit is not compared (decided 11 Dec 2026). The jobs run a pinned commit and the app is published on
 * every push, so the two differ most days without anything being wrong. Data Status shows both as plain facts.
 * @param {object} o
 * @param {{ engineVersion?: string, appCommit?: string | null } | null | undefined} o.status  the jobs' status file
 * @param {string} o.rulesVersion  the app's own
 * @returns {string[]} one line when the rules versions differ; empty otherwise
 */
export function versionWarnings({ status, rulesVersion }) {
  if (!status?.engineVersion || status.engineVersion === rulesVersion) return [];
  return [`Rules differ: the price job ran rules version ${status.engineVersion}, and this app runs ${rulesVersion}.`];
}

/** How long a token is given, by how the app is unlocked. */
export const TOKEN_DAYS = { passkey: 365, passphrase: 90 };
/** The reminder starts this many days before the end. */
export const REMIND_DAYS = 30;

/**
 * GitHub does not tell a web page when a token ends, so the app counts from the day the token was entered.
 * @param {object} o
 * @param {string} o.savedAt  when the token was entered, ISO 8601
 * @param {string} o.method   prf, blob or passphrase
 * @param {Date | string | number} o.now
 * @returns {{ ageDays: number, expiresOn: string, daysLeft: number, remind: boolean, expired: boolean }}
 */
export function tokenStatus({ savedAt, method, now }) {
  const life = method === 'passphrase' ? TOKEN_DAYS.passphrase : TOKEN_DAYS.passkey;
  const start = Date.parse(savedAt);
  const ageDays = Math.max(0, Math.floor((new Date(now).getTime() - start) / DAY_MS));
  const daysLeft = life - ageDays;
  return {
    ageDays, daysLeft,
    expiresOn: new Date(start + life * DAY_MS).toISOString().slice(0, 10),
    remind: daysLeft <= REMIND_DAYS, expired: daysLeft < 0,
  };
}

/**
 * @param {string | null | undefined} asOf  the London close date of the stored prices
 * @param {Date | string | number} now
 * @param {string[]} holidays
 * @returns {{ expected: string, old: boolean }} the close that should be in by now, and whether more than one is missing
 */
export function pricesAge(asOf, now, holidays) {
  const expected = expectedCloseDate(now, holidays);
  return { expected, old: !asOf || asOf < previousTradingDay(expected, holidays) };
}
