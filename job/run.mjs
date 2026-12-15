#!/usr/bin/env node
// The scheduled price jobs.
//
// Usage:  node job/run.mjs <night|morning> <data folder>
//   <data folder> holds data/ (plan, settings, holdings, buys, prefs, prices, status, bars) and receives
//   evidence/phase-2/ (run starts; the morning run also writes performance readings).
// Environment: EODHD_API_KEY (needed), ALPHAVANTAGE_API_KEY (without it there is no cross-check),
//   APP_COMMIT (recorded in status.json), GITHUB_EVENT_NAME ("schedule" and "workflow_dispatch" runs belong to
//   their slot and skip it when a run already did it; without it the run is local, has no slot and always runs).
//   Morning run only, and only when ALERTS is set (Phase 5): ALERTS=log (work out and log the alerts, send nothing) or
//   ALERTS=send (send them); APP_URL (the app's https address, needed with ALERTS); VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and
//   VAPID_SUBJECT (the sender's keys and a mailto: address). Without ALERTS the run sends and writes no alert.
// Exit code: 0 done, or the slot was already done; 1 every request to the first source failed, or an error;
//   2 wrong use or no key.
//
// The night fetch sends nothing. The morning run sends only what ALERTS asks for. Keys are never printed.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RULES_VERSION } from '../engine/index.js';
import { plannedStart } from './calendar.js';
import { check } from './schema.js';
import { readData, mustRead, writeText, formatJson } from './files.js';
import { fetchPrices, alertBlocked } from './fetch-prices.js';
import { morningDips, performanceReadings } from './morning.js';
import { planMorning, deliver, nextAlerts, nextPush, logEntries, reconcile } from './alerts.js';
import { sendPush } from './webpush.js';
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
 * What the morning run does about alerts, checked before the first request so a wrong setting costs nothing.
 * @param {Record<string, string | undefined>} env
 * @returns {'off' | 'log' | 'send'}
 */
function alertMode(env) {
  const mode = env.ALERTS || 'off';
  if (mode !== 'off' && mode !== 'log' && mode !== 'send') throw new Error('ALERTS must be off, log or send');
  if (mode !== 'off' && !String(env.APP_URL).startsWith('https://')) throw new Error('APP_URL must be the app\'s https address when ALERTS is on, so a tap on a notification opens the app');
  return mode;
}

/**
 * @param {object} options
 * @param {'night' | 'morning'} options.job
 * @param {string} options.root
 * @param {Date | string | number} options.now
 * @param {Record<string, string | undefined>} options.env
 * @param {Provider & { currency: (ticker: string) => Promise<string> }} options.primary
 * @param {Provider | null} options.cross
 * @param {(line: string) => void} options.log
 * @param {typeof fetch} [options.fetch]  how a push message is sent; a test passes a stand-in
 * @returns {Promise<{ exitCode: number, dips: { eligible: string[], blocked: string[] } | null, alerts: Array<{ kind: string, status: string }> | null }>}
 */
export async function runJob({ job, root, now, env, primary, cross, log, fetch: send = fetch }) {
  const mode = job === 'morning' ? alertMode(env) : 'off';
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
    return { exitCode: 0, dips: null, alerts: null };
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
  /** @type {Array<{ kind: string, status: string }> | null} */
  let alerts = null;
  if (job === 'morning') {
    const readings = performanceReadings(result.prices, tickers, holidays);
    if (readings) writeText(root, `${READINGS}/${readings.date}.json`, formatJson(readings));
    const found = morningDips(data, result.prices, result.state, holidays, now);
    dips = { eligible: found.eligible.map((d) => d.ticker), blocked: found.blocked };
    log(`dips: ${found.eligible.map((d) => `${d.ticker} level ${d.level}`).join(', ') || 'none'}; `
      + `held back: ${found.blocked.join(', ') || 'none'}${mode === 'off' ? '; nothing is sent' : ''}`);
    if (mode !== 'off') alerts = await sendMorning({ root, found, state: result.state, mode, env, actual, now, holidays, log, send });
    const { days, late } = lateMornings(starts, holidays);
    if (late > 2) log(`::warning::${late} of the first ${days} trading-day morning runs started after 12:00 Muscat time. Add an outside timer.`);
  }

  const { eodhd, alphavantage } = result.state.callsUsed;
  log(`${job}: prices as of ${result.prices.asOf ?? 'none'}; calls today: first source ${eodhd}, second ${alphavantage}; `
    + `stale ${result.state.stale.length}, held ${result.state.held.length}, review ${result.state.review.length}`);
  return { exitCode: result.failedAll ? 1 : 0, dips, alerts };
}

