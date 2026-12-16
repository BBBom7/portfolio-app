/**
 * The three alert files, read and written the same way by every job that sends: `data/alerts.json` (what was alerted
 * and the flag for an ended subscription), `data/push.json` (the phone's subscription) and `data/alert-log.json` (every
 * alert sent or that would be sent). Each file is checked against its schema before it is written.
 *
 * @module job/alerts-files
 * @import { Result } from '../engine/types.js'
 * @import { AlertsFile, Outcome } from './alerts.js'
 */
import { readFileSync } from 'node:fs';
import { createECDH } from 'node:crypto';
import { join } from 'node:path';
import { readData, writeText, formatJson } from './files.js';
import { check } from './schema.js';
import { reconcile, nextAlerts, nextPush, logEntries } from './alerts.js';
import { b64u } from './webpush.js';

/**
 * @param {string} root
 * @returns {{ stored: AlertsFile | null, alerts: AlertsFile | null, pushFile: any, log: any[] }}
 *   `alerts` is the stored state with the ended-subscription flag cleared when the owner has subscribed again. All three
 *   files are read and checked here, so a bad one stops a job before it asks for a price or sends anything.
 */
export function readAlertFiles(root) {
  const stored = readData(root, 'data/alerts.json', 'alerts');
  const pushFile = readData(root, 'data/push.json', 'push');
  const log = readData(root, 'data/alert-log.json', 'alert-log') ?? [];
  return { stored, alerts: reconcile(stored, pushFile), pushFile, log };
}

/**
 * Writes what a delivery changed: the alert state, the push file when its subscription ended, and the log.
 * @param {string} root
 * @param {ReturnType<typeof readAlertFiles>} before
 * @param {Outcome[]} outcomes
 * @param {{ result: Result, now: string }} o  `now` is the run's start, ISO
 */
export function writeAlertFiles(root, { stored, alerts, pushFile, log }, outcomes, { result, now }) {
  const state = nextAlerts(alerts, outcomes, now) ?? (alerts !== stored ? alerts : null);
  if (state) writeText(root, 'data/alerts.json', formatJson(check('alerts', state, 'new data/alerts.json')));
  const sub = nextPush(pushFile, outcomes, now);
  if (sub) writeText(root, 'data/push.json', formatJson(check('push', sub, 'new data/push.json')));
  const entries = logEntries(outcomes, { result, now });
  if (entries.length) {
    writeText(root, 'data/alert-log.json', formatJson(check('alert-log', [...log, ...entries], 'new data/alert-log.json')));
  }
}

/**
 * What a job says about a delivery, without an address, a key or a text.
 * @param {'log' | 'send'} mode
 * @param {Outcome[]} outcomes
 * @param {{ subscribed: boolean, keyed: boolean }} has
 * @param {(line: string) => void} log
 */
export function reportOutcomes(mode, outcomes, { subscribed, keyed }, log) {
  log(`alerts (${mode}): ${outcomes.map((o) => `${o.message.kind} ${o.status}`).join(', ') || 'nothing new'}`);
  if (mode === 'send' && outcomes.length && !subscribed) log("alerts: no push subscription yet; turn alerts on in the app's Info");
  if (mode === 'send' && outcomes.length && !keyed) log('::warning::VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT are not all set: nothing was sent');
  const ended = outcomes.find((o) => o.gone !== undefined);
  if (ended) log(`::warning::The phone's push subscription has ended (HTTP ${ended.gone}). Turn alerts on again in the app's Info.`);
  for (const o of outcomes) {
    if (o.status === 'failed' && o.gone === undefined) log(`::warning::The ${o.message.kind} alert was not delivered (HTTP ${o.http || 'no answer'}) and will be tried again at the next run.`);
  }
}

/**
 * The sender's keys from the environment, or null when any is missing.
 * @param {Record<string, string | undefined>} env
 */
export const vapidFrom = (env) => (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
  ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT } : null);

/**
 * Everything a job that sends must never print: the sender's keys and the phone's push address. Every entry point
 * scrubs its output with this list, so a fault inside the sender can never put one on a log.
 * @param {Record<string, string | undefined>} env
 * @param {string} root
 * @returns {string[]}
 */
export function secretsFrom(env, root) {
  /** @type {string[]} */
  const secrets = [env.VAPID_PRIVATE_KEY, env.VAPID_PUBLIC_KEY].filter((s) => Boolean(s)).map(String);
  try {
    const endpoint = JSON.parse(readFileSync(join(root, 'data/push.json'), 'utf8'))?.subscription?.endpoint;
    if (typeof endpoint === 'string' && endpoint) secrets.push(endpoint);
  } catch { /* no push file, or one that is not readable: nothing more to hide */ }
  return secrets;
}

/**
 * Refuses to go on when the sender's keys cannot work, so the run says why at once and never sends a message a push
 * service would turn away: the public key must be the private key's own, and the key built into the app must be the same one,
 * or no phone that subscribed through the app can be reached. Nothing is printed but the reason. Missing keys are not an
 * error here: the run reports them and sends nothing.
 * @param {Record<string, string | undefined>} env
 * @param {string} appKey  the public key in app/js/config.js; empty when the app has none yet
 */
export function checkVapid(env, appKey) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  let derived;
  try {
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(b64u.decode(env.VAPID_PRIVATE_KEY));
    derived = b64u.encode(ecdh.getPublicKey());
  } catch {
    throw new Error('VAPID_PRIVATE_KEY is not a valid private key: VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not a pair');
  }
  if (derived !== env.VAPID_PUBLIC_KEY) throw new Error('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are not a pair: make the keys again and store both');
  if (appKey && appKey !== env.VAPID_PUBLIC_KEY) throw new Error('VAPID_PUBLIC_KEY is not the key in app/js/config.js, so phones that subscribed through the app would be refused');
}
