#!/usr/bin/env node
// The scheduled price jobs.
//
// Usage:  node job/run.mjs <night|morning> <data folder>
//   <data folder> holds data/ (plan, settings, holdings, buys, prefs, prices, status, bars) and receives
//   evidence/phase-2/ (run starts; the morning run also writes performance readings).
// Environment: EODHD_API_KEY (needed), ALPHAVANTAGE_API_KEY (without it there is no cross-check),
//   APP_COMMIT (recorded in status.json), GITHUB_EVENT_NAME ("schedule" and "workflow_dispatch" runs belong to
//   their slot and skip it when a run already did it; without it the run is local, has no slot and always runs).
// Exit code: 0 done, or the slot was already done; 1 every request to the first source failed, or an error;
//   2 wrong use or no key.
//
// Neither job sends anything. Keys are never printed.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RULES_VERSION } from '../engine/index.js';
import { plannedStart } from './calendar.js';
import { check } from './schema.js';
import { readData, mustRead, writeText, formatJson } from './files.js';
import { fetchPrices } from './fetch-prices.js';
import { morningDips, performanceReadings } from './morning.js';
import { appendRunStart, lateMornings, slotDone } from './run-starts.js';
import { createEodhd } from './providers/eodhd.js';
import { createAlphaVantage } from './providers/alphavantage.js';
import { scrub } from './probe-tickers.mjs';

/** @import { Provider } from './providers/http.js' */

const STARTS = 'evidence/phase-2/run-starts.csv';
const READINGS = 'evidence/phase-2/performance-readings';
/** Runs started by GitHub, by its schedule or by the outside starter (B, December 12, 2026), serve a slot. */
const SLOTTED = new Set(['schedule', 'workflow_dispatch']);

/**
 * @param {object} options
 * @param {'night' | 'morning'} options.job
 * @param {string} options.root
 * @param {Date | string | number} options.now
 * @param {Record<string, string | undefined>} options.env
 * @param {Provider & { currency: (ticker: string) => Promise<string> }} options.primary
 * @param {Provider | null} options.cross
 * @param {(line: string) => void} options.log
 * @returns {Promise<{ exitCode: number, dips: { eligible: string[], blocked: string[] } | null }>}
 */
