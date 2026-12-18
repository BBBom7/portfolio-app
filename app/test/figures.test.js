// Figures for the screen that are not rules (B, 18 Dec 2026, draft H): the day under a finger on Today's line, a
// fund page's periods and its range over the year, the buying session in words, a yearly cost as typed, and the fund
// details in use. Made-up funds and prices throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayReading, fundRangesOn, fundRanges, yearRange, sessionWords, readCost, costText, cleanDetail, detailsInUse, COST_MAX } from '../js/figures.js';
import { RANGES, rangeChange, rangeRows } from '../js/prices.js';
import { pinnedGain } from '../js/views/today.js';
import { barState } from '../js/views/topbar.js';
import { createGitHub } from '../js/github.js';
import { FILES, pull, syncAll, readFiles, queuePrefs, readPendingPrefs, pushPrefs, mergePrefs } from '../js/sync.js';
import { checkFile, SCHEMAS } from '../js/schemas.js';
import { memoryStore } from '../js/store.js';
import { demoFiles } from '../js/demo.js';
import { compute, liveFigures } from '../js/model.js';
import { moves, isTradingDay } from '../../engine/index.js';
import { createFakeGitHub } from '../../e2e/fake-github.js';

/** A value series as the engine gives it: two purchases, on the first day and on the fourth. */
const SERIES = [
  { date: '2026-11-04', value: 1000, putIn: 1002 },
  { date: '2026-11-05', value: 1010, putIn: 1002 },
  { date: '2026-11-06', value: 990, putIn: 1002 },
  { date: '2026-11-09', value: 1500, putIn: 1504 },
];

test('the day under a finger: that day\'s value, the money put in by then, the gain overall and its percent', () => {
  assert.deepEqual(dayReading(SERIES, 1), { date: '2026-11-05', value: 1010, putIn: 1002, gain: 8, gainPct: 8 / 1002 * 100, move: 10, movePct: 1 });
  const fell = dayReading(SERIES, 2);
  assert.equal(fell?.gain, -12);
  assert.equal(fell?.move, -20);
  assert.ok(Math.abs(Number(fell?.movePct) - (-20 / 1010 * 100)) < 1e-12);
});

test('a held day\'s own move leaves out what was paid in that day, as rule 12 does', () => {
  // the value rose by 510 on the day 502 was paid in: the prices moved it by 8
  const bought = dayReading(SERIES, 3);
  assert.equal(bought?.move, 8);
  assert.ok(Math.abs(Number(bought?.movePct) - 8 / 990 * 100) < 1e-12);
  // the same figure rule 12 gives for the last day of the series
  assert.equal(moves({ points: SERIES, purchases: [{ date: '2026-11-04', index: 0, usd: 1002 }, { date: '2026-11-09', index: 3, usd: 502 }] }).day?.usd, bought?.move);
});

test('the first day is counted from nothing held, and a day that is not there reads as nothing', () => {
  assert.deepEqual(dayReading(SERIES, 0), { date: '2026-11-04', value: 1000, putIn: 1002, gain: -2, gainPct: -2 / 1002 * 100, move: -2, movePct: null });
  assert.equal(dayReading(SERIES, 4), null);
  assert.equal(dayReading([], 0), null);
  assert.equal(dayReading([{ date: '2026-11-04', value: 0, putIn: 0 }], 0)?.gainPct, null, 'nothing put in: no percent');
});

test('the last day of the demo\'s own series reads as Today shows it', () => {
  const now = '2027-02-02T09:00:00Z', demo = demoFiles(now), figures = liveFigures(demo, demo.buys, {});
  const points = figures.series.points, last = dayReading(points, points.length - 1);
  assert.ok(Math.abs(Number(last?.gain) - Number(figures.gain)) < 1e-9);
  assert.ok(Math.abs(Number(last?.value) - figures.value) < 1e-9);
  assert.ok(Math.abs(Number(last?.move) - Number(figures.move?.usd)) < 1e-9);
  assert.ok(Math.abs(Number(last?.gainPct) - Number(figures.gainPct)) < 1e-9);
});

