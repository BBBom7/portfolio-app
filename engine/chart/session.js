/**
 * The London and New York session overlap for any date, worked out from the time-zone database, so it follows
 * each country's daylight saving. Not backtested: daily bars can't test the time of day.
 *
 * @module engine/chart/session
 */

import { SESSIONS } from './config.js';

/**
 * Offset of a time zone from UTC at an instant, in minutes.
 * @param {string} zone
 * @param {number} instant  milliseconds since the epoch
 */
function offsetMinutes(zone, instant) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(instant));
  /** @param {string} t */
  const get = (t) => Number(parts.find((p) => p.type === t)?.value);
  const shown = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((shown - instant) / 60000);
}

/**
 * The instant of a wall-clock time on a date in a zone.
 * @param {string} date  YYYY-MM-DD
 * @param {string} time  HH:MM
 * @param {string} zone
 * @returns {number} milliseconds since the epoch
 */
export function zonedInstant(date, time, zone) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const first = guess - offsetMinutes(zone, guess) * 60000;
  return guess - offsetMinutes(zone, first) * 60000;
}

/**
 * @param {number} instant
 * @param {string} zone
 * @returns {string} HH:MM in that zone
 */
export function wallClock(instant, zone) {
  return new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(instant));
}

/**
 * The overlap of the London and New York cash sessions on a date, shown in another zone.
 * @param {string} date  YYYY-MM-DD
 * @param {string} showIn  time zone to show the times in, e.g. the owner's own
 * @returns {{ start: string, end: string, startUtc: string, endUtc: string, minutes: number } | null}
 *   null when the sessions don't overlap
 */
export function sessionOverlap(date, showIn) {
  const { london, newYork } = SESSIONS;
  const start = Math.max(zonedInstant(date, london.open, london.zone), zonedInstant(date, newYork.open, newYork.zone));
  const end = Math.min(zonedInstant(date, london.close, london.zone), zonedInstant(date, newYork.close, newYork.zone));
  if (!(end > start)) return null;
  return {
    start: wallClock(start, showIn), end: wallClock(end, showIn),
    startUtc: new Date(start).toISOString(), endUtc: new Date(end).toISOString(), minutes: (end - start) / 60000,
  };
}
