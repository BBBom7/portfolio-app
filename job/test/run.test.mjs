// The job command on a made-up data folder: what it reads, writes and logs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runJob } from '../run.mjs';
import { checkData } from '../check-data.mjs';
import { lateMornings, slotDone } from '../run-starts.js';
import { formatJson } from '../files.js';
import { createMockProvider } from '../providers/mock.js';
import { problems } from '../schema.js';
import { RULES_VERSION } from '../../engine/index.js';
import { market, PLAN, holidays, emptyPrices } from './helpers.mjs';

const script = fileURLToPath(new URL('../run.mjs', import.meta.url));

/** @param {import('node:test').TestContext} t */
function dataRepo(t) {
  const root = mkdtempSync(join(tmpdir(), 'job-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'data'));
  const files = {
    plan: PLAN, settings: { monthly_usd: 600, first_buy_usd: 600 }, prefs: { monthly_usd: null },
    holdings: [{ ticker: 'DEMA', shares: 60 }, { ticker: 'DEMB', shares: 10 }, { ticker: 'DEMC', shares: 40 }],
    buys: [], prices: emptyPrices(),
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

/**
 * @param {string} root
 * @param {'night' | 'morning'} job
 * @param {string} now
 * @param {Record<string, any>} [options]
 */
async function go(root, job, now, { bars = market(now.slice(0, 10)), cross = bars, trigger = 'schedule', fail = undefined } = {}) {
  /** @type {string[]} */
  const log = [];
  const primary = createMockProvider({ bars, fail }), second = createMockProvider({ bars: cross });
  const result = await runJob({
    job, root, now, log: (line) => log.push(line),
    env: { GITHUB_EVENT_NAME: trigger, APP_COMMIT: 'abc123' },
    primary, cross: second,
  });
  return { ...result, log, calls: [...primary.calls, ...second.calls] };
}

/**
 * Every file under a folder, by its path, with its content.
 * @param {string} root
 * @returns {Record<string, string>}
 */
function files(root) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    out[path.slice(root.length + 1).replaceAll('\\', '/')] = readFileSync(path, 'utf8');
  }
  return out;
}

/** @param {string} root */
const startsLog = (root) => readFileSync(join(root, 'evidence/phase-2/run-starts.csv'), 'utf8');

test('night run: writes prices, whole bars, status and the run start, all valid', async (t) => {
  const root = dataRepo(t);
  const r = await go(root, 'night', '2027-03-03T21:15:00Z');
  assert.equal(r.exitCode, 0);
  assert.deepEqual(problems('prices', json(root, 'data/prices.json')), []);
  const status = json(root, 'data/status.json');
  assert.deepEqual(problems('status', status), []);
  assert.deepEqual([status.plannedStart, status.actualStart, status.lastRun], ['2027-03-03T21:10:00.000Z', '2027-03-03T21:15:00.000Z', '2027-03-03T21:15:00.000Z']);
  assert.deepEqual([status.engineVersion, status.appCommit], [RULES_VERSION, 'abc123']);
  assert.deepEqual(readdirSync(join(root, 'data/bars')).sort(), ['DEMA.json', 'DEMB.json', 'DEMC.json', 'SPX.json']);
  assert.equal(startsLog(root),
    'job,trigger,planned_start,actual_start,delay_minutes,result\nnight,schedule,2027-03-03T21:10:00.000Z,2027-03-03T21:15:00.000Z,5,done\n');
  assert.equal(existsSync(join(root, 'evidence/phase-2/performance-readings')), false);
  assert.deepEqual(checkData(root).problems, []);
});

test('run slots: a dispatched run belongs to its slot from the slot\'s first second, and records its delay', async (t) => {
  /** @type {Array<[string, string, string]>} started, slot, delay in minutes */
  const cases = [
    ['2027-03-03T21:10:00Z', '2027-03-03T21:10:00.000Z', '0'],
    ['2027-03-03T21:10:59Z', '2027-03-03T21:10:00.000Z', '1'],
    ['2027-03-03T21:11:30Z', '2027-03-03T21:10:00.000Z', '2'],
    // One second early is the slot before. The outside starter fires a minute after each slot for this reason.
    ['2027-03-03T21:09:59Z', '2027-03-02T21:10:00.000Z', '1440'],
  ];
  for (const [started, slot, delay] of cases) {
    const root = dataRepo(t);
    await go(root, 'night', started, { trigger: 'workflow_dispatch' });
    assert.equal(json(root, 'data/status.json').plannedStart, slot, started);
    assert.equal(startsLog(root).split('\n').at(-2), `night,workflow_dispatch,${slot},${new Date(started).toISOString()},${delay},done`);
  }
});

test('run slots: a late run whose slot is already done asks for nothing and changes no file', async (t) => {
  const root = dataRepo(t);
  // The outside starter's run, a minute after the slot. The close of 4 March is not expected yet.
  const first = await go(root, 'morning', '2027-03-04T02:41:00Z', { trigger: 'workflow_dispatch', bars: market('2027-03-04') });
  assert.equal(first.exitCode, 0);
  assert.ok(first.calls.length > 0);
  const before = files(root);
  // GitHub's own run for the same slot, 15 hours late. By now the source has a new close it would ask for.
  const late = await go(root, 'morning', '2027-03-04T17:40:00Z', { bars: market('2027-03-04') });
  assert.deepEqual(late.calls, []);
  assert.deepEqual(files(root), before);
  assert.equal(late.exitCode, 0);
  assert.equal(late.dips, null);
  assert.deepEqual(late.log, ['morning: the run due 2027-03-04T02:40:00.000Z was done by workflow_dispatch at 2027-03-04T02:41:00.000Z; nothing asked, nothing written']);
  // The next slot runs as usual, and a done slot of the other job doesn't count.
  await go(root, 'night', '2027-03-04T21:11:00Z', { trigger: 'workflow_dispatch', bars: market('2027-03-04') });
  const next = await go(root, 'morning', '2027-03-05T02:41:00Z', { trigger: 'workflow_dispatch', bars: market('2027-03-05') });
  assert.ok(!next.log.some((l) => /nothing asked/.test(l)));
  assert.equal(startsLog(root).split('\n').at(-2), 'morning,workflow_dispatch,2027-03-05T02:40:00.000Z,2027-03-05T02:41:00.000Z,1,done');
});

test('run slots: a run that failed in every request leaves its slot open for the late run', async (t) => {
  const root = dataRepo(t);
  const failed = await go(root, 'morning', '2027-03-04T02:41:00Z', { trigger: 'workflow_dispatch', fail: ['SPX', 'DEMA', 'DEMB', 'DEMC'] });
  assert.equal(failed.exitCode, 1);
  assert.equal(startsLog(root).split('\n').at(-2), 'morning,workflow_dispatch,2027-03-04T02:40:00.000Z,2027-03-04T02:41:00.000Z,1,failed');
  const late = await go(root, 'morning', '2027-03-04T17:40:00Z');
  assert.equal(late.exitCode, 0);
  assert.ok(late.calls.length > 0);
  assert.equal(startsLog(root).split('\n').at(-2), 'morning,schedule,2027-03-04T02:40:00.000Z,2027-03-04T17:40:00.000Z,900,done');
});

test('run slots: a local run has no slot, so it always runs and has no planned start', async (t) => {
  const root = dataRepo(t);
  await go(root, 'night', '2027-03-03T21:15:00Z', { trigger: '' });
  await go(root, 'night', '2027-03-03T21:20:00Z', { trigger: '' });
  assert.equal(json(root, 'data/status.json').plannedStart, null);
  assert.match(startsLog(root), /\nnight,manual,,2027-03-03T21:15:00.000Z,,done\nnight,manual,,2027-03-03T21:20:00.000Z,,done\n$/);
});

test('run slots: the log\'s old header gains the result column, and older rows stay as they were', async (t) => {
  const root = dataRepo(t);
  const old = 'job,trigger,planned_start,actual_start,delay_minutes\nmorning,schedule,2027-03-03T02:40:00.000Z,2027-03-03T08:00:00.000Z,320\n';
  mkdirSync(join(root, 'evidence/phase-2'), { recursive: true });
  writeFileSync(join(root, 'evidence/phase-2/run-starts.csv'), old);
  await go(root, 'night', '2027-03-03T21:15:00Z');
  assert.equal(startsLog(root), 'job,trigger,planned_start,actual_start,delay_minutes,result\n'
    + 'morning,schedule,2027-03-03T02:40:00.000Z,2027-03-03T08:00:00.000Z,320\n'
    + 'night,schedule,2027-03-03T21:10:00.000Z,2027-03-03T21:15:00.000Z,5,done\n');
});

test('run slots: only a run of the same job, for the same slot, that finished counts as done', () => {
  const csv = ['job,trigger,planned_start,actual_start,delay_minutes,result',
    'morning,schedule,2027-03-01T02:40:00.000Z,2027-03-01T17:00:00.000Z,860,done',
    'morning,workflow_dispatch,2027-03-02T02:40:00.000Z,2027-03-02T02:41:00.000Z,1,failed',
    'night,workflow_dispatch,2027-03-02T02:40:00.000Z,2027-03-02T02:41:00.000Z,1,done',
    'morning,schedule,2027-03-03T02:40:00.000Z,2027-03-03T08:00:00.000Z,320',
  ].join('\n');
  assert.deepEqual(slotDone(csv, 'morning', '2027-03-01T02:40:00.000Z'), { trigger: 'schedule', actual: '2027-03-01T17:00:00.000Z' });
  assert.equal(slotDone(csv, 'morning', '2027-03-02T02:40:00.000Z'), null);
  assert.equal(slotDone(csv, 'morning', '2027-03-03T02:40:00.000Z'), null);
  assert.equal(slotDone('', 'morning', '2027-03-01T02:40:00.000Z'), null);
});

test('morning run: logs all three readings of both changes for the latest close', async (t) => {
  const root = dataRepo(t);
  const r = await go(root, 'morning', '2027-03-04T02:41:00Z', { bars: market('2027-03-03') });
  assert.equal(r.exitCode, 0);
  const file = json(root, 'evidence/phase-2/performance-readings/2027-03-03.json');
  assert.equal(file.date, '2027-03-03');
  assert.deepEqual(Object.keys(file.funds), ['DEMA', 'DEMB', 'DEMC']);
  for (const period of ['perf_1m', 'perf_3m']) {
    for (const reading of ['nearest', 'on_or_before', 'on_or_after']) assert.equal(typeof file.funds.DEMA[period][reading].change, 'number');
  }
  assert.equal(file.funds.DEMA.close, json(root, 'data/prices.json').funds.DEMA.at(-1)[2]);
  assert.equal(file.funds.DEMA.perf_1m.target_date, '2027-02-01');
});

test('morning run: computes the dips and sends nothing; a stale fund cannot raise an alert', async (t) => {
  const root = dataRepo(t);
  const r = await go(root, 'morning', '2027-03-04T02:41:00Z', { bars: withDip('2027-03-03') });
  assert.deepEqual(r.dips, { eligible: ['DEMB'], blocked: [] });
  assert.ok(r.log.some((l) => /nothing is sent/.test(l)));
  assert.equal(existsSync(join(root, 'data/alerts.json')), false);
  const late = await go(root, 'morning', '2027-03-05T02:41:00Z', { bars: withDip('2027-03-04'), fail: ['DEMB'] });
  assert.deepEqual(late.dips, { eligible: [], blocked: ['DEMB'] });
});

test('every request failing fails the run, after the files are written', async (t) => {
  const root = dataRepo(t);
  await go(root, 'night', '2027-03-03T21:15:00Z');
  const r = await go(root, 'night', '2027-03-04T21:15:00Z', { fail: ['SPX', 'DEMA', 'DEMB', 'DEMC'] });
  assert.equal(r.exitCode, 1);
  assert.deepEqual(json(root, 'data/status.json').stale, ['DEMA', 'DEMB', 'DEMC', 'SPX']);
});

test('a data file that does not match its schema stops the run before anything is asked or written', async (t) => {
  const root = dataRepo(t);
  writeFileSync(join(root, 'data/plan.json'), JSON.stringify([{ ticker: '../escape', sleeve: 'Core', target: 1 }]));
  const primary = createMockProvider();
  await assert.rejects(runJob({ job: 'night', root, now: '2027-03-03T21:15:00Z', env: {}, primary, cross: null, log: () => {} }), /plan\.json does not match its schema/);
  assert.deepEqual(primary.calls, []);
  assert.equal(existsSync(join(root, 'data/status.json')), false);
});

test('past the end of the holiday list the run warns', async (t) => {
  const root = dataRepo(t);
  const r = await go(root, 'night', '2029-01-03T21:15:00Z', { bars: {} });
  assert.ok(r.log.some((l) => /^::warning::.*holiday list/.test(l)));
});

test('late mornings: after 12:00 in Muscat, counted over the first ten trading days', () => {
  const row = (/** @type {string} */ day, /** @type {string} */ time) => `morning,schedule,${day}T02:40:00.000Z,${day}T${time}:00.000Z,0`;
  const days = ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05', '2027-03-08', '2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12', '2027-03-15'];
  const lines = days.map((d, i) => row(d, i < 3 || i === 10 ? '08:01' : '08:00'));
  const csv = ['job,trigger,planned_start,actual_start,delay_minutes', row('2027-03-06', '09:00'), ...lines, 'night,schedule,x,y,0', 'morning,workflow_dispatch,,2027-03-01T11:00:00.000Z,'].join('\n');
  assert.deepEqual(lateMornings(csv, holidays), { days: 10, late: 3 });
});

test('data files are written one row to a line', () => {
  assert.equal(formatJson({ a: [['2027-03-01', 1, null, 'x']], b: {}, c: [] }), '{\n  "a": [\n    ["2027-03-01", 1, null, "x"]\n  ],\n  "b": {},\n  "c": []\n}\n');
});

test('checkData: finds a close that differs between the prices and the bars, and a missing bar file', async (t) => {
  const root = dataRepo(t);
  await go(root, 'night', '2027-03-03T21:15:00Z');
  const bars = json(root, 'data/bars/DEMA.json');
  bars.at(-1)[4] += 1;
  writeFileSync(join(root, 'data/bars/DEMA.json'), JSON.stringify(bars));
  rmSync(join(root, 'data/bars/DEMC.json'));
  const found = checkData(root);
  assert.equal(found.problems.length, 2);
  assert.match(found.problems.join('\n'), /DEMA: 1 close\(s\) differ/);
  assert.match(found.problems.join('\n'), /DEMC: no bar file/);
  const out = spawnSync(process.execPath, [fileURLToPath(new URL('../check-data.mjs', import.meta.url)), root], { encoding: 'utf8' });
  assert.equal(out.status, 1);
});

test('checkData: the sleeve labels are optional, and are checked when the file is there', async (t) => {
  const root = dataRepo(t);
  await go(root, 'night', '2027-03-03T21:15:00Z');
  assert.ok(!checkData(root).lines.some((l) => /sleeves/.test(l)));
  writeFileSync(join(root, 'data/sleeves.json'), JSON.stringify([{ key: 'Core', label: 'Wide and home' }, { key: 'Growth', label: 'Software' }, { key: 'Theme', label: 'Ideas' }]));
  const good = checkData(root);
  assert.deepEqual(good.problems, []);
  assert.ok(good.lines.includes('data/sleeves.json passes its schema'));
  writeFileSync(join(root, 'data/sleeves.json'), JSON.stringify([{ key: 'Core', label: 'Wide and home' }]));
  assert.match(checkData(root).problems.join('\n'), /data\/sleeves\.json does not match its schema/);
});

test('command line: the job name and the data folder are needed, and the first source needs its key', (t) => {
  const root = dataRepo(t);
  const usage = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(usage.status, 2);
  assert.match(usage.stderr, /usage: node job\/run\.mjs <night\|morning> <data folder>/);
  const env = { ...process.env };
  delete env.EODHD_API_KEY;
  const noKey = spawnSync(process.execPath, [script, 'night', root], { encoding: 'utf8', env });
  assert.equal(noKey.status, 2);
  assert.match(noKey.stderr, /EODHD_API_KEY is not set/);
});

test('command line: a key never appears in the output of a failing run', (t) => {
  const root = dataRepo(t);
  const key = 'zz-secret-key-value';
  // Network calls are refused here, with an error that quotes the address.
  const hook = join(root, 'offline.mjs');
  writeFileSync(hook, 'globalThis.fetch = async (url) => { throw new Error("offline " + url); };\n');
  const out = spawnSync(process.execPath, ['--import', pathToFileURL(hook).href, script, 'night', root], { encoding: 'utf8', env: { ...process.env, EODHD_API_KEY: key, ALPHAVANTAGE_API_KEY: key } });
  const all = out.stdout + out.stderr + readFileSync(join(root, 'data/status.json'), 'utf8');
  assert.equal(out.status, 1);
  assert.match(all, /offline https:\/\/eodhd\.com\/api\/search\/DEMA\?api_token=\*\*\*/);
  assert.ok(!all.includes(key));
});
