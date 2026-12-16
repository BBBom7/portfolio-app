// What every job that sends must never print, and the alert files' reading. Made-up values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { secretsFrom, readAlertFiles } from '../alerts-files.js';
import { scrub } from '../probe-tickers.mjs';

const ENDPOINT = 'https://push.example.test/send/very-private-address';

/** @param {import('node:test').TestContext} t @param {Record<string, unknown>} files */
function dataRepo(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'alert-files-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'data'));
  for (const [name, value] of Object.entries(files)) writeFileSync(join(root, 'data', name), typeof value === 'string' ? value : JSON.stringify(value));
  return root;
}

test('the secrets are the sender\'s keys and the push address, so every entry point can scrub them from what it prints', (t) => {
  const root = dataRepo(t, { 'push.json': { subscription: { endpoint: ENDPOINT, keys: { p256dh: 'a', auth: 'b' } }, savedAt: 'x' } });
  const secrets = secretsFrom({ VAPID_PRIVATE_KEY: 'PrivateMadeUp', VAPID_PUBLIC_KEY: 'PublicMadeUp', VAPID_SUBJECT: 'mailto:owner@example.test' }, root);
  assert.deepEqual(secrets, ['PrivateMadeUp', 'PublicMadeUp', ENDPOINT]);
  const printed = scrub(`failed for ${ENDPOINT} with PrivateMadeUp`, secrets);
  assert.doesNotMatch(printed, /very-private-address|PrivateMadeUp/);
});

test('with no push file, a broken one, or no keys set, the list is what there is and nothing throws', (t) => {
  const none = dataRepo(t, {});
  assert.deepEqual(secretsFrom({}, none), []);
  assert.deepEqual(secretsFrom({ VAPID_PRIVATE_KEY: 'k' }, none), ['k']);
  const broken = dataRepo(t, { 'push.json': '{ not json' });
  assert.deepEqual(secretsFrom({ VAPID_PRIVATE_KEY: 'k' }, broken), ['k']);
  const ended = dataRepo(t, { 'push.json': { subscription: null, savedAt: 'x' } });
  assert.deepEqual(secretsFrom({}, ended), []);
});

test('reading the alert files checks all three, and a missing one is an empty one', (t) => {
  const empty = dataRepo(t, {});
  assert.deepEqual(readAlertFiles(empty), { stored: null, alerts: null, pushFile: null, log: [] });
  const bad = dataRepo(t, { 'alert-log.json': [{ date: 'soon' }] });
  assert.throws(() => readAlertFiles(bad), /alert-log.*does not match its schema/);
});

// ---- the sender's keys must be a pair, and the app's key must be the same one ----

import { checkVapid } from '../alerts-files.js';
import { generateVapidKeys } from '../webpush.js';

test('the keys are checked as a pair before anything is sent: a public key that is not the private key\'s is refused, in plain words and without printing either', () => {
  const a = generateVapidKeys(), b = generateVapidKeys();
  const env = { VAPID_PUBLIC_KEY: a.publicKey, VAPID_PRIVATE_KEY: a.privateKey, VAPID_SUBJECT: 'mailto:owner@example.test' };
  assert.doesNotThrow(() => checkVapid(env, ''));
  assert.doesNotThrow(() => checkVapid(env, a.publicKey));
  assert.throws(() => checkVapid({ ...env, VAPID_PUBLIC_KEY: b.publicKey }, ''), (/** @type {any} */ e) => /not a pair/.test(e.message) && !e.message.includes(a.privateKey) && !e.message.includes(b.publicKey));
  assert.throws(() => checkVapid({ ...env, VAPID_PRIVATE_KEY: 'not a key' }, ''), /not a pair|not a valid/);
});

test('the key in the app must be the one in the secrets, or no phone that subscribed through the app could be reached', () => {
  const a = generateVapidKeys(), other = generateVapidKeys();
  const env = { VAPID_PUBLIC_KEY: a.publicKey, VAPID_PRIVATE_KEY: a.privateKey, VAPID_SUBJECT: 'mailto:owner@example.test' };
  assert.throws(() => checkVapid(env, other.publicKey), (/** @type {any} */ e) => /app\/js\/config\.js/.test(e.message) && !e.message.includes(a.publicKey) && !e.message.includes(other.publicKey));
});

test('with keys missing nothing is checked: the run says so itself and sends nothing', () => {
  assert.doesNotThrow(() => checkVapid({}, 'anything'));
  assert.doesNotThrow(() => checkVapid({ VAPID_PUBLIC_KEY: 'only the public one' }, ''));
});
