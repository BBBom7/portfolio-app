// The test send and the key maker, which B runs by hand before the real alerts start. A test send writes nothing and
// uses nothing up. Made-up funds; the push service is a stand-in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createECDH, randomBytes } from 'node:crypto';
import { runTest } from '../send-test.mjs';
import { generateVapidKeys, b64u } from '../webpush.js';
import { market, PLAN, run as fetchRun } from './helpers.mjs';

const APP_URL = 'https://example.test/app/';
const ENDPOINT = 'https://push.example.test/send/very-private-address';
const KEYS = generateVapidKeys();
const ENV = { APP_URL, VAPID_PUBLIC_KEY: KEYS.publicKey, VAPID_PRIVATE_KEY: KEYS.privateKey, VAPID_SUBJECT: 'mailto:owner@example.test' };
const NOW = '2027-03-06T06:11:00Z';   // a Saturday: no buy day, the month is not due

/** DEMB loses 15% over its last ten days, 1.5% a day. */
function withDip(/** @type {string} */ to) {
  const bars = market(to);
  const n = bars.DEMB.length;
  bars.DEMB = bars.DEMB.map((b, i) => {
    const k = Math.max(0, i - (n - 11));
    const f = 1 - 0.015 * k;
    return k ? { ...b, open: /** @type {number} */ (b.open) * f, high: /** @type {number} */ (b.high) * f, low: /** @type {number} */ (b.low) * f, close: Math.round(b.close * f * 100) / 100 } : b;
  });
  return bars;
}

/** @param {import('node:test').TestContext} t @param {{ dip?: boolean, push?: boolean }} [o] */
async function dataRepo(t, { dip = true, push = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'send-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'data'));
  const { prices } = await fetchRun({ now: NOW, bars: dip ? withDip('2027-03-05') : market('2027-03-05') });
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const files = {
    plan: PLAN, settings: { monthly_usd: 600, first_buy_usd: 600 }, prefs: { monthly_usd: null },
    holdings: [{ ticker: 'DEMA', shares: 60 }, { ticker: 'DEMB', shares: 10 }, { ticker: 'DEMC', shares: 40 }],
    buys: [{ id: 'b1', date: '2027-03-01', ticker: 'DEMA', shares: 5, price: 100, fee: 2, how: 'filled' }], prices,
    ...(push ? { push: { subscription: { endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: b64u.encode(ecdh.getPublicKey()), auth: b64u.encode(randomBytes(16)) } }, savedAt: '2027-03-01T08:00:00.000Z', tokenExpiresOn: '2027-05-11' } } : {}),
  };
  for (const [name, value] of Object.entries(files)) writeFileSync(join(root, 'data', `${name}.json`), JSON.stringify(value));
  return root;
}

/** @param {number} status */
function service(status) {
  /** @type {string[]} */
  const urls = [];
  /** @type {typeof fetch} */
  const fetchImpl = async (url) => { urls.push(String(url)); return new Response(null, { status }); };
  return { fetch: fetchImpl, urls };
}

/** @param {string} root @param {'dip' | 'reminder' | 'weekly'} kind @param {{ env?: Record<string, string>, push?: ReturnType<typeof service> }} [o] */
async function send(root, kind, { env = ENV, push = service(201) } = {}) {
  /** @type {string[]} */
  const log = [];
  const result = await runTest({ kind, root, now: NOW, env, log: (l) => log.push(l), fetch: push.fetch, appKey: KEYS.publicKey });
  return { ...result, log, sent: push.urls };
}

test('a test dip alert is the real one for today\'s data, marked as a test, sent once', async (t) => {
  const root = await dataRepo(t);
  const r = await send(root, 'dip');
  assert.deepEqual(r.sent, [ENDPOINT]);
  assert.equal(r.status, 'sent');
  // the alert's own title, marked as a test, and its own text, with no advice line (B, 17 Dec 2026)
  assert.match(r.title, /^Test: DEMB dipped \d+% in a month$/);
  assert.match(r.body, /^(A very good price\. |An exceptional price, rare for this fund\. )?Optional(: add| extra buy:) .* spare cash only\.$/);
  assert.doesNotMatch(r.title + r.body, /General information/);
});

