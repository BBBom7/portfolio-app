// The demo data and what the app works out from a set of data files. Everything here is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { demoFiles, DEMO_TICKERS } from '../js/demo.js';
import { compute, buildInputs, nextBuy, liveFigures } from '../js/model.js';
import { SCHEMAS, checkFile } from '../js/schemas.js';
import { memoryStore } from '../js/store.js';
import { RULES_VERSION, isTradingDay, run } from '../../engine/index.js';
import { quotesFromPrices, marketFromPrices } from '../../job/quotes.js';
import { morningDips } from '../../job/morning.js';
import { problems } from '../../job/schema.js';

const holidays = JSON.parse(readFileSync(new URL('../../job/holidays-london.json', import.meta.url), 'utf8')).holidays;
const NOW = '2027-02-10T09:00:00Z'; // a Wednesday

test('the app checks files with the very schemas the jobs use', () => {
  for (const name of ['buys', 'holdings', 'plan', 'prefs', 'prices', 'settings', 'sleeves', 'status']) {
    assert.deepEqual(SCHEMAS[name], JSON.parse(readFileSync(new URL(`../../job/schemas/${name}.json`, import.meta.url), 'utf8')), name);
  }
  assert.throws(() => checkFile('plan', [], 'data/plan.json'), /data\/plan\.json does not match its schema/);
  assert.throws(() => checkFile('nothing', [], 'x'), /no schema/);
});

test('every demo file passes the schema the real file must pass', () => {
  const demo = demoFiles(NOW);
  for (const name of ['buys', 'holdings', 'plan', 'prefs', 'prices', 'settings', 'sleeves', 'status']) {
    assert.deepEqual(problems(name, JSON.parse(JSON.stringify(demo[name]))), [], name);
  }
});

test('demo funds are the made-up ones, and the same moment always gives the same demo', () => {
  const demo = demoFiles(NOW);
  assert.deepEqual(demo.plan.map((/** @type {any} */ p) => p.ticker), DEMO_TICKERS);
  for (const t of DEMO_TICKERS) assert.match(t, /^DEM[A-F]$/);
  assert.equal(demo.plan.reduce((/** @type {number} */ s, /** @type {any} */ p) => s + p.target, 0), 100);
  assert.deepEqual(demoFiles(NOW), demo);
  assert.ok(demo.buys.every((/** @type {any} */ b) => /^[a-z0-9]{20}$/.test(b.id) && DEMO_TICKERS.includes(b.ticker)));
});

test('demo prices: trading days only, ending on the last London close before now, far enough back for three months', () => {
  const demo = demoFiles(NOW);
  assert.equal(demo.prices.asOf, '2027-02-09');
  for (const rows of [...Object.values(demo.prices.funds), demo.prices.spx.series]) {
    const dates = /** @type {any[]} */ (rows).map((r) => r[0]);
    assert.equal(dates.at(-1), '2027-02-09');
    assert.ok(dates.length >= 100);
    assert.ok(dates.every((d) => isTradingDay(d, holidays)), 'a weekend or holiday has a price');
    assert.deepEqual(dates, [...dates].sort());
    assert.equal(new Set(dates).size, dates.length);
  }
  // on a Monday morning the last close is Friday's
  assert.equal(demoFiles('2027-02-08T05:00:00Z').prices.asOf, '2027-02-05');
});

test('the demo shows the loop: a value, a purchase due, orders and at least two dips of different levels', () => {
  const demo = demoFiles(NOW);
  const { result } = compute(demo, demo.buys, NOW);
  assert.equal(result.rules_version, RULES_VERSION);
  assert.ok(result.summary[0].total > 1000);
  assert.equal(result.action[0].state, 'late');
  assert.equal(compute(demoFiles('2027-02-03T09:00:00Z'), demoFiles('2027-02-03T09:00:00Z').buys, '2027-02-03T09:00:00Z').result.action[0].state, 'due');
  assert.ok(result.buy_plan.length >= 1);
  assert.ok(result.dips.length >= 2);
  assert.ok(new Set(result.dips.map((d) => d.level)).size >= 2);
  assert.deepEqual(result.sleeves.map((s) => s.sleeve), demo.sleeves.map((/** @type {any} */ s) => s.label));
});

