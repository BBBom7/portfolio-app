// The weekly summary job: its health line, and a whole run on a made-up data folder with a stand-in push service.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createECDH, randomBytes } from 'node:crypto';
import { weekHealth, tokenDaysLeft } from '../run-starts.js';
import { runWeekly } from '../weekly.mjs';
import { generateVapidKeys, b64u } from '../webpush.js';
import { problems } from '../schema.js';
import { valueSeries, moves } from '../../engine/index.js';
import { market, PLAN, holidays, run as fetchRun } from './helpers.mjs';

const HEADER = 'job,trigger,planned_start,actual_start,delay_minutes,result';
/** A row of the run log. @param {string} job @param {string} trigger @param {string} planned @param {string} actual @param {string} [result] */
const row = (job, trigger, planned, actual, result = 'done') => `${job},${trigger},${planned},${actual},,${result}`;
/** The morning slot of a Muscat day, 06:40 there. @param {string} date */
const slot = (date) => `${date}T02:40:00.000Z`;
/** @param {string[]} rows */
const csv = (...rows) => [HEADER, ...rows].join('\n') + '\n';

// A Saturday, 6 March 2027, 10:11 in Muscat. The week is Monday 1 March to today.
const SATURDAY = '2027-03-06T06:11:00Z';
const ONTIME = ['01', '02', '03', '04', '05', '06'].map((d) => row('morning', 'workflow_dispatch', slot(`2027-03-${d}`), `2027-03-${d}T02:41:00.000Z`));

test('health: six morning slots a week, counted from the starter\'s runs as well as GitHub\'s own', () => {
  assert.deepEqual(weekHealth(csv(...ONTIME), SATURDAY), { due: 6, onTime: 6 });
  // GitHub's own run counts the same, when it starts before noon in Muscat
  const own = ONTIME.map((r) => r.replace('workflow_dispatch', 'schedule'));
  assert.deepEqual(weekHealth(csv(...own), SATURDAY), { due: 6, onTime: 6 });
});

test('health: a run that started after noon in Muscat, or never started, or failed, is not on time', () => {
  const rows = [
    row('morning', 'schedule', slot('2027-03-01'), '2027-03-01T09:00:00.000Z'),                        // 13:00 Muscat: late
    row('morning', 'schedule', slot('2027-03-02'), '2027-03-02T17:10:00.000Z'),                        // the evening: late
    row('morning', 'workflow_dispatch', slot('2027-03-03'), '2027-03-03T02:41:00.000Z', 'failed'),     // asked for nothing: failed
    // 4 March: no row at all
    row('morning', 'workflow_dispatch', slot('2027-03-05'), '2027-03-05T02:41:00.000Z'),
    row('morning', 'workflow_dispatch', slot('2027-03-06'), '2027-03-06T02:41:00.000Z'),
  ];
  assert.deepEqual(weekHealth(csv(...rows), SATURDAY), { due: 6, onTime: 2 });
});

test('health: a late run of a slot the starter did on time does not undo it, and either run on time is enough', () => {
  const rows = [
    row('morning', 'workflow_dispatch', slot('2027-03-01'), '2027-03-01T02:41:00.000Z'),
    row('morning', 'schedule', slot('2027-03-01'), '2027-03-01T17:40:00.000Z'),
  ];
  assert.deepEqual(weekHealth(csv(...rows), SATURDAY), { due: 6, onTime: 1 });
});

test('health: only this week, only the morning job, and only the days that have come', () => {
  const rows = [
    row('morning', 'workflow_dispatch', slot('2027-02-26'), '2027-02-26T02:41:00.000Z'),   // last week
    row('night', 'workflow_dispatch', '2027-03-01T21:10:00.000Z', '2027-03-01T21:11:00.000Z'),
    row('morning', 'workflow_dispatch', slot('2027-03-01'), '2027-03-01T02:41:00.000Z'),
    row('morning', 'manual', '', '2027-03-02T02:41:00.000Z'),                                // a run on a computer has no slot
  ];
  // on Wednesday 3 March only Monday to Wednesday are due
  assert.deepEqual(weekHealth(csv(...rows), '2027-03-03T06:11:00Z'), { due: 3, onTime: 1 });
  assert.deepEqual(weekHealth('', SATURDAY), { due: 6, onTime: 0 });
  // a Sunday still belongs to the week that ended on Saturday
  assert.deepEqual(weekHealth(csv(...ONTIME), '2027-03-07T06:11:00Z'), { due: 6, onTime: 6 });
});