test('with no fund in a dip, the test says so and still checks that the phone gets it', async (t) => {
  const root = await dataRepo(t, { dip: false });
  const r = await send(root, 'dip');
  assert.equal(r.status, 'sent');
  assert.equal(r.title, 'Test: CapitalOS');
  assert.equal(r.body, 'No fund is in a dip today. This checks that alerts reach this phone.');
});

test('a test buy-day reminder is built whatever the day, and a test weekly summary from the same figures as the real one', async (t) => {
  const root = await dataRepo(t);
  const reminder = await send(root, 'reminder');
  assert.match(reminder.title, /^Test: Buy day: /);
  assert.match(reminder.body, /^Place (it|them|the rest) in IBKR between \d\d:\d\d and \d\d:\d\d today\. The order tickets are in the app\.$/);
  const weekly = await send(root, 'weekly');
  assert.match(weekly.title, /^Test: (Nothing to do this week|This month.s buy is still to do)$/);
  assert.match(weekly.body, /^Portfolio \$[\d,]+/);
  assert.doesNotMatch(reminder.body + weekly.body, /General information/);
  assert.equal(weekly.sent.length, 1);
});

test('a test writes nothing and uses nothing up, so the real alert still comes', async (t) => {
  const root = await dataRepo(t);
  const before = readdirSync(join(root, 'data')).sort();
  await send(root, 'dip');
  await send(root, 'reminder');
  assert.deepEqual(readdirSync(join(root, 'data')).sort(), before);
  assert.equal(existsSync(join(root, 'data/alerts.json')), false);
  assert.equal(existsSync(join(root, 'data/alert-log.json')), false);
});

test('without a subscription, or without the app address or keys, the test stops with a plain sentence before any request', async (t) => {
  const none = await dataRepo(t, { push: false });
  await assert.rejects(send(none, 'dip'), /no push subscription.*Turn On Alerts/s);
  const root = await dataRepo(t);
  const push = service(201);
  await assert.rejects(send(root, 'dip', { env: { ...ENV, APP_URL: '' }, push }), /APP_URL/);
  await assert.rejects(send(root, 'dip', { env: { APP_URL }, push }), /VAPID/);
  assert.deepEqual(push.urls, []);
  await assert.rejects(send(root, /** @type {any} */ ('news')), /dip, reminder or weekly/);
});

test('a refused test is reported without the address or a key, and an ended subscription is said to be ended', async (t) => {
  const root = await dataRepo(t);
  const refused = await send(root, 'dip', { push: service(503) });
  assert.equal(refused.status, 'failed');
  assert.ok(refused.log.some((l) => /not delivered.*503/.test(l)));
  const ended = await send(root, 'dip', { push: service(410) });
  assert.ok(ended.log.some((l) => /subscription has ended/.test(l)));
  const everything = [...refused.log, ...ended.log].join('\n');
  for (const secret of [ENDPOINT, 'very-private-address', KEYS.privateKey]) assert.ok(!everything.includes(secret), secret);
  assert.equal(existsSync(join(root, 'data/alerts.json')), false, 'a test must not flag the subscription');
});

test('the key maker prints a public and a private key that belong together, and nothing else', () => {
  const script = fileURLToPath(new URL('../vapid-keys.mjs', import.meta.url));
  const out = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(out.status, 0);
  const lines = out.stdout.trim().split('\n');
  assert.equal(lines.length, 2);
  const [pub, priv] = lines.map((l) => /^VAPID_(PUBLIC|PRIVATE)_KEY=([\w-]+)$/.exec(l)?.[2] ?? '');
  assert.equal(b64u.decode(pub).length, 65);
  assert.equal(b64u.decode(priv).length, 32);
  assert.ok(lines[0].startsWith('VAPID_PUBLIC_KEY=') && lines[1].startsWith('VAPID_PRIVATE_KEY='));
  assert.equal(out.stderr, '');
});
