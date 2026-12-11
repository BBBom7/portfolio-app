/**
 * Checks the app makes on what it shows: whether the jobs ran the same rules and code, how old the token is,
 * and whether the prices are older than they should be. Each returns plain facts; the screens word them.
 *
 * @module app/checks
 */
import { expectedCloseDate, previousTradingDay } from '../../job/calendar.js';

const DAY_MS = 86400000;

/**
 * The jobs record the rules version and the commit they ran. A difference from the app's own is worth knowing:
 * the alert and the screen may then come from different rules.
 * @param {object} o
 * @param {{ engineVersion?: string, appCommit?: string | null } | null | undefined} o.status  the jobs' status file
 * @param {string} o.rulesVersion  the app's own
 * @param {string} o.commit        the app's own; empty when unknown
 * @returns {string[]} one line per difference
 */
export function versionWarnings({ status, rulesVersion, commit }) {
  /** @type {string[]} */
  const out = [];
  if (!status) return out;
  if (status.engineVersion && status.engineVersion !== rulesVersion) {
    out.push(`Rules differ: the price job ran rules version ${status.engineVersion}, and this app runs ${rulesVersion}.`);
  }
  if (status.appCommit && commit && status.appCommit !== commit) {
    out.push(`Code differs: the price job ran commit ${status.appCommit.slice(0, 7)}, and this app is commit ${commit.slice(0, 7)}.`);
  }
  return out;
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