/** New Year's Day, the one day off in these made-up records. */
const DAYS_OFF = ['2026-01-01', '2027-01-01'];

/**
 * Daily rows from a first day on: a row for every trading day, rising a little each day.
 * @param {string} first @param {string} last @param {number} [start]
 */
function rowsFrom(first, last, start = 100) {
  /** @type {Array<[string, number, number, string]>} */
  const out = [];
  let close = start;
  for (let t = Date.parse(`${first}T00:00:00Z`); t <= Date.parse(`${last}T00:00:00Z`); t += 86400000) {
    const iso = new Date(t).toISOString().slice(0, 10);
    if (!isTradingDay(iso, DAYS_OFF)) continue;
    out.push([iso, close, Math.round((close + 0.5) * 100) / 100, 'x']);
    close = out[out.length - 1][2];
  }
  return out;
}

test('a fund page\'s ranges: a week, the chart\'s own month and quarter, six months, the year to date, the chart\'s own year', () => {
  const on = fundRangesOn('2027-02-01');
  assert.deepEqual(on.map((r) => r.name), ['1W', '1M', '3M', '6M', 'YTD', '1Y']);
  // one month, three months and a year are the price chart's own definitions, not a second copy
  for (const [name, days, reading] of RANGES) assert.deepEqual(on.find((r) => r.name === name), { name, days, reading });
  assert.deepEqual(on.find((r) => r.name === 'YTD'), { name: 'YTD', days: 31, reading: 31 }, '1 January to 1 February');
  assert.deepEqual(on[0], { name: '1W', days: 7, reading: 7 });
  assert.deepEqual(on[3], { name: '6M', days: 183, reading: 182 });
  // on 1 January itself the year has not begun to count
  assert.deepEqual(fundRangesOn('2027-01-01').map((r) => r.name), ['1W', '1M', '3M', '6M', '1Y']);
  assert.equal(fundRangesOn('2027-12-31').find((r) => r.name === 'YTD')?.days, 364);
});

test('each period\'s change is rule 9\'s, the same figure the price chart and Dips show', () => {
  const rows = rowsFrom('2025-12-01', '2027-02-01'), periods = fundRanges(rows, DAYS_OFF);
  assert.deepEqual(periods.map((r) => r.name), ['1W', '1M', '3M', '6M', 'YTD', '1Y']);
  for (const p of periods) {
    assert.equal(p.change, rangeChange(rows, p.reading, DAYS_OFF), p.name);
    assert.equal(p.to, '2027-02-01');
    assert.equal(p.close, rows.at(-1)?.[2]);
    assert.ok(Math.abs(p.change - (p.close - p.open) / p.open * 100) < 1e-12, `${p.name}: from its open to the last close`);
    assert.equal(rows.find((r) => r[0] === p.from)?.[1], p.open, `${p.name}: the open is that day's own`);
  }
  // a week back from Monday 1 February is Monday 25 January; the year to date starts on the session nearest 1 January,
  // which is a day off: Thursday 31 December is one day before it, Monday 4 January three days after
  assert.equal(periods[0].from, '2027-01-25');
  assert.equal(periods.find((p) => p.name === 'YTD')?.from, '2026-12-31');
});

test('a period longer than the record is not offered: a short record keeps only the ranges it reaches', () => {
  const last = '2027-02-01';
  assert.deepEqual(fundRanges(rowsFrom('2026-01-15', last), DAYS_OFF).map((r) => r.name), ['1W', '1M', '3M', '6M', 'YTD', '1Y']);
  assert.deepEqual(fundRanges(rowsFrom('2026-07-01', last), DAYS_OFF).map((r) => r.name), ['1W', '1M', '3M', '6M', 'YTD'], 'seven months: no year');
  assert.deepEqual(fundRanges(rowsFrom('2026-12-01', last), DAYS_OFF).map((r) => r.name), ['1W', '1M', 'YTD'], 'two months');
  assert.deepEqual(fundRanges(rowsFrom('2027-01-12', last), DAYS_OFF).map((r) => r.name), ['1W'], 'three weeks: the year began before the record did');
  assert.deepEqual(fundRanges(rowsFrom('2027-01-27', last), DAYS_OFF).map((r) => r.name), [], 'four days');
  assert.deepEqual(fundRanges([], []), []);
});