test('the app gives the engine the same inputs as the morning run, so both find the same dips', () => {
  const demo = demoFiles(NOW);
  const inputs = buildInputs(demo, demo.buys);
  assert.deepEqual(inputs.quotes, quotesFromPrices(demo.plan, demo.prices, holidays));
  assert.deepEqual(inputs.market, marketFromPrices(demo.prices));
  assert.deepEqual(inputs.sleeves, demo.sleeves);
  const { result } = compute(demo, demo.buys, NOW);
  const data = { plan: demo.plan, settings: demo.settings, holdings: demo.holdings, buys: demo.buys, prefs: demo.prefs };
  const state = { stale: [], held: [], review: [] };
  assert.deepEqual(morningDips(data, demo.prices, /** @type {any} */ (state), holidays, NOW).eligible, result.dips.map((d) => ({ ticker: d.ticker, level: d.level })));
  assert.deepEqual(run(inputs, { now: NOW }), result);
});

test('the portfolio value is shares times the latest close, purchase by purchase', () => {
  const demo = demoFiles(NOW);
  const { result } = compute(demo, demo.buys, NOW);
  const held = new Map();
  for (const b of demo.buys) held.set(b.ticker, (held.get(b.ticker) ?? 0) + b.shares);
  let total = 0;
  for (const [ticker, n] of held) total += n * demo.prices.funds[ticker].at(-1)[2];
  assert.ok(Math.abs(result.summary[0].total - total) < 1e-6);
});

test('without sleeve labels the sleeve keys are shown; a purchase waiting to sync already counts', () => {
  const demo = demoFiles(NOW);
  const { sleeves: _labels, ...rest } = demo;
  assert.deepEqual(compute(rest, demo.buys, NOW).result.sleeves.map((s) => s.sleeve), ['Core', 'Growth', 'Theme']);
  const more = [...demo.buys, { id: 'x'.repeat(20), date: '2027-02-09', ticker: 'DEMA', shares: 10, price: 90, fee: 2, how: 'manual' }];
  assert.ok(compute(demo, more, NOW).result.summary[0].total > compute(demo, demo.buys, NOW).result.summary[0].total);
});

test('the next buy is rule 6 for next month\'s amount on today\'s holdings, at the stored closes; a typed ask changes nothing', () => {
  const demo = demoFiles(NOW);
  const done = compute(demo, demo.buys, NOW).result;
  const want = run(buildInputs(demo, demo.buys), { now: NOW, params: { amt: 1000 } });
  const next = nextBuy(demo, demo.buys, NOW, 1000);
  assert.ok(next && next.orders.length > 0);
  assert.deepEqual(next, { orders: want.buy_plan, total: want.order_total[0] });
  assert.equal(next.total.amount, 1000);
  // the stored closes only: the asks typed on this month's tickets are not passed in
  const asked = compute(demo, demo.buys, NOW, { [next.orders[0].ticker]: next.orders[0].price * 2 }).result;
  assert.notDeepEqual(asked.buy_plan, done.buy_plan);
  assert.deepEqual(nextBuy(demo, demo.buys, NOW, 1000), next);
  assert.equal(nextBuy(demo, demo.buys, NOW, 0), null);
  assert.equal(nextBuy(demo, demo.buys, NOW, Number.NaN), null);
});

test('the in-memory store used by the demo keeps values apart from what was passed in', async () => {
  const store = memoryStore();
  const value = { a: [1] };
  await store.set('k', value);
  value.a.push(2);
  assert.deepEqual(await store.get('k'), { a: [1] });
  assert.equal(await store.get('missing'), undefined);
  await store.delete('k');
  assert.equal(await store.get('k'), undefined);
});

test('the live figures are the engine\'s live value on the stored files and the sheet\'s rows, the S&P 500 row aside', () => {
  const files = demoFiles(NOW), owned = compute(files, files.buys, NOW).result.positions.filter((p) => p.shares > 0);
  // the sheet as the app reads it: each fund a cent above its last close, traded 08:55 London on the day after it
  const live = Object.fromEntries(files.plan.map((/** @type {any} */ p) => [p.ticker, { price: files.prices.funds[p.ticker].at(-1)[2] + 0.01, time: '2027-02-10T08:55:00', at: Date.parse('2027-02-10T08:55:00Z') }]));
  live.SPX = { price: 6012.34, time: '2027-02-09T16:34:59', at: Date.parse('2027-02-09T21:34:59Z') };
  const v = liveFigures(files, files.buys, live);
  assert.equal(v.day, '2027-02-10');
  assert.deepEqual(v.counted, owned.map((p) => p.ticker));
  const want = owned.reduce((sum, p) => sum + p.shares * (/** @type {number} */ (p.price) + 0.01), 0);
  assert.ok(Math.abs(v.value - want) < 1e-9, `${v.value} is not ${want}`);
  // with no live prices, the figures are the stored closes': the engine's own total
  const closes = liveFigures(files, files.buys, {});
  assert.equal(closes.day, null);
  assert.ok(Math.abs(closes.value - compute(files, files.buys, NOW).result.summary[0].total) < 1e-9);
});
