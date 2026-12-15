/**
 * The run-start log: when each run was meant to start, when it did, and whether it finished. A scheduled or
 * dispatched run belongs to its slot, the scheduled time it serves; a run started on a computer has none. The log
 * is also how a late run learns that its slot is already done. Scheduled morning runs that start after 12:00 in
 * Muscat are counted over the first ten trading days.
 *
 * @module job/run-starts
 */
import { isTradingDay } from '../engine/index.js';
import { localParts } from './calendar.js';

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
