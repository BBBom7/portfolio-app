// A golden alert, end to end through the job's own code on made-up funds. It has the shape of the real golden case kept
// in the private repository: an empty alert state, two funds whose levels were set by the three-month drop and whose
// extras the cap lowers, two more funds that qualify but wait for the next alert because of the two-fund limit, and a
// buy day. Every figure is worked out by hand in the comments; the texts below are written out, not built.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../../engine/index.js';
import { planMorning, deliver, nextAlerts, logEntries } from '../alerts.js';
import { problems } from '../schema.js';

const APP_URL = 'https://example.test/app/';
const NOW = '2027-03-04T02:41:00Z';   // Thursday 4 March, 06:41 in Muscat, a London trading day inside the buying window

const plan = [
  { ticker: 'DEMA', sleeve: 'Core', target: 42, label: 'Wide market' },
  { ticker: 'DEMB', sleeve: 'Core', target: 20, label: 'Home market' },
  { ticker: 'DEMC', sleeve: 'Growth', target: 22, label: 'Software' },
  { ticker: 'DEMD', sleeve: 'Theme', target: 2, label: 'Water' },
  { ticker: 'DEME', sleeve: 'Theme', target: 2, label: 'Timber' },
  { ticker: 'DEMF', sleeve: 'Theme', target: 12, label: 'Robots' },
];
// Value: 30 × 95.20 + 30 × 41.87 + 5 × 212.40 + 3 × 18.255 + 8 × 9.40 + 8 × 63.019 = $5,808.22.
const holdings = [{ ticker: 'DEMA', shares: 30 }, { ticker: 'DEMB', shares: 30 }, { ticker: 'DEMC', shares: 5 }, { ticker: 'DEMD', shares: 3 }, { ticker: 'DEME', shares: 8 }, { ticker: 'DEMF', shares: 8 }];
/** @param {string} ticker @param {number} close @param {number} month @param {number} quarter */
const quote = (ticker, close, month, quarter) => ({ ticker, close, change: null, week: null, month, quarter, mode: null });
const quotes = [
  quote('DEMA', 95.2, -1.2, -3.4), quote('DEMB', 41.87, -7.4, -5.1), quote('DEMC', 212.4, -10.6, -9.75),
  quote('DEMD', 18.255, -4, -31.5), quote('DEME', 9.4, -11, -24.9), quote('DEMF', 63.019, 1.4, -2.6),
];
const inputs = {
  plan, holdings, buys: [], prefs: null, quotes,
  settings: { first_buy_usd: 600, monthly_usd: 600, min_order_usd: 100, fee_per_order_usd: 2, buffer_pct: 0.5 },
  market: [{ ticker: 'SPX', close: 6080, high_all: 6400 }, { ticker: 'VIX', close: 17.5, high_all: null }],
};
const result = run(inputs, { now: NOW });
const plans = (/** @type {import('../alerts.js').AlertsFile | null} */ alerts) => planMorning({ result, blocked: new Set(), alerts, appUrl: APP_URL, holidays: [] });

// DEMD set its level on the three-month drop of 31.5%, which reads as 32% in whole percent; DEME on 24.9%, 25%.
const TITLE = 'DEMD dipped 32% in 3 months';
const FULL = [
  'DEMD dipped 32% in 3 months. A very good price. Optional extra buy: 10 shares at $18.26 or less, spare cash only.',
  'DEME dipped 25% in 3 months. Optional extra buy: 15 to 17 shares at $9.40 or less, spare cash only.',
  'Buy one of the two at most.',
  '',
  'https://example.test/app/',
].join('\n');
const SHORT = 'A very good price. Optional extra buy: 10 shares at $18.26 or less, spare cash only. DEME dipped too: buy one of the two at most.';