test('a period that starts before the record does is not offered, even when the session nearest its start is in the record', () => {
  // The record begins on Monday 4 January and ends on Tuesday 2 February. One month back from that Tuesday is Sunday
  // 3 January, a day before the record began. Rule 9's nearest session to it is Monday 4 January, whose open is
  // stored, so a change could be worked out: but it would be a change over less than the month it is named for.
  const rows = rowsFrom('2027-01-04', '2027-02-02');
  assert.equal(rangeChange(rows, 30, DAYS_OFF) === null, false, 'the nearest session has an open');
  assert.deepEqual(fundRanges(rows, DAYS_OFF).map((r) => r.name), ['1W']);
  // a day earlier and the month is whole
  assert.deepEqual(fundRanges(rowsFrom('2026-12-31', '2027-02-02'), DAYS_OFF).map((r) => r.name), ['1W', '1M', 'YTD']);
});

test('a period whose first day has no stored open is left out, not shown as nothing', () => {
  const rows = rowsFrom('2026-01-15', '2027-02-01');
  const week = rows.findIndex((r) => r[0] === '2027-01-25');
  rows[week] = [rows[week][0], /** @type {any} */ (null), rows[week][2], 'x'];
  assert.deepEqual(fundRanges(rows, DAYS_OFF).map((r) => r.name), ['1M', '3M', '6M', 'YTD', '1Y']);
});

test('the range over the last year: its low, its high, where the last close sits and how far it has fallen from the high', () => {
  /** @type {Array<[string, number, number, string]>} */
  const rows = [['2025-06-02', 40, 300, 'x'], ['2026-03-02', 80, 80, 'x'], ['2026-09-01', 119, 120, 'x'], ['2027-02-01', 109, 110, 'x']];
  const y = yearRange(rows);
  // the close of June 2025 is more than a year back, so it is not in the range; the record reaches back a year
  assert.deepEqual(y, { low: 80, high: 120, last: 110, at: 0.75, fall: (110 / 120 - 1) * 100, whole: true });
  assert.deepEqual(rangeRows(rows, RANGES[2][1]).map((r) => r[0]), ['2026-03-02', '2026-09-01', '2027-02-01'], 'the chart\'s own year');
});

test('a record shorter than a year gives the record\'s own range and says so; at the high, the fall is nothing', () => {
  /** @type {Array<[string, number, number, string]>} */
  const rows = [['2026-11-02', 99, 100, 'x'], ['2026-12-01', 90, 95, 'x'], ['2027-02-01', 104, 105, 'x']];
  assert.deepEqual(yearRange(rows), { low: 95, high: 105, last: 105, at: 1, fall: 0, whole: false });
  assert.equal(yearRange(rows.slice(0, 1))?.at, 1, 'one close: low and high are the same');
  assert.equal(yearRange(rows.slice(0, 1))?.whole, false);
  assert.equal(yearRange([]), null);
  // exactly a year back counts as a year
  assert.equal(yearRange([['2026-02-01', 1, 1, 'x'], ['2027-02-01', 1, 2, 'x']])?.whole, true);
  assert.equal(yearRange([['2026-02-02', 1, 1, 'x'], ['2027-02-01', 1, 2, 'x']])?.whole, false);
});

