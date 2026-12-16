// The morning run's alerts, end to end on a made-up data folder: the modes, what is written, and that a push
// service is only ever a fake one here. Real encryption runs; no request leaves the machine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createECDH, randomBytes } from 'node:crypto';
import { runJob } from '../run.mjs';
import { createMockProvider } from '../providers/mock.js';
import { problems } from '../schema.js';
import { generateVapidKeys, b64u } from '../webpush.js';
import { market, PLAN, emptyPrices } from './helpers.mjs';

const APP_URL = 'https://example.test/app/';
const ENDPOINT = 'https://push.example.test/send/very-private-address';

/** @param {import('node:test').TestContext} t */
function dataRepo(t, extra = {}) {
  const root = mkdtempSync(join(tmpdir(), 'job-alerts-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'data'));
  const files = {
    plan: PLAN, settings: { monthly_usd: 600, first_buy_usd: 600 }, prefs: { monthly_usd: null },
    holdings: [{ ticker: 'DEMA', shares: 60 }, { ticker: 'DEMB', shares: 10 }, { ticker: 'DEMC', shares: 40 }],
    buys: [], prices: emptyPrices(), ...extra,
  };
  for (const [name, value] of Object.entries(files)) writeFileSync(join(root, 'data', `${name}.json`), JSON.stringify(value));
  return root;
}

/** @param {string} root @param {string} path */
const json = (root, path) => JSON.parse(readFileSync(join(root, path), 'utf8'));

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

/** A phone's push subscription with real keys, and the private half kept for opening what is sent. */
function phone() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { subscription: { endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: b64u.encode(ecdh.getPublicKey()), auth: b64u.encode(auth) } }, savedAt: '2027-03-01T08:00:00.000Z', tokenExpiresOn: '2027-05-30' };
}

const KEYS = generateVapidKeys();
const SECRETS = { VAPID_PUBLIC_KEY: KEYS.publicKey, VAPID_PRIVATE_KEY: KEYS.privateKey, VAPID_SUBJECT: 'mailto:owner@example.test' };

/** A push service that answers with the given statuses in turn and counts what it was sent. */
function service(/** @type {number[]} */ ...statuses) {
  /** @type {string[]} */
  const urls = [];
  /** @type {typeof fetch} */
  const fetchImpl = async (url) => {
    urls.push(String(url));
    return new Response(null, { status: statuses[Math.min(urls.length - 1, statuses.length - 1)] });
  };
  return { fetch: fetchImpl, urls };
}

/**
 * @param {string} root
 * @param {string} now
 * @param {{ env?: Record<string, string>, bars?: any, cross?: any, trigger?: string, push?: ReturnType<typeof service> }} [o]
 */
async function morning(root, now, { env = {}, bars = withDip(now.slice(0, 10)), cross = bars, trigger = 'workflow_dispatch', push = service(201) } = {}) {
  /** @type {string[]} */
  const log = [];
  const result = await runJob({
    job: 'morning', root, now, log: (line) => log.push(line), fetch: push.fetch, appKey: KEYS.publicKey,
    env: { GITHUB_EVENT_NAME: trigger, APP_COMMIT: 'abc123', ...env },
    primary: createMockProvider({ bars }), cross: createMockProvider({ bars: cross }),
  });
  return { ...result, log, sent: push.urls };
}

/** Yesterday's night fetch has the close in; this morning run reads it, as the real ones do. */
const NOW = '2027-03-04T02:41:00Z';
const ON = { ALERTS: 'send', APP_URL, ...SECRETS };

test('alerts are off unless asked for: the run writes no alert file and sends nothing', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const r = await morning(root, NOW, { env: SECRETS });
  assert.equal(r.exitCode, 0);
  assert.deepEqual(r.sent, []);
  for (const f of ['data/alerts.json', 'data/alert-log.json']) assert.equal(existsSync(join(root, f)), false, f);
  assert.ok(r.log.some((l) => /nothing is sent/.test(l)));
});

test('log mode: the alerts that would go out are logged and remembered, and nothing is sent', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const r = await morning(root, NOW, { env: { ALERTS: 'log', APP_URL } });
  assert.deepEqual(r.sent, []);
  const log = json(root, 'data/alert-log.json');
  assert.deepEqual(problems('alert-log', log), []);
  assert.deepEqual(log.map((/** @type {any} */ e) => [e.kind, e.mode, e.date]), [['dip', 'would-send', '2027-03-04'], ['reminder', 'would-send', '2027-03-04']]);
  assert.deepEqual(log[0].funds.map((/** @type {any} */ f) => f.ticker), ['DEMB']);
  const alerts = json(root, 'data/alerts.json');
  assert.deepEqual(problems('alerts', alerts), []);
  assert.deepEqual([alerts.month, Object.keys(alerts.levels), alerts.market, alerts.reminded, alerts.engineVersion], ['2027-03', ['DEMB'], null, '2027-03-04', '2026-12-11']);
  assert.ok(r.log.some((l) => /^alerts \(log\): dip would-send, reminder would-send$/.test(l)));
});

