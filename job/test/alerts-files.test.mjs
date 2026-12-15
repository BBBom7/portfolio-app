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