// The buying session, 14:30 to 16:15 in London, on Muscat's clock: 18:30 to 20:15 in winter, an hour earlier in
// summer. Probed at the start, the middle and the last second of a minute, as a phone's clock always has seconds.
test('the buying session in words: before it, during it, after it, and on a day London is closed', () => {
  const HOLIDAYS = ['2027-04-02'];
  // Tuesday 2 February 2027, London on GMT
  for (const s of ['00', '30', '59']) {
    assert.deepEqual(sessionWords(`2027-02-02T09:00:${s}Z`, HOLIDAYS), { state: 'before', text: 'Buying session opens at 18:30' });
    assert.deepEqual(sessionWords(`2027-02-02T14:29:${s}Z`, HOLIDAYS), { state: 'before', text: 'Buying session opens at 18:30' });
    assert.deepEqual(sessionWords(`2027-02-02T14:30:${s}Z`, HOLIDAYS), { state: 'open', text: 'Buying session open until 20:15' });
    assert.deepEqual(sessionWords(`2027-02-02T16:14:${s}Z`, HOLIDAYS), { state: 'open', text: 'Buying session open until 20:15' });
    assert.deepEqual(sessionWords(`2027-02-02T16:15:${s}Z`, HOLIDAYS), { state: 'over', text: 'Buying session over for today' });
    // Tuesday 6 July 2027, London an hour ahead of GMT: the same London hours fall an hour earlier in Muscat
    assert.deepEqual(sessionWords(`2027-07-06T13:29:${s}Z`, HOLIDAYS), { state: 'before', text: 'Buying session opens at 17:30' });
    assert.deepEqual(sessionWords(`2027-07-06T13:30:${s}Z`, HOLIDAYS), { state: 'open', text: 'Buying session open until 19:15' });
    assert.deepEqual(sessionWords(`2027-07-06T15:15:${s}Z`, HOLIDAYS), { state: 'over', text: 'Buying session over for today' });
  }
  // a Saturday, and a holiday on a weekday
  assert.deepEqual(sessionWords('2027-02-06T10:00:00Z', HOLIDAYS), { state: 'closed', text: 'London closed today' });
  assert.deepEqual(sessionWords('2027-04-02T10:00:00Z', HOLIDAYS), { state: 'closed', text: 'London closed today' });
  // the day is London's: late on a Sunday evening in Muscat's small hours it is still Sunday in London
  assert.equal(sessionWords('2027-02-07T23:30:00Z', HOLIDAYS).state, 'closed');
});

test('a yearly cost as typed: a percent from 0 to 5 with up to two decimals, or nothing', () => {
  assert.equal(COST_MAX, 5);
  assert.deepEqual(readCost(''), { ok: true, value: null });
  assert.deepEqual(readCost('   '), { ok: true, value: null });
  assert.deepEqual(readCost('0.2'), { ok: true, value: 0.2 });
  assert.deepEqual(readCost(' 0.22% '), { ok: true, value: 0.22 });
  assert.deepEqual(readCost('0'), { ok: true, value: 0 });
  assert.deepEqual(readCost('5'), { ok: true, value: 5 });
  assert.deepEqual(readCost('5.00'), { ok: true, value: 5 });
  for (const bad of ['5.01', '6', '12', '0.123', '-0.2', 'abc', '0,2', '1e1', '.5', '0.', '100']) {
    const read = readCost(bad);
    assert.equal(read.ok, false, bad);
    if (!read.ok) assert.match(read.problem, /yearly cost/i, bad);
  }
  assert.equal(costText(0.2), '0.20%');
  assert.equal(costText(0), '0.00%');
  assert.equal(costText(1.5), '1.50%');
});

test('a fund\'s details as stored: a mark the app can draw and a cost within its range; anything else is left out', () => {
  assert.deepEqual(cleanDetail({ mark: 'ship', cost: 0.2 }), { mark: 'ship', cost: 0.2 });
  assert.deepEqual(cleanDetail({ mark: 'unicorn', cost: 0.2 }), { cost: 0.2 }, 'a mark from a newer version');
  assert.deepEqual(cleanDetail({ mark: 'ship', cost: 7 }), { mark: 'ship' });
  assert.deepEqual(cleanDetail({ mark: 'ship', cost: -1 }), { mark: 'ship' });
  assert.deepEqual(cleanDetail({ mark: 'ship', cost: '0.2' }), { mark: 'ship' }, 'a cost is a number');
  assert.deepEqual(cleanDetail({ cost: 0.123456 }), { cost: 0.12 });
  assert.deepEqual(cleanDetail({ cost: 0, note: 'x' }), { cost: 0 }, 'nothing a year is a cost; a key the app does not know is not kept');
  for (const none of [null, undefined, 'ship', 3, [], {}]) assert.deepEqual(cleanDetail(none), {});
});