test('send mode: the dip alert and the buy-day reminder reach the push service, and a second day repeats only the reminder', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const first = await morning(root, NOW, { env: ON });
  assert.deepEqual(first.sent, [ENDPOINT, ENDPOINT]);
  assert.deepEqual(json(root, 'data/alert-log.json').map((/** @type {any} */ e) => [e.kind, e.mode]), [['dip', 'sent'], ['reminder', 'sent']]);
  // the next trading day: the dip is the same, so only the buy-day reminder goes
  const second = await morning(root, '2027-03-05T02:41:00Z', { env: ON, bars: withDip('2027-03-05') });
  assert.deepEqual(second.sent, [ENDPOINT]);
  const log = json(root, 'data/alert-log.json');
  assert.deepEqual(log.map((/** @type {any} */ e) => [e.date, e.kind, e.mode]), [
    ['2027-03-04', 'dip', 'sent'], ['2027-03-04', 'reminder', 'sent'], ['2027-03-05', 'reminder', 'sent'],
  ]);
  assert.equal(json(root, 'data/alerts.json').reminded, '2027-03-05');
});

test('a late run of the same slot sends nothing more', async (t) => {
  const root = dataRepo(t, { push: phone() });
  await morning(root, NOW, { env: ON });
  const late = await morning(root, '2027-03-04T17:40:00Z', { env: ON, trigger: 'schedule' });
  assert.deepEqual(late.sent, []);
  assert.equal(json(root, 'data/alert-log.json').length, 2);
});

test('an ended subscription (410) is removed and flagged, and what was not delivered is tried again', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const r = await morning(root, NOW, { env: ON, push: service(410) });
  assert.equal(r.sent.length, 1, 'the second message went to a subscription that had ended');
  assert.deepEqual(json(root, 'data/push.json').subscription, null);
  assert.deepEqual(problems('push', json(root, 'data/push.json')), []);
  const alerts = json(root, 'data/alerts.json');
  assert.deepEqual(alerts, { push: { gone: '2027-03-04T02:41:00.000Z', code: 410 } });
  assert.deepEqual(json(root, 'data/alert-log.json').map((/** @type {any} */ e) => e.mode), ['failed', 'failed']);
  assert.ok(r.log.some((l) => l.startsWith('::warning::') && /subscription has ended/.test(l)));
  // the next run has no subscription: it logs what would go out and sends nothing
  const next = await morning(root, '2027-03-05T02:41:00Z', { env: ON, bars: withDip('2027-03-05') });
  assert.deepEqual(next.sent, []);
  assert.deepEqual(json(root, 'data/alert-log.json').slice(2).map((/** @type {any} */ e) => e.mode), ['would-send', 'would-send']);
});

test('a service that refuses is a warning, not a failed run, and the alert is kept for the next run', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const r = await morning(root, NOW, { env: ON, push: service(503) });
  assert.equal(r.exitCode, 0);
  assert.ok(r.log.some((l) => /^::warning::.*not delivered.*503/.test(l)));
  assert.equal(existsSync(join(root, 'data/alerts.json')), false, 'a message that never arrived was marked as sent');
  const again = await morning(root, '2027-03-05T02:41:00Z', { env: ON, bars: withDip('2027-03-05'), push: service(201) });
  assert.deepEqual(again.sent, [ENDPOINT, ENDPOINT]);
});

test('no subscription yet: the run logs what would go out and uses nothing up', async (t) => {
  const root = dataRepo(t);
  const r = await morning(root, NOW, { env: ON });
  assert.deepEqual(r.sent, []);
  assert.deepEqual(json(root, 'data/alert-log.json').map((/** @type {any} */ e) => e.mode), ['would-send', 'would-send']);
  assert.equal(existsSync(join(root, 'data/alerts.json')), false);
});

test('a fund the cross-check marks gets no dip alert, while the reminder still goes', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const bars = withDip('2027-03-04');
  // the second source disagrees by 2% about the close the run is asking for (4 March 02:41 UTC expects 3 March's)
  const cross = { ...bars, DEMB: bars.DEMB.map((b) => (b.date === '2027-03-03' ? { ...b, close: Math.round(b.close * 1.02 * 100) / 100 } : b)) };
  const r = await morning(root, NOW, { env: ON, bars, cross });
  assert.deepEqual(json(root, 'data/alert-log.json').map((/** @type {any} */ e) => e.kind), ['reminder']);
  assert.equal(r.sent.length, 1);
});

