/**
 * The run-start log: when each run was meant to start and when it did. A run started by hand has no planned
 * time. Scheduled morning runs that start after 12:00 in Muscat are counted over the first ten trading days.
 *
 * @module job/run-starts
 */
import { isTradingDay } from '../engine/index.js';
import { localParts } from './calendar.js';

export const HEADER = 'job,trigger,planned_start,actual_start,delay_minutes';

/**
 * @param {string} csv the log so far, or an empty string
 * @param {{ job: string, trigger: string, planned: string | null, actual: string }} run
 * @returns {string}
 */
export function appendRunStart(csv, { job, trigger, planned, actual }) {
  const delay = planned ? String(Math.round((Date.parse(actual) - Date.parse(planned)) / 60000)) : '';
  return (csv || HEADER + '\n') + [job, trigger.replace(/[^a-z_]/gi, ''), planned ?? '', actual, delay].join(',') + '\n';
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
