/**
 * The seven days of the buying window, the 1st to the 7th, as the day-marks draw them. This decides nothing:
 * which days London trades comes from the engine's own test of a trading day, and today's date is passed in.
 *
 * @module app/window
 */
import { isTradingDay } from '../../engine/index.js';
import { localParts } from '../../job/calendar.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * How one day is drawn: closed (London does not trade), past (a session that has gone by), today (a session,
 * and it is today), next (the next session, when today is not one), open (a session still to come).
 * @typedef {'closed' | 'past' | 'today' | 'next' | 'open'} DayKind
 */

/**
 * @typedef {object} WindowDay
 * @property {string} date    YYYY-MM-DD
 * @property {number} day     1 to 7
 * @property {string} letter  the weekday's first letter
 * @property {DayKind} kind
 */

/** @param {number} n */
const ordinal = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** @param {string[]} parts */
const list = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

/**
 * The window to show on a date. With no month named: this month's through the 7th, next month's after it.
 *
 * @param {string} today      YYYY-MM-DD, the date the engine calls today
 * @param {string[]} holidays London market holidays
 * @param {string} [named]    YYYY-MM, the month whose window to show
 * @returns {{ ym: string, month: string, days: WindowDay[], caption: string, label: string, nextDay: string | null, nextDate: string | null }}
 *   nextDay is the marked day with its weekday ("Monday, 01 Mar 2027"), and nextDate the same day as YYYY-MM-DD; both
 *   are null when no session is left
 */
export function buyingWindow(today, holidays, named) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!m) throw new Error(`not a date: ${today}`);
  let year = Number(m[1]), month = Number(m[2]);
  if (named !== undefined) {
    const n = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(named);
    if (!n) throw new Error(`not a month: ${named}`);
    year = Number(n[1]); month = Number(n[2]);
  } else if (Number(m[3]) > 7) { month += 1; if (month > 12) { month = 1; year += 1; } }
  const ym = `${year}-${String(month).padStart(2, '0')}`;

  const weekday = (/** @type {string} */ date) => new Date(`${date}T00:00:00Z`).getUTCDay();
  const dates = [1, 2, 3, 4, 5, 6, 7].map((d) => `${ym}-0${d}`);
  const marked = dates.find((date) => date >= today && isTradingDay(date, holidays));
  /** @type {WindowDay[]} */
  const days = dates.map((date, i) => ({
    date, day: i + 1, letter: WEEKDAYS[weekday(date)][0],
    kind: !isTradingDay(date, holidays) ? 'closed' : date === marked ? (date === today ? 'today' : 'next') : date < today ? 'past' : 'open',
  }));

  const weekend = (/** @type {WindowDay} */ d) => weekday(d.date) === 0 || weekday(d.date) === 6;
  const shut = [...days.filter((d) => d.kind === 'closed' && !weekend(d)).map((d) => `the ${ordinal(d.day)}`), 'the weekend'];
  const closed = `London is closed on ${list(shut)}.`;
  const on = days.find((d) => d.date === marked);
  const inWords = on ? `${WEEKDAYS[weekday(on.date)]} the ${ordinal(on.day)}` : '';
  const state = !on ? 'No session is left in this window.' : on.kind === 'today' ? `Today is ${inWords}, a buying day.` : `The next buying day is ${inWords}.`;
  return {
    ym, month: MONTHS[month - 1], days, caption: `${MONTHS[month - 1]}. ${closed}`, label: `${MONTHS[month - 1]} 1 to 7. ${closed} ${state}`,
    nextDay: on ? `${WEEKDAYS[weekday(on.date)]}, ${String(on.day).padStart(2, '0')} ${MONTHS[month - 1].slice(0, 3)} ${year}` : null,
    nextDate: on ? on.date : null,
  };
}

/** The buying session on a day London trades, in London time. Display only: no order or alert depends on it. */
export const SESSION = { opens: '14:30', closes: '16:15' };
/** Muscat keeps one time all year, four hours ahead of UTC. */
const MUSCAT_MINUTES = 240;

/**
 * What to say about today's buying session, in Muscat time. London is on GMT in winter and an hour ahead in
 * summer, so the same London hours fall an hour earlier in Muscat in summer.
 *
 * @param {Date | string | number} now
 * @param {string[]} holidays  London market holidays
 * @returns {{ state: 'before' | 'open', text: string, changesAt: string } | null} null when London has no session
 *   today or it is over; changesAt is the moment the answer changes, in UTC
 */
export function sessionNote(now, holidays) {
  const at = new Date(now).getTime();
  const london = localParts(at, 'Europe/London');
  if (!isTradingDay(london.date, holidays)) return null;
  // How far London's clock is ahead of UTC right now, in minutes: 0 in winter, 60 in summer. London's time is
  // read to the minute, so it is compared with this moment cut to its minute: the seconds never shift it.
  const ahead = Math.round((Date.parse(`${london.date}T${london.time}:00Z`) - (at - (at % 60000))) / 60000);
  /** @param {string} time a London time today @returns {number} that moment */
  const moment = (time) => Date.parse(`${london.date}T${time}:00Z`) - ahead * 60000;
  /** @param {string} time a London time @returns {string} the same moment on Muscat's clock, HH:MM */
  const inMuscat = (time) => {
    const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) - ahead + MUSCAT_MINUTES;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  };
  const opens = moment(SESSION.opens), closes = moment(SESSION.closes);
  if (at < opens) return { state: 'before', text: `Opens today at ${inMuscat(SESSION.opens)}, Muscat time.`, changesAt: new Date(opens).toISOString() };
  if (at < closes) return { state: 'open', text: `Open now until ${inMuscat(SESSION.closes)}, Muscat time.`, changesAt: new Date(closes).toISOString() };
  return null;
}
