#!/usr/bin/env node
// The weekly summary: the portfolio's value, the week's move, the mix against its targets and a health line, as one
// notification from the same engine result as the app.
//
// Usage:  node job/weekly.mjs <data folder>
//   <data folder> holds data/ (plan, settings, holdings, buys, prefs, prices, status, sleeves, push, alerts) and
//   evidence/phase-2/run-starts.csv, which the health line reads.
// Environment: ALERTS (off, log or send; off sends and writes nothing), APP_URL (the app's https address),
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT (the sender's keys and a mailto: address).
// Exit code: 0 done, or nothing to do; 1 an error; 2 wrong use.
//
// It fetches no price and sends at most one message a week: a second run in the same week, by the schedule or the
// outside starter, finds the first done and stops. Keys are never printed.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, valueSeries, moves, mondayOf, buildWeekly, RULES_VERSION } from '../engine/index.js';
import { quotesFromPrices, marketFromPrices } from './quotes.js';
import { localParts, nextBuyingDay } from './calendar.js';
import { readData, mustRead } from './files.js';
import { weekHealth, tokenDaysLeft } from './run-starts.js';
import { deliver, alertMode } from './alerts.js';
import { readAlertFiles, writeAlertFiles, reportOutcomes, vapidFrom, secretsFrom, checkVapid } from './alerts-files.js';
import { PUSH_PUBLIC_KEY } from '../app/js/config.js';
import { sendPush } from './webpush.js';
import { scrub } from './probe-tickers.mjs';

const STARTS = 'evidence/phase-2/run-starts.csv';

/**
 * The summary's text for this moment, from the stored data. Reads files and writes none.
 * @param {object} o
 * @param {string} o.root
 * @param {Date | string | number} o.now
 * @param {string} o.appUrl
 * @param {{ tokenExpiresOn?: string | null } | null} o.pushFile
 */
export function weeklyText({ root, now, appUrl, pushFile }) {
  const calendar = JSON.parse(readFileSync(new URL('./holidays-london.json', import.meta.url), 'utf8'));
  const data = {
    plan: mustRead(root, 'data/plan.json', 'plan'),
    settings: mustRead(root, 'data/settings.json', 'settings'),
    holdings: mustRead(root, 'data/holdings.json', 'holdings'),
    buys: mustRead(root, 'data/buys.json', 'buys'),
    prefs: readData(root, 'data/prefs.json', 'prefs'),
    sleeves: readData(root, 'data/sleeves.json', 'sleeves'),
  };
  const prices = mustRead(root, 'data/prices.json', 'prices');
  const status = readData(root, 'data/status.json', 'status');
  const result = run({ ...data, quotes: quotesFromPrices(data.plan, prices, /** @type {string[]} */ (calendar.holidays)), market: marketFromPrices(prices) }, { now });
  const week = moves(valueSeries({ plan: data.plan, prices, holdings: data.holdings, buys: data.buys })).week;
  const starts = existsSync(join(root, STARTS)) ? readFileSync(join(root, STARTS), 'utf8') : '';
  // No run log means nothing is known about the mornings: nothing is said, rather than "6 were late or missing".
  const { due, onTime } = starts.trim() ? weekHealth(starts, now) : { due: 0, onTime: 0 };
  const text = buildWeekly(result, {
    week, appUrl, nextBuy: nextBuyingDay(result.action[0].today_iso, /** @type {string[]} */ (calendar.holidays)),
    health: { morningsOnTime: onTime, morningsDue: due, stale: status?.stale ?? [], tokenDaysLeft: tokenDaysLeft(pushFile?.tokenExpiresOn, now) },
  });
  return { result, text };
}

/**
 * @param {object} o
 * @param {string} o.root
 * @param {Date | string | number} o.now
 * @param {Record<string, string | undefined>} o.env
 * @param {(line: string) => void} o.log
 * @param {typeof fetch} [o.fetch]  how the message is sent; a test passes a stand-in
 * @param {string} [o.appKey]  the alerts key built into the app; a test passes its own
 * @returns {Promise<{ status: 'off' | 'already-sent' | 'sent' | 'would-send' | 'failed' }>}
 */
export async function runWeekly({ root, now, env, log, fetch: send = fetch, appKey = PUSH_PUBLIC_KEY }) {
  const mode = alertMode(env);
  if (mode !== 'off') checkVapid(env, appKey);
  if (mode === 'off') { log('weekly: ALERTS is off; nothing worked out, sent or written'); return { status: 'off' }; }
  const actual = new Date(now).toISOString();
  const today = localParts(now, 'Asia/Muscat').date;

  const files = readAlertFiles(root);
  if (files.alerts?.weekly && mondayOf(files.alerts.weekly) === mondayOf(today)) {
    log(`weekly: this week's summary went out on ${files.alerts.weekly}; nothing sent`);
    return { status: 'already-sent' };
  }

  const appUrl = String(env.APP_URL);
  const { result, text } = weeklyText({ root, now, appUrl, pushFile: files.pushFile });

  /** @type {import('./alerts.js').Message} */
  const message = { kind: 'weekly', title: text.short.title, body: text.short.body, full: text.full, tag: 'weekly', patch: { weekly: today }, funds: [], market: null, planned: null };
  const vapid = vapidFrom(env);
  const subscription = files.pushFile?.subscription ?? null;
  const outcomes = await deliver([message], {
    mode, subscription, vapid, appUrl, now: new Date(now).getTime(),
    send: (sub, body, o) => sendPush(sub, body, { ...o, fetch: send }),
  });
  writeAlertFiles(root, files, outcomes, { result: { ...result, rules_version: RULES_VERSION }, now: actual });
  reportOutcomes(mode, outcomes, { subscribed: Boolean(subscription), keyed: Boolean(vapid) }, log);
  return { status: outcomes[0].status === 'failed' ? 'failed' : outcomes[0].status };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const [root] = process.argv.slice(2);
  const env = process.env;
  if (!root) {
    console.error('usage: node job/weekly.mjs <data folder>');
    process.exitCode = 2;
  } else {
    const secrets = secretsFrom(env, root);
    try {
      await runWeekly({ root, now: new Date(), env, log: (line) => console.log(scrub(line, secrets)) });
    } catch (e) {
      console.error(scrub(String(e instanceof Error ? e.stack : e), secrets));
      process.exitCode = 1;
    }
  }
}