test('the log never holds the push address or a key, and neither does the run\'s own output', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const r = await morning(root, NOW, { env: ON, push: service(410) });
  const everything = r.log.join('\n') + readFileSync(join(root, 'data/alert-log.json'), 'utf8') + readFileSync(join(root, 'data/alerts.json'), 'utf8');
  for (const secret of [ENDPOINT, 'very-private-address', KEYS.privateKey]) assert.ok(!everything.includes(secret), secret);
});

test('alerts on without an address for the app are refused before any request, so no notification opens nothing', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const log = /** @type {string[]} */ ([]);
  const primary = createMockProvider({ bars: market('2027-03-04') });
  await assert.rejects(runJob({
    job: 'morning', root, now: NOW, log: (l) => log.push(l), env: { GITHUB_EVENT_NAME: 'workflow_dispatch', ALERTS: 'send', ...SECRETS },
    primary, cross: null,
  }), /APP_URL/);
  assert.deepEqual(primary.calls, []);
  await assert.rejects(runJob({
    job: 'morning', root, now: NOW, log: (l) => log.push(l), env: { GITHUB_EVENT_NAME: 'workflow_dispatch', ALERTS: 'sometimes', APP_URL },
    primary, cross: null,
  }), /ALERTS/);
});

test('the night fetch sends nothing, whatever the setting', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const push = service(201);
  await runJob({
    job: 'night', root, now: '2027-03-03T21:15:00Z', log: () => {}, fetch: push.fetch,
    env: { GITHUB_EVENT_NAME: 'schedule', ...ON }, primary: createMockProvider({ bars: withDip('2027-03-03') }), cross: null,
  });
  assert.deepEqual(push.urls, []);
  assert.equal(existsSync(join(root, 'data/alert-log.json')), false);
});

// ---- found by the review of the whole change: a bad alert file must stop the run before anything is written ----

test('a malformed alert file stops the morning run before any request or file, so the slot stays open', async (t) => {
  for (const [file, content] of /** @type {Array<[string, unknown]>} */ ([
    ['data/push.json', { subscription: { endpoint: 'http://push.example.test/x', keys: { p256dh: 'a', auth: 'b' } }, savedAt: 'x' }],
    ['data/alerts.json', { month: 'March', levels: {} }],
    ['data/alert-log.json', [{ date: 'not a date' }]],
  ])) {
    const root = dataRepo(t, { push: phone() });
    writeFileSync(join(root, file), JSON.stringify(content));
    const primary = createMockProvider({ bars: withDip('2027-03-04') });
    /** @type {string[]} */
    const log = [];
    await assert.rejects(runJob({
      job: 'morning', root, now: NOW, log: (l) => log.push(l), env: { GITHUB_EVENT_NAME: 'workflow_dispatch', ...ON },
      primary, cross: null, fetch: service(201).fetch, appKey: KEYS.publicKey,
    }), /does not match its schema/, file);
    assert.deepEqual(primary.calls, [], `${file}: a request went out before the file was checked`);
    assert.equal(existsSync(join(root, 'evidence/phase-2/run-starts.csv')), false, `${file}: the slot was marked done`);
    assert.equal(existsSync(join(root, 'data/status.json')), false, `${file}: prices were written`);
  }
});

test('with alerts off, an alert file the run would not touch is not read, so a bad one cannot stop the price run', async (t) => {
  const root = dataRepo(t);
  writeFileSync(join(root, 'data/alert-log.json'), JSON.stringify([{ date: 'not a date' }]));
  const r = await morning(root, NOW, { env: {} });
  assert.equal(r.exitCode, 0);
});

test('keys that are not a pair, or a key that is not the app\'s, stop the run before any request, with the reason and no key in it', async (t) => {
  const root = dataRepo(t, { push: phone() });
  const other = generateVapidKeys();
  for (const [env, appKey, reason] of /** @type {Array<[Record<string, string>, string, RegExp]>} */ ([
    [{ ...ON, VAPID_PUBLIC_KEY: other.publicKey }, other.publicKey, /not a pair/],
    [ON, other.publicKey, /app\/js\/config\.js/],
  ])) {
    const primary = createMockProvider({ bars: withDip('2027-03-04') });
    await assert.rejects(runJob({
      job: 'morning', root, now: NOW, log: () => {}, env: { GITHUB_EVENT_NAME: 'workflow_dispatch', ...env },
      primary, cross: null, fetch: service(201).fetch, appKey,
    }), (/** @type {any} */ e) => reason.test(e.message) && ![KEYS.privateKey, KEYS.publicKey, other.publicKey].some((k) => e.message.includes(k)));
    assert.deepEqual(primary.calls, []);
  }
  // with alerts off the keys are not looked at: a price run never stops for a key
  const primary = createMockProvider({ bars: withDip('2027-03-04') });
  const r = await runJob({ job: 'morning', root, now: NOW, log: () => {}, env: { GITHUB_EVENT_NAME: 'workflow_dispatch', ...SECRETS }, primary, cross: null, appKey: other.publicKey });
  assert.equal(r.exitCode, 0);
});