export async function runJob({ job, root, now, env, primary, cross, log }) {
  const calendar = JSON.parse(readFileSync(new URL('./holidays-london.json', import.meta.url), 'utf8'));
  const holidays = /** @type {string[]} */ (calendar.holidays);
  const actual = new Date(now).toISOString();
  const trigger = env.GITHUB_EVENT_NAME || 'manual';
  const planned = SLOTTED.has(trigger) ? plannedStart(job, now) : null;
  if (actual.slice(0, 10) > calendar.covers.to) log(`::warning::The London holiday list ends ${calendar.covers.to}. Add the next years.`);

  // A late run whose slot another run already did asks for nothing and writes nothing.
  const startsFile = join(root, STARTS);
  const startsBefore = existsSync(startsFile) ? readFileSync(startsFile, 'utf8') : '';
  const done = planned ? slotDone(startsBefore, job, planned) : null;
  if (done) {
    log(`${job}: the run due ${planned} was done by ${done.trigger} at ${done.actual}; nothing asked, nothing written`);
    return { exitCode: 0, dips: null };
  }

  // Everything is read and checked before the first request.
  const data = {
    plan: mustRead(root, 'data/plan.json', 'plan'),
    settings: mustRead(root, 'data/settings.json', 'settings'),
    holdings: mustRead(root, 'data/holdings.json', 'holdings'),
    buys: mustRead(root, 'data/buys.json', 'buys'),
    prefs: readData(root, 'data/prefs.json', 'prefs'),
  };
  const tickers = /** @type {string[]} */ (data.plan.map((/** @type {{ ticker: string }} */ p) => p.ticker));
  const prices = mustRead(root, 'data/prices.json', 'prices');
  const status = readData(root, 'data/status.json', 'status');
  const bars = Object.fromEntries(['SPX', ...tickers].map((s) => [s, readData(root, `data/bars/${s}.json`, 'bars') ?? []]));

  const result = await fetchPrices({ plan: data.plan, holidays, now, primary, cross, prices, bars, status, log });
  const newStatus = {
    lastRun: actual, plannedStart: planned, actualStart: actual,
    providers: result.state.providers, callsUsed: result.state.callsUsed,
    engineVersion: RULES_VERSION, appCommit: env.APP_COMMIT || null,
    stale: result.state.stale, held: result.state.held, review: result.state.review,
  };

  // Every output is checked before any is written.
  check('prices', result.prices, 'new data/prices.json');
  check('status', newStatus, 'new data/status.json');
  const barFiles = Object.entries(result.bars).filter(([, rows]) => rows.length);
  for (const [symbol, rows] of barFiles) check('bars', rows, `new data/bars/${symbol}.json`);

  writeText(root, 'data/prices.json', formatJson(result.prices));
  for (const [symbol, rows] of barFiles) writeText(root, `data/bars/${symbol}.json`, formatJson(rows));
  writeText(root, 'data/status.json', formatJson(newStatus));

  const starts = appendRunStart(startsBefore, { job, trigger, planned, actual, result: result.failedAll ? 'failed' : 'done' });
  writeText(root, STARTS, starts);

  /** @type {{ eligible: string[], blocked: string[] } | null} */
  let dips = null;
  if (job === 'morning') {
    const readings = performanceReadings(result.prices, tickers, holidays);
    if (readings) writeText(root, `${READINGS}/${readings.date}.json`, formatJson(readings));
    const found = morningDips(data, result.prices, result.state, holidays, now);
    dips = { eligible: found.eligible.map((d) => d.ticker), blocked: found.blocked };
    log(`dips: ${found.eligible.map((d) => `${d.ticker} level ${d.level}`).join(', ') || 'none'}; `
      + `held back: ${found.blocked.join(', ') || 'none'}; nothing is sent`);
    const { days, late } = lateMornings(starts, holidays);
    if (late > 2) log(`::warning::${late} of the first ${days} trading-day morning runs started after 12:00 Muscat time. Add an outside timer.`);
  }

  const { eodhd, alphavantage } = result.state.callsUsed;
  log(`${job}: prices as of ${result.prices.asOf ?? 'none'}; calls today: first source ${eodhd}, second ${alphavantage}; `
    + `stale ${result.state.stale.length}, held ${result.state.held.length}, review ${result.state.review.length}`);
  return { exitCode: result.failedAll ? 1 : 0, dips };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const [job, root] = process.argv.slice(2);
  const env = process.env;
  const eodKey = env.EODHD_API_KEY, avKey = env.ALPHAVANTAGE_API_KEY;
  if ((job !== 'night' && job !== 'morning') || !root) {
    console.error('usage: node job/run.mjs <night|morning> <data folder>');
    process.exitCode = 2;
  } else if (!eodKey) {
    console.error('EODHD_API_KEY is not set');
    process.exitCode = 2;
  } else {
    const secrets = [eodKey, avKey, encodeURIComponent(eodKey), avKey && encodeURIComponent(avKey)];
    const log = (/** @type {string} */ line) => console.log(scrub(line, secrets));
    if (!avKey) log('::warning::ALPHAVANTAGE_API_KEY is not set: no cross-check this run');
    try {
      const { exitCode } = await runJob({
        job, root, now: new Date(), env, log,
        primary: createEodhd({ key: eodKey }), cross: avKey ? createAlphaVantage({ key: avKey }) : null,
      });
      process.exitCode = exitCode;
    } catch (e) {
      console.error(scrub(String(e instanceof Error ? e.stack : e), secrets));
      process.exitCode = 1;
    }
  }
}
