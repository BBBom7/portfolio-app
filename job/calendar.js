/**
 * Dates and times for the price jobs: London trading days, the day whose close should be available, and the
 * times the two jobs are scheduled for. The current moment is always passed in.
 *
 * @module job/calendar
 */
import { isTradingDay } from '../engine/index.js';

const DAY_MS = 86400000;
/** From this London time a trading day's close is expected from the price source. The market closes at 16:30. */
export const CLOSE_READY = '17:00';

/** @type {Record<'night' | 'morning', { zone: string, time: string, weekdays: number[] }>} */
export const SCHEDULE = {
  night: { zone: 'Europe/London', time: '21:10', weekdays: [1, 2, 3, 4, 5] },
  morning: { zone: 'Asia/Muscat', time: '06:40', weekdays: [1, 2, 3, 4, 5, 6] },
};

/**
 * @param {string} date YYYY-MM-DD
 * @param {number} days
 * @returns {string}
 */
export const addDays = (date, days) => new Date(Date.parse(date + 'T00:00:00Z') + days * DAY_MS).toISOString().slice(0, 10);

/**
 * @param {string} date YYYY-MM-DD
 * @param {string[]} holidays
 * @returns {string} the last trading day before `date`
 */
export function previousTradingDay(date, holidays) {
  let d = addDays(date, -1);
  while (!isTradingDay(d, holidays)) d = addDays(d, -1);
  return d;
}

/**
 * The date and 24-hour time of a moment in a time zone.
 * @param {Date | string | number} moment
 * @param {string} zone
 * @returns {{ date: string, time: string }}
 */
export function localParts(moment, zone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(moment));
  /** @param {string} type */
  const p = (type) => parts.find((x) => x.type === type)?.value ?? '';
  return { date: `${p('year')}-${p('month')}-${p('day')}`, time: `${p('hour')}:${p('minute')}` };
}

/** London's buying session, 14:30 to 16:15 London time (decided in Phase 0 with the old tracker). */
export const SESSION_LONDON = { opens: '14:30', closes: '16:15' };

/**
 * London's buying session on a day, on Muscat's clock: 18:30 to 20:15 in winter, 17:30 to 19:15 while London is on
 * summer time. Muscat keeps UTC+4 all year.
 * @param {string} date YYYY-MM-DD
 * @returns {{ opens: string, closes: string }}
 */
export function muscatSession(date) {
  /** @param {string} time */
  const inMuscat = (time) => localParts(zonedToDate(date, time, 'Europe/London'), 'Asia/Muscat').time;
  return { opens: inMuscat(SESSION_LONDON.opens), closes: inMuscat(SESSION_LONDON.closes) };
}

/**
 * The first London trading day of the month after the one a date is in: the next buying day.
 * @param {string} date YYYY-MM-DD
 * @param {string[]} holidays
 * @returns {string}
 */
export function nextBuyingDay(date, holidays) {
  const [y, m] = date.split('-').map(Number);
  let d = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  while (!isTradingDay(d, holidays)) d = addDays(d, 1);
  return d;
}

/**
 * The trading day whose close a run at this moment should have.
 * @param {Date | string | number} now
 * @param {string[]} holidays
 * @returns {string}
 */
export function expectedCloseDate(now, holidays) {
  const { date, time } = localParts(now, 'Europe/London');
  return isTradingDay(date, holidays) && time >= CLOSE_READY ? date : previousTradingDay(date, holidays);
}

/**
 * The moment a local date and time happens in a zone.
 * @param {string} date
 * @param {string} time HH:MM
 * @param {string} zone
 */
function zonedToDate(date, time, zone) {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  const seen = localParts(wanted, zone);
  const offset = Date.parse(`${seen.date}T${seen.time}:00Z`) - wanted;
  return new Date(wanted - offset);
}

/**
 * The scheduled start a run at this moment belongs to: the latest scheduled time not after it. A run that
 * starts hours late still belongs to its own slot.
 * @param {'night' | 'morning'} job
 * @param {Date | string | number} now
 * @returns {string} UTC, ISO 8601
 */
export function plannedStart(job, now) {
  const { zone, time, weekdays } = SCHEDULE[job];
  const at = new Date(now).getTime();
  let date = localParts(now, zone).date;
  for (let i = 0; i < 8; i++, date = addDays(date, -1)) {
    if (!weekdays.includes(new Date(date + 'T00:00:00Z').getUTCDay())) continue;
    const slot = zonedToDate(date, time, zone);
    if (slot.getTime() <= at) return slot.toISOString();
  }
  throw new Error('no scheduled start in the last week');
}