test('the details in use: the file\'s, with what waits on this phone laid over them fund by fund', () => {
  const stored = { AAA: { mark: 'globe', cost: 0.1 }, BBB: { mark: 'house' } };
  assert.deepEqual(detailsInUse(stored, null), stored);
  assert.deepEqual(detailsInUse(stored, { BBB: { mark: 'ship', cost: 0.3 }, CCC: { cost: 0.5 } }), { AAA: { mark: 'globe', cost: 0.1 }, BBB: { mark: 'ship', cost: 0.3 }, CCC: { cost: 0.5 } });
  // a waiting change with no cost takes the stored cost away: the owner emptied the field
  assert.deepEqual(detailsInUse(stored, { AAA: { mark: 'globe' } }).AAA, { mark: 'globe' });
  assert.deepEqual(detailsInUse(undefined, undefined), {});
  assert.deepEqual(detailsInUse(null, { AAA: { mark: 'tree' } }), { AAA: { mark: 'tree' } });
});

// ---------- fund details are saved as a purchase is: queued on the phone, merged on sync ----------

const NOW = '2027-02-10T09:00:00Z';
const TOKEN = 'github_' + 'pat_' + 'demo0123456789abcdefghij';

function setup() {
  const demo = demoFiles(NOW);
  const fake = createFakeGitHub({ files: Object.fromEntries(FILES.map((f) => [f.path, demo[f.name]])) });
  fake.allow(TOKEN);
  return { demo, fake, github: createGitHub({ token: TOKEN, fetch: fake.fetch }), repo: fake.repo, store: memoryStore() };
}
/** The writes GitHub accepted, by file. */
const puts = (/** @type {ReturnType<typeof createFakeGitHub>} */ fake) => fake.log.filter((r) => r.method === 'PUT' && r.status >= 200 && r.status < 300).map((r) => r.path.replace(/^.*\/contents\//, ''));

test('the settings file may carry fund details: for each ticker a mark by name and a yearly cost, each optional', () => {
  for (const ok of [{ fundDetails: {} }, { fundDetails: { AAA: {} } }, { fundDetails: { AAA: { mark: 'globe' } } }, { fundDetails: { 'BRK.B': { cost: 0 } } }, { monthly_usd: 750, appearance: 'light', fundDetails: { AAA: { mark: 'ship', cost: 0.22 } } }]) {
    assert.doesNotThrow(() => checkFile('prefs', ok, 'prefs.json'), JSON.stringify(ok));
  }
  for (const bad of [{ fundDetails: [] }, { fundDetails: { 'not a ticker': {} } }, { fundDetails: { AAA: 'globe' } }, { fundDetails: { AAA: { mark: 3 } } }, { fundDetails: { AAA: { mark: 'Has Capitals' } } }, { fundDetails: { AAA: { cost: '0.2' } } }, { fundDetails: { AAA: { cost: -0.1 } } }]) {
    assert.throws(() => checkFile('prefs', bad, 'prefs.json'), /prefs\.json/, JSON.stringify(bad));
  }
  // a mark is checked as a name, not against a list: a file written by a newer version of the app is still read
  assert.doesNotThrow(() => checkFile('prefs', { fundDetails: { AAA: { mark: 'unicorn' } } }, 'prefs.json'));
});

test('the settings file takes keys a job at an older commit does not know: its schema names no closed list', () => {
  const schema = /** @type {any} */ (SCHEMAS.prefs);
  assert.notEqual(schema.additionalProperties, false);
  assert.equal(schema.required, undefined);
  // the older schema, as the jobs' pinned commit holds it: the three keys it knew, each optional
  const older = { type: 'object', properties: { monthly_usd: schema.properties.monthly_usd, appearance: schema.properties.appearance, livePricesUrl: schema.properties.livePricesUrl } };
  assert.deepEqual(Object.keys(schema.properties), [...Object.keys(older.properties), 'fundDetails']);
});

test('settings with a change laid over them: the appearance is replaced, fund details are merged fund by fund', () => {
  const base = { monthly_usd: 750, appearance: 'dark', fundDetails: { AAA: { mark: 'globe', cost: 0.1 }, BBB: { mark: 'house' } } };
  assert.deepEqual(mergePrefs(base, { appearance: 'light' }), { ...base, appearance: 'light' });
  assert.deepEqual(mergePrefs(base, { fundDetails: { BBB: { mark: 'ship', cost: 0.3 } } }), { monthly_usd: 750, appearance: 'dark', fundDetails: { AAA: { mark: 'globe', cost: 0.1 }, BBB: { mark: 'ship', cost: 0.3 } } });
  assert.deepEqual(mergePrefs({}, { fundDetails: { AAA: { cost: 0.2 } } }), { fundDetails: { AAA: { cost: 0.2 } } });
  assert.deepEqual(base.fundDetails.BBB, { mark: 'house' }, 'the base is not changed');
});

test('a fund\'s details wait on the phone, then are written to prefs.json with everything the file already holds', async () => {
  const { fake, github, repo, store } = setup();
  fake.setFile('data/prefs.json', { monthly_usd: 750, appearance: 'light', fundDetails: { DEMB: { mark: 'house', cost: 0.2 } } });
  await pull({ github, repo, store });
  await queuePrefs(store, { fundDetails: { DEMA: { mark: 'ship', cost: 0.31 } } });
  assert.deepEqual(await readPendingPrefs(store), { fundDetails: { DEMA: { mark: 'ship', cost: 0.31 } } });
  assert.deepEqual(await pushPrefs({ github, repo, store }), { sent: true });
  const want = { monthly_usd: 750, appearance: 'light', fundDetails: { DEMB: { mark: 'house', cost: 0.2 }, DEMA: { mark: 'ship', cost: 0.31 } } };
  assert.deepEqual(fake.file('data/prefs.json'), want);
  assert.deepEqual(puts(fake), ['data/prefs.json']);
  assert.equal(await readPendingPrefs(store), null);
  assert.deepEqual((await readFiles(store)).prefs, want);
});

test('two funds changed before a sync both go out; a second change to one fund replaces its first; an appearance waits with them', async () => {
  const { fake, github, repo, store } = setup();
  fake.setFile('data/prefs.json', { monthly_usd: null });
  await pull({ github, repo, store });
  await Promise.all([
    queuePrefs(store, { fundDetails: { DEMA: { mark: 'ship', cost: 0.31 } } }),
    queuePrefs(store, { fundDetails: { DEMB: { mark: 'bank' } } }),
    queuePrefs(store, { appearance: 'light' }),
  ]);
  await queuePrefs(store, { fundDetails: { DEMA: { mark: 'ship' } } });   // the cost emptied again
  assert.deepEqual(await readPendingPrefs(store), { fundDetails: { DEMA: { mark: 'ship' }, DEMB: { mark: 'bank' } }, appearance: 'light' });
  await pushPrefs({ github, repo, store });
  assert.deepEqual(fake.file('data/prefs.json'), { monthly_usd: null, fundDetails: { DEMA: { mark: 'ship' }, DEMB: { mark: 'bank' } }, appearance: 'light' });
});

test('offline, the details stay on the phone; when the file changed on GitHub meanwhile, they are merged into the new copy', async () => {
  const { fake, github, repo, store } = setup();
  fake.setFile('data/prefs.json', { monthly_usd: 500, fundDetails: { DEMB: { mark: 'house' } } });
  await pull({ github, repo, store });
  await queuePrefs(store, { fundDetails: { DEMA: { mark: 'ship', cost: 0.31 } } });
  fake.state.offline = true;
  await assert.rejects(syncAll({ github, repo, store }));
  assert.deepEqual(await readPendingPrefs(store), { fundDetails: { DEMA: { mark: 'ship', cost: 0.31 } } });
  assert.deepEqual(detailsInUse((await readFiles(store)).prefs.fundDetails, (await readPendingPrefs(store))?.fundDetails), { DEMB: { mark: 'house' }, DEMA: { mark: 'ship', cost: 0.31 } }, 'the phone already shows them');
  // another device changes the amount and another fund's details while this phone is offline
  fake.setFile('data/prefs.json', { monthly_usd: 900, fundDetails: { DEMB: { mark: 'house', cost: 0.2 }, DEMC: { mark: 'code' } } });
  fake.state.offline = false;
  const done = await syncAll({ github, repo, store });
  assert.equal(done.pushError, null);
  assert.equal(await readPendingPrefs(store), null);
  assert.deepEqual(fake.file('data/prefs.json'), { monthly_usd: 900, fundDetails: { DEMB: { mark: 'house', cost: 0.2 }, DEMC: { mark: 'code' }, DEMA: { mark: 'ship', cost: 0.31 } } });
});

test('details that do not fit the settings file, or a setting the phone does not set, are refused before they are stored', async () => {
  const { store } = setup();
  await assert.rejects(queuePrefs(store, /** @type {any} */ ({ fundDetails: { 'not a ticker': { mark: 'ship' } } })), /prefs/);
  await assert.rejects(queuePrefs(store, /** @type {any} */ ({ fundDetails: { DEMA: { cost: -1 } } })), /prefs/);
  await assert.rejects(queuePrefs(store, /** @type {any} */ ({ fundDetails: { DEMA: { mark: 'ship' } }, livePricesUrl: 'https://docs.google.com/spreadsheets/d/e/x/pub?output=csv' })), /fund details/);
  await assert.rejects(queuePrefs(store, /** @type {any} */ ({})), /fund details/);
  assert.equal(await readPendingPrefs(store), null);
});

test('fund details change no figure: the engine\'s result is the same with them and without them', () => {
  const demo = demoFiles(NOW);
  const plain = compute({ ...demo, prefs: { monthly_usd: null } }, demo.buys, NOW).result;
  const detailed = compute(demo, demo.buys, NOW).result;
  assert.ok(demo.prefs.fundDetails.DEMA.cost > 0);
  assert.deepEqual(detailed, plain);
});

// ---------- the top bar ----------

test('the overall gain pinned in the top bar: its amount with its sign and its color; nothing while nothing is owned', () => {
  const now = '2027-02-02T09:00:00Z', demo = demoFiles(now), figures = liveFigures(demo, demo.buys, {});
  const pin = pinnedGain(figures);
  assert.ok(pin);
  assert.match(pin.text, /^[+−]\$[\d,]+\.\d\d$/);
  assert.equal(pin.tone, Number(figures.gain) < 0 ? 'loss' : 'gain');
  assert.equal(pin.text.startsWith('−'), Number(figures.gain) < 0);
  assert.equal(pinnedGain(liveFigures(demo, [], {})), null, 'nothing bought');
  assert.equal(pinnedGain(null), null);
  // an amount that shows as nothing has no sign and no color
  assert.deepEqual(pinnedGain({ ...figures, gain: 0.004 }), { text: '$0.00', tone: '' });
});

test('the bar\'s pinned parts show once the headline has passed under the bar\'s controls, and go when it comes back', () => {
  const bar = { edge: 63, line: 85 };
  assert.equal(barState(bar, { bottom: 200 }, []).pinned, false);
  assert.equal(barState(bar, { bottom: 64 }, []).pinned, false);
  assert.equal(barState(bar, { bottom: 63 }, []).pinned, true);
  assert.equal(barState(bar, { bottom: -300 }, []).pinned, true);
  assert.equal(barState(bar, null, []).pinned, false, 'a screen with no headline pins nothing');
});

test('the bar is over ink while an ink card crosses the middle of its controls', () => {
  const bar = { edge: 63, line: 85 };
  assert.equal(barState(bar, null, []).overInk, false);
  assert.equal(barState(bar, null, [{ top: 120, bottom: 700 }]).overInk, false, 'the card is still under the bar');
  assert.equal(barState(bar, null, [{ top: 86, bottom: 700 }]).overInk, false);
  assert.equal(barState(bar, null, [{ top: 85, bottom: 700 }]).overInk, true);
  assert.equal(barState(bar, null, [{ top: -400, bottom: 85 }]).overInk, true);
  assert.equal(barState(bar, null, [{ top: -400, bottom: 84 }]).overInk, false, 'the card has passed');
  assert.equal(barState(bar, null, [{ top: -900, bottom: -400 }, { top: 40, bottom: 300 }]).overInk, true, 'any one of them');
});
