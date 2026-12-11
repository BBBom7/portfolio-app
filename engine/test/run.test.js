// The whole engine: golden cases on made-up funds, and the promises every caller relies on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { run } from '../index.js';
import { cases } from './golden/cases.js';
import { assertClose, deepFreeze } from './helpers.js';

const results = JSON.parse(readFileSync(new URL('./golden/results.json', import.meta.url), 'utf8'));

for (const c of cases) {
  test(`golden: ${c.name}`, () => {
    assert.ok(results[c.name], 'no expected result for this case');
    assertClose(run(c.inputs, { now: c.now, params: c.params }), results[c.name], c.name);
  });
}

test('golden: every expected result belongs to a case', () => {
  assert.deepEqual(Object.keys(results), cases.map((c) => c.name));
});

test('run: returns the tables under the old tracker\'s ids, in order', () => {
  const out = run(cases[0].inputs, { now: cases[0].now });
  assert.deepEqual(Object.keys(out), ['positions', 'summary', 'sleeves', 'temp', 'action', 'buy_plan', 'order_total', 'projection', 'proj_facts', 'dips']);
  for (const table of Object.values(out)) assert.ok(Array.isArray(table));
});

test('run: the same inputs and clock always give the same result, and inputs are never changed', () => {
  const c = cases[1];
  const inputs = deepFreeze(structuredClone(c.inputs));
  const params = deepFreeze({ ...c.params });
  const first = run(inputs, { now: c.now, params });
  const second = run(inputs, { now: c.now, params });
  assert.deepEqual(first, second);
  assert.deepEqual(inputs, c.inputs);
});

test('run: the clock must be passed in', () => {
  assert.throws(() => run(cases[0].inputs, /** @type {any} */ ({})), /now is required/);
});

test('purity: no clock reads, randomness, network, storage or runtime dependencies in the engine', () => {
  const dir = new URL('../', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(files.includes('index.js') && files.length >= 10);
  const banned = [
    [/\bDate\.now\s*\(/, 'Date.now()'], [/\bnew\s+Date\s*\(\s*\)/, 'new Date() with no argument'], [/\bMath\.random\b/, 'Math.random'],
    [/\bfetch\s*\(/, 'fetch'], [/\bXMLHttpRequest\b/, 'XMLHttpRequest'], [/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/, 'browser storage'],
    [/\bprocess\./, 'process'], [/\bperformance\.now\b/, 'performance.now'], [/\bcrypto\b/, 'crypto'], [/\brequire\s*\(/, 'require'],
  ];
  for (const f of files) {
    const text = readFileSync(new URL(f, dir), 'utf8');
    for (const [re, name] of banned) assert.ok(!(/** @type {RegExp} */ (re)).test(text), `${f} uses ${name}`);
    for (const m of text.matchAll(/^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)) assert.match(m[1], /^\.\/[a-z-]+\.js$/, `${f} imports ${m[1]}`);
  }
});
