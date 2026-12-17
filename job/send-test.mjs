#!/usr/bin/env node
// A test notification, sent by hand before the real alerts start: the dip alert, the buy-day reminder or the weekly
// summary, built from today's stored data the way the real one is, with "Test:" in front. It checks the whole way to
// the phone. It writes nothing and uses nothing up, so the real alert still comes.
//
// Usage:  node job/send-test.mjs <dip|reminder|weekly> <data folder>
// Environment: APP_URL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (as for the alerts). ALERTS is not read.
// Exit code: 0 sent; 1 not delivered, or an error; 2 wrong use.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { run, buildAlert, buildReminder, TITLE } from '../engine/index.js';
import { quotesFromPrices, marketFromPrices } from './quotes.js';
import { readData, mustRead } from './files.js';
import { alertBlocked } from './fetch-prices.js';
import { deliver, DIP_TAP } from './alerts.js';
import { muscatSession } from './calendar.js';
import { reportOutcomes, vapidFrom, secretsFrom, checkVapid } from './alerts-files.js';
import { PUSH_PUBLIC_KEY } from '../app/js/config.js';
import { weeklyText } from './weekly.mjs';
import { sendPush } from './webpush.js';
import { scrub } from './probe-tickers.mjs';

const KINDS = ['dip', 'reminder', 'weekly'];

/**
 * @param {object} o
 * @param {'dip' | 'reminder' | 'weekly'} o.kind
 * @param {string} o.root
 * @param {Date | string | number} o.now
 * @param {Record<string, string | undefined>} o.env
 * @param {(line: string) => void} o.log
 * @param {typeof fetch} [o.fetch]
 * @param {string} [o.appKey]  the alerts key built into the app; a test passes its own
 * @returns {Promise<{ status: 'sent' | 'failed', title: string, body: string }>}
 */
export async function runTest({ kind, root, now, env, log, fetch: send = fetch, appKey = PUSH_PUBLIC_KEY }) {
  if (!KINDS.includes(kind)) throw new Error('the kind of test must be dip, reminder or weekly');
  const appUrl = String(env.APP_URL ?? '');
  if (!appUrl.startsWith('https://')) throw new Error("APP_URL must be the app's https address, so a tap on the notification opens the app");
  const vapid = vapidFrom(env);
  if (!vapid) throw new Error('VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must all be set');
  checkVapid(env, appKey);
  const pushFile = readData(root, 'data/push.json', 'push');
  if (!pushFile?.subscription) throw new Error('There is no push subscription yet. Open CapitalOS from the Home Screen and tap Turn On Alerts in Info first.');

  let title = TITLE, body, opens;
  if (kind === 'weekly') {
    ({ title, body } = weeklyText({ root, now, appUrl, pushFile }).text.short);
  } else {
    const calendar = JSON.parse(readFileSync(new URL('./holidays-london.json', import.meta.url), 'utf8'));
    const holidays = /** @type {string[]} */ (calendar.holidays);
    const data = {
      plan: mustRead(root, 'data/plan.json', 'plan'), settings: mustRead(root, 'data/settings.json', 'settings'),
      holdings: mustRead(root, 'data/holdings.json', 'holdings'), buys: mustRead(root, 'data/buys.json', 'buys'),
      prefs: readData(root, 'data/prefs.json', 'prefs'), sleeves: readData(root, 'data/sleeves.json', 'sleeves'),
    };
    const prices = mustRead(root, 'data/prices.json', 'prices');
    const status = readData(root, 'data/status.json', 'status');
    const result = run({ ...data, quotes: quotesFromPrices(data.plan, prices, holidays), market: marketFromPrices(prices) }, { now });
    if (kind === 'reminder') {
      const reminder = buildReminder(result, { appUrl, holidays, state: null, force: true, session: muscatSession(result.action[0].today_iso) }).short;
      ({ title, body } = /** @type {{ title: string, body: string }} */ (reminder));
    } else {
      const blocked = status ? alertBlocked(status) : new Set();
      const alert = buildAlert({ ...result, dips: result.dips.filter((d) => !blocked.has(d.ticker)) }, { state: null, appUrl });
      if (alert.short) ({ title, body } = alert.short);
      else body = 'No fund is in a dip today. This checks that alerts reach this phone.';
      opens = DIP_TAP;
    }
  }
  title = `Test: ${title}`;

  const message = { kind, title, body, full: `${title}\n${body}`, tag: 'test', patch: {}, funds: [], market: null, planned: null, ...(opens ? { opens } : {}) };
  const outcomes = await deliver([message], {
    mode: 'send', subscription: pushFile.subscription, vapid, appUrl, now: new Date(now).getTime(),
    send: (sub, text, o) => sendPush(sub, text, { ...o, fetch: send }),
  });
  reportOutcomes('send', outcomes, { subscribed: true, keyed: true }, log);
  return { status: outcomes[0].status === 'sent' ? 'sent' : 'failed', title, body };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const [kind, root] = process.argv.slice(2);
  const env = process.env;
  if (!KINDS.includes(String(kind)) || !root) {
    console.error('usage: node job/send-test.mjs <dip|reminder|weekly> <data folder>');
    process.exitCode = 2;
  } else {
    const secrets = secretsFrom(env, root);
    try {
      const { status } = await runTest({ kind: /** @type {'dip' | 'reminder' | 'weekly'} */ (kind), root, now: new Date(), env, log: (line) => console.log(scrub(line, secrets)) });
      process.exitCode = status === 'sent' ? 0 : 1;
    } catch (e) {
      console.error(scrub(e instanceof Error ? e.message : String(e), secrets));
      process.exitCode = 1;
    }
  }
}