/**
 * Plans, delivers and records the morning's alerts, and leaves the files as they should be: the alert state, the
 * push file when its subscription has ended, and the log. A message that did not arrive is not used up.
 *
 * @param {object} o
 * @param {string} o.root
 * @param {ReturnType<typeof morningDips>} o.found
 * @param {import('./fetch-prices.js').State} o.state
 * @param {'log' | 'send'} o.mode
 * @param {Record<string, string | undefined>} o.env
 * @param {string} o.actual  the start, ISO
 * @param {Date | string | number} o.now
 * @param {string[]} o.holidays
 * @param {(line: string) => void} o.log
 * @param {typeof fetch} o.send
 * @returns {Promise<Array<{ kind: string, status: string }>>}
 */
async function sendMorning({ root, found, state, mode, env, actual, now, holidays, log, send }) {
  const stored = readData(root, 'data/alerts.json', 'alerts');
  const pushFile = readData(root, 'data/push.json', 'push');
  const alerts = reconcile(stored, pushFile);
  const messages = planMorning({ result: found.result, blocked: alertBlocked(state), alerts, appUrl: String(env.APP_URL), holidays });
  const vapid = env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
    ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT } : null;
  const subscription = pushFile?.subscription ?? null;
  const outcomes = await deliver(messages, {
    mode, subscription, vapid, appUrl: String(env.APP_URL), now: new Date(now).getTime(),
    send: (sub, text, o) => sendPush(sub, text, { ...o, fetch: send }),
  });

  const nextState = nextAlerts(alerts, outcomes, actual) ?? (alerts !== stored ? alerts : null);
  if (nextState) writeText(root, 'data/alerts.json', formatJson(check('alerts', nextState, 'new data/alerts.json')));
  const nextSub = nextPush(pushFile, outcomes, actual);
  if (nextSub) writeText(root, 'data/push.json', formatJson(check('push', nextSub, 'new data/push.json')));
  const entries = logEntries(outcomes, { result: found.result, now: actual });
  if (entries.length) {
    const log0 = readData(root, 'data/alert-log.json', 'alert-log') ?? [];
    writeText(root, 'data/alert-log.json', formatJson(check('alert-log', [...log0, ...entries], 'new data/alert-log.json')));
  }

  log(`alerts (${mode}): ${outcomes.map((o) => `${o.message.kind} ${o.status}`).join(', ') || 'nothing new'}`);
  if (mode === 'send' && messages.length && !subscription) log('alerts: no push subscription yet; turn alerts on in the app\'s Info');
  if (mode === 'send' && messages.length && !vapid) log('::warning::VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are not all set: nothing was sent');
  const ended = outcomes.find((o) => o.gone !== undefined);
  if (ended) log(`::warning::The phone's push subscription has ended (HTTP ${ended.gone}). Turn alerts on again in the app's Info.`);
  for (const o of outcomes) {
    if (o.status === 'failed' && o.gone === undefined) log(`::warning::The ${o.message.kind} alert was not delivered (HTTP ${o.http || 'no answer'}) and will be tried again at the next run.`);
  }
  return outcomes.map((o) => ({ kind: o.message.kind, status: o.status }));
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
