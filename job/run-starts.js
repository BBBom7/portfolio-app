/**
 * The run-start log: when each run was meant to start, when it did, and whether it finished. A scheduled or
 * dispatched run belongs to its slot, the scheduled time it serves; a run started on a computer has none. The log
 * is also how a late run learns that its slot is already done. Scheduled morning runs that start after 12:00 in
 * Muscat are counted over the first ten trading days.
 *
 * @module job/run-starts
 */
import { isTradingDay } from '../engine/index.js';
import { localParts, addDays } from './calendar.js';

export const HEADER = 'job,trigger,planned_start,actual_start,delay_minutes,result';
/** The header before the result column was added (December 15, 2026). Its rows stay as they are. */
const OLD_HEADER = 'job,trigger,planned_start,actual_start,delay_minutes';

/**
 * @param {string} csv the log so far, or an empty string
 * @param {{ job: string, trigger: string, planned: string | null, actual: string, result: 'done' | 'failed' }} run
 * @returns {string}
 */
export function appendRunStart(csv, { job, trigger, planned, actual, result }) {
  const delay = planned ? String(Math.round((Date.parse(actual) - Date.parse(planned)) / 60000)) : '';
  const log = csv.startsWith(OLD_HEADER + '\n') ? HEADER + csv.slice(OLD_HEADER.length) : csv || HEADER + '\n';
  return log + [job, trigger.replace(/[^a-z_]/gi, ''), planned ?? '', actual, delay, result].join(',') + '\n';
}

/**
 * The run that already did this job's work for a slot, if one finished. A run that failed in every request
 * leaves its slot open.
 * @param {string} csv
 * @param {string} job
 * @param {string} slot UTC, ISO 8601, as `plannedStart` gives it
 * @returns {{ trigger: string, actual: string } | null}
 */
export function slotDone(csv, job, slot) {
  for (const line of csv.split('\n')) {
    const [j, trigger, planned, actual, , result] = line.split(',');
    if (j === job && planned === slot && result === 'done') return { trigger, actual };
  }
  return null;
}

/**
 * @param {string} csv
 * @param {string[]} holidays
 * @returns {{ days: number, late: number }} trading days with a scheduled morning run, up to ten, and how many started late
 */
export function lateMornings(csv, holidays) {
  /** @type {Map<string, boolean>} */
  const days = new Map();
  for (const line of csv.split('\n')) {
    const [job, trigger, planned, actual] = line.split(',');
    if (job !== 'morning' || trigger !== 'schedule' || !planned || !actual) continue;
    const day = localParts(planned, 'Asia/Muscat').date;
    if (!isTradingDay(day, holidays) || days.has(day)) continue;
    const started = localParts(actual, 'Asia/Muscat');
    days.set(day, started.date > day || started.time > '12:00');
  }
  const first = [...days].sort((a, b) => a[0].localeCompare(b[0])).slice(0, 10);
  return { days: first.length, late: first.filter(([, late]) => late).length };
}

/**
 * The morning runs of the week that holds `now`, Monday to Saturday in Muscat, up to today: how many slots there
 * have been, and for how many a run that finished started before 12:00 Muscat time on its own day. A run started
 * by GitHub's schedule and one started by the outside starter count alike. Of two runs for one slot, one on time is
 * enough. A log from before the result column has no result and counts as finished.
 *
 * @param {string} csv
 * @param {Date | string | number} now
 * @returns {{ due: number, onTime: number }}
 */
export function weekHealth(csv, now) {
  const today = localParts(now, 'Asia/Muscat').date;
  const monday = addDays(today, -((new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7));
  /** @type {string[]} */
  const slots = [];
  for (let d = monday; d <= today; d = addDays(d, 1)) if (new Date(d + 'T00:00:00Z').getUTCDay() !== 0) slots.push(d);
  const onTime = new Set();
  for (const line of csv.split('\n')) {
    const [job, trigger, planned, actual, , result] = line.split(',');
    if (job !== 'morning' || (trigger !== 'schedule' && trigger !== 'workflow_dispatch') || !planned || !actual) continue;
    if (result !== undefined && result !== '' && result !== 'done') continue;
    const slot = localParts(planned, 'Asia/Muscat').date;
    const started = localParts(actual, 'Asia/Muscat');
    if (slots.includes(slot) && started.date === slot && started.time <= '12:00') onTime.add(slot);
  }
  return { due: slots.length, onTime: onTime.size };
}

/**
 * @param {string | null | undefined} expiresOn  YYYY-MM-DD
 * @param {Date | string | number} now
 * @returns {number | null} whole days from today in Muscat to that day; negative once it has passed
 */
export function tokenDaysLeft(expiresOn, now) {
  if (!expiresOn) return null;
  return Math.round((Date.parse(expiresOn + 'T00:00:00Z') - Date.parse(localParts(now, 'Asia/Muscat').date + 'T00:00:00Z')) / 86400000);
}