test('the figures behind the golden alert, worked out by hand', () => {
  assert.equal(result.summary[0].total.toFixed(2), '5808.22');
  assert.deepEqual(result.dips.map((d) => [d.ticker, d.level, d.set_by]), [['DEMD', 2, '3m'], ['DEME', 1, '3m'], ['DEMC', 1, '1m'], ['DEMB', 1, '1m']]);
  const [d, e] = result.dips;
  // The cap is (2 × t × V − F) ÷ (1 − 2 × t). DEMD: (0.04 × 5808.217 − 54.765) ÷ 0.96 = 184.96, so $184. DEME: (232.329 − 75.2) ÷ 0.96 = 163.68, so $163.
  assert.deepEqual([d.cap_usd, d.base_low, d.base_high, d.range_low, d.range_high, d.shares_low, d.shares, d.limit], [184, 300, 450, 184, 184, 10, 10, 18.26]);
  assert.deepEqual([e.cap_usd, e.base_low, e.base_high, e.range_low, e.range_high, e.shares_low, e.shares, e.limit], [163, 150, 300, 150, 163, 15, 17, 9.4]);
  assert.equal(result.action[0].state, 'due');
});

test('golden: with an empty alert state, the job builds exactly the full and the short text, and the state it would store', () => {
  const [dip, reminder] = plans(null);
  assert.equal(dip.full, FULL);
  assert.deepEqual([dip.title, dip.body], [TITLE, SHORT]);
  assert.deepEqual(dip.patch, { month: '2027-03', levels: { DEMD: 2, DEME: 1 }, market: null, engineVersion: '2026-12-11' });
  // the buy day: the order count and the planned total, the session on Muscat's clock (4 March: winter), and no fund
  assert.deepEqual([reminder.kind, reminder.title, reminder.body], ['reminder', 'Buy day: 2 orders, $600', 'Place them in IBKR between 18:30 and 20:15 today. The order tickets are in the app.']);
});

test('golden: the log holds the funds, levels and amounts the alert named, and nothing it did not', async () => {
  const messages = plans(null);
  const outcomes = await deliver(messages, { mode: 'log', subscription: null, vapid: null, appUrl: APP_URL, now: 0 });
  const entries = logEntries(outcomes, { result, now: NOW });
  assert.deepEqual(entries[0].funds, [
    { ticker: 'DEMD', level: 2, setBy: '3m', drop: 31.5, low: 184, high: 184, sharesLow: 10, shares: 10, limit: 18.26 },
    { ticker: 'DEME', level: 1, setBy: '3m', drop: 24.9, low: 150, high: 163, sharesLow: 15, shares: 17, limit: 9.4 },
  ]);
  assert.deepEqual(problems('alert-log', entries), []);
  assert.deepEqual(nextAlerts(null, outcomes), { month: '2027-03', levels: { DEMD: 2, DEME: 1 }, market: null, engineVersion: '2026-12-11', reminded: '2027-03-04' });
});

test('golden: the next alert names the two funds the two-fund limit held back, and the one after that sends nothing', async () => {
  const first = await deliver(plans(null), { mode: 'log', subscription: null, vapid: null, appUrl: APP_URL, now: 0 });
  const stored = /** @type {import('../alerts.js').AlertsFile} */ (nextAlerts(null, first));
  const [next] = plans({ ...stored, reminded: '2027-03-03' });
  assert.deepEqual(next.funds.map((f) => f.ticker), ['DEMC', 'DEMB']);
  assert.deepEqual(next.patch.levels, { DEMD: 2, DEME: 1, DEMC: 1, DEMB: 1 });
  const second = await deliver(plans({ ...stored, reminded: '2027-03-03' }), { mode: 'log', subscription: null, vapid: null, appUrl: APP_URL, now: 0 });
  const both = /** @type {import('../alerts.js').AlertsFile} */ (nextAlerts(stored, second));
  assert.deepEqual(plans(both), [], 'a third alert of the month with nothing new');
  // a new month starts fresh
  const april = run(inputs, { now: '2027-04-02T02:41:00Z' });
  const fresh = planMorning({ result: april, blocked: new Set(), alerts: both, appUrl: APP_URL, holidays: [] });
  assert.deepEqual(fresh.find((m) => m.kind === 'dip')?.funds.map((f) => f.ticker), ['DEMD', 'DEME']);
});