test('health: a log from before the result column counts as done', () => {
  const old = 'job,trigger,planned_start,actual_start,delay_minutes\n' + `morning,schedule,${slot('2027-03-01')},2027-03-01T02:41:00.000Z,1\n`;
  assert.deepEqual(weekHealth(old, SATURDAY), { due: 6, onTime: 1 });
});

test('token: whole days from today in Muscat to the day it ends, negative once it has', () => {
  assert.equal(tokenDaysLeft('2027-05-11', SATURDAY), 66);
  assert.equal(tokenDaysLeft('2027-03-06', SATURDAY), 0);
  assert.equal(tokenDaysLeft('2027-03-03', SATURDAY), -3);
  assert.equal(tokenDaysLeft(null, SATURDAY), null);
  assert.equal(tokenDaysLeft(undefined, SATURDAY), null);
});

// ---- a whole run ----

const APP_URL = 'https://example.test/app/';
const ENDPOINT = 'https://push.example.test/send/very-private-address';
const KEYS = generateVapidKeys();
const ON = { ALERTS: 'send', APP_URL, VAPID_PUBLIC_KEY: KEYS.publicKey, VAPID_PRIVATE_KEY: KEYS.privateKey, VAPID_SUBJECT: 'mailto:owner@example.test' };

/** @param {import('node:test').TestContext} t @param {{ push?: boolean, starts?: string, status?: object | null }} [o] */
async function dataRepo(t, { push = true, starts = csv(...ONTIME), status = null } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'weekly-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'data'));
  mkdirSync(join(root, 'evidence/phase-2'), { recursive: true });
  const { prices } = await fetchRun({ now: '2027-03-06T06:11:00Z', bars: market('2027-03-05') });
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const files = {
    plan: PLAN, settings: { monthly_usd: 600, first_buy_usd: 600 }, prefs: { monthly_usd: null },
    holdings: [{ ticker: 'DEMA', shares: 60 }, { ticker: 'DEMB', shares: 10 }, { ticker: 'DEMC', shares: 40 }],
    buys: [{ id: 'b1', date: '2027-03-03', ticker: 'DEMB', shares: 5, price: 41, fee: 2, how: 'filled' }],
    prices, ...(status ? { status } : {}),
    ...(push ? { push: { subscription: { endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: b64u.encode(ecdh.getPublicKey()), auth: b64u.encode(randomBytes(16)) } }, savedAt: '2027-03-01T08:00:00.000Z', tokenExpiresOn: '2027-05-11' } } : {}),
  };
  for (const [name, value] of Object.entries(files)) writeFileSync(join(root, 'data', `${name}.json`), JSON.stringify(value));
  writeFileSync(join(root, 'evidence/phase-2/run-starts.csv'), starts);
  return { root, files };
}

/** A complete status file of the price job, with these funds stale. @param {string[]} stale */
const status = (stale) => ({
  lastRun: '2027-03-06T02:41:00.000Z', plannedStart: '2027-03-06T02:40:00.000Z', actualStart: '2027-03-06T02:41:00.000Z',
  providers: { eodhd: { failed: [], currency: {} }, alphavantage: { ran: true, failed: [], missing: [] } },
  callsUsed: { date: '2027-03-06', eodhd: 1, alphavantage: 1 }, engineVersion: '2026-12-11', appCommit: null, stale, held: [], review: [],
});

/** A push service that answers with the given statuses in turn and counts what it was sent. */
function service(/** @type {number[]} */ ...statuses) {
  /** @type {string[]} */
  const urls = [];
  /** @type {typeof fetch} */
  const fetchImpl = async (url) => { urls.push(String(url)); return new Response(null, { status: statuses[Math.min(urls.length - 1, statuses.length - 1)] }); };
  return { fetch: fetchImpl, urls };
}

/** @param {string} root @param {string} path */
const json = (root, path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
/** @param {string} root @param {string} [now] @param {Record<string, string>} [env] @param {ReturnType<typeof service>} [push] */
async function weekly(root, now = SATURDAY, env = ON, push = service(201)) {
  /** @type {string[]} */
  const log = [];
  const result = await runWeekly({ root, now, env, log: (l) => log.push(l), fetch: push.fetch, appKey: KEYS.publicKey });
  return { ...result, log, sent: push.urls };
}

test('weekly is off unless asked for: nothing is worked out, sent or written', async (t) => {
  const { root } = await dataRepo(t);
  const r = await weekly(root, SATURDAY, { VAPID_PUBLIC_KEY: ON.VAPID_PUBLIC_KEY });
  assert.deepEqual(r.sent, []);
  assert.equal(r.status, 'off');
  for (const f of ['data/alerts.json', 'data/alert-log.json']) assert.equal(existsSync(join(root, f)), false, f);
});

test('the summary goes out once with the value, the week\'s move, what is left to do, and a stale price (B, 17 Dec 2026)', async (t) => {
  const { root, files } = await dataRepo(t, { status: status(['DEMC']) });
  const r = await weekly(root);
  assert.deepEqual(r.sent, [ENDPOINT]);
  assert.equal(r.status, 'sent');
  const [entry] = json(root, 'data/alert-log.json');
  assert.deepEqual(problems('alert-log', [entry]), []);
  assert.deepEqual([entry.kind, entry.mode, entry.date, entry.funds], ['weekly', 'sent', '2027-03-06', []]);
  const lines = entry.text.split('\n');
  assert.equal(lines[0], 'This month\u2019s buy is still to do');
  assert.match(lines[1], /^Portfolio \$[\d,]+, [+−]\$[\d,]+ this week\. \$[\d,]+ to place\. Prices for DEMC could not be updated\.$/);
  // the log keeps what the phone showed: the title and the text. The six mornings were on time and the token is far
  // from its end, so neither is said, and there is no advice line
  assert.equal(lines.length, 2);
  // the week's move is the engine's, the same calculation as Today's
  const week = moves(valueSeries({ plan: files.plan, prices: /** @type {any} */ (files.prices), holdings: files.holdings, buys: files.buys })).week;
  assert.ok(week && week.paidIn === 207);
  assert.ok(lines[1].includes(`${week.usd < 0 ? '−' : '+'}$${Math.round(Math.abs(week.usd)).toLocaleString('en-US')} this week`), lines[1]);
});

test('a second run in the same week sends nothing, whoever starts it; the next week sends again', async (t) => {
  const { root } = await dataRepo(t);
  await weekly(root);
  const again = await weekly(root, '2027-03-06T17:40:00Z', ON, service(201));
  assert.deepEqual(again.sent, []);
  assert.equal(again.status, 'already-sent');
  assert.equal(json(root, 'data/alert-log.json').length, 1);
  assert.equal(json(root, 'data/alerts.json').weekly, '2027-03-06');
  const next = await weekly(root, '2027-03-13T06:11:00Z', ON, service(201));
  assert.deepEqual(next.sent, [ENDPOINT]);
  assert.equal(json(root, 'data/alert-log.json').length, 2);
});

test('log mode logs the summary as one that would be sent and sends nothing', async (t) => {
  const { root } = await dataRepo(t);
  const r = await weekly(root, SATURDAY, { ALERTS: 'log', APP_URL });
  assert.deepEqual(r.sent, []);
  assert.equal(json(root, 'data/alert-log.json')[0].mode, 'would-send');
  assert.equal(json(root, 'data/alerts.json').weekly, '2027-03-06');
});

test('an ended subscription is removed and flagged, as the morning run does it', async (t) => {
  const { root } = await dataRepo(t);
  const r = await weekly(root, SATURDAY, ON, service(410));
  assert.equal(r.status, 'failed');
  assert.equal(json(root, 'data/push.json').subscription, null);
  assert.deepEqual(json(root, 'data/alerts.json').push, { gone: '2027-03-06T06:11:00.000Z', code: 410 });
  assert.ok(r.log.some((l) => l.startsWith('::warning::') && /subscription has ended/.test(l)));
});

test('no subscription: the summary is logged as one that would be sent, and the week is not used up', async (t) => {
  const { root } = await dataRepo(t, { push: false });
  const r = await weekly(root);
  assert.deepEqual(r.sent, []);
  assert.equal(json(root, 'data/alert-log.json')[0].mode, 'would-send');
  assert.equal(existsSync(join(root, 'data/alerts.json')), false);
});

test('a missing run log says nothing about the mornings (not "6 were late or missing"), and nothing leaks', async (t) => {
  const { root } = await dataRepo(t, { starts: '' });
  const r = await weekly(root);
  const [entry] = json(root, 'data/alert-log.json');
  assert.doesNotMatch(entry.text, /morning price run/);
  assert.match(entry.text, /^This month\u2019s buy is still to do\nPortfolio \$[\d,]+, [+−]\$[\d,]+ this week\. \$[\d,]+ to place\.$/);
  const everything = r.log.join('\n') + readFileSync(join(root, 'data/alert-log.json'), 'utf8');
  for (const secret of [ENDPOINT, 'very-private-address', KEYS.privateKey]) assert.ok(!everything.includes(secret), secret);
  assert.ok(holidays.length > 0);
});
