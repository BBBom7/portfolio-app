// The part of schema checking the app shares with the jobs, on made-up values.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { problemsIn, checkAgainst } from '../schema-core.js';
import { problems } from '../schema.js';

const read = (/** @type {string} */ name) => JSON.parse(readFileSync(new URL(`../schemas/${name}.json`, import.meta.url), 'utf8'));

test('a schema passed in as an object is checked the same way as one read from a file', () => {
  const bad = [{ ticker: 'DEMA', sleeve: 'Core' }];
  assert.deepEqual(problemsIn(read('plan'), bad, 'plan'), problems('plan', bad));
  assert.deepEqual(problemsIn(read('plan'), [{ ticker: 'DEMA', sleeve: 'Core', target: 50 }], 'plan'), []);
});

test('checkAgainst returns the value, or throws naming the file and the first problems', () => {
  const good = [{ ticker: 'DEMA', shares: 2 }];
  assert.equal(checkAgainst(read('buys'), good, 'data/buys.json'), good);
  assert.throws(() => checkAgainst(read('buys'), [{ shares: 2 }], 'data/buys.json'), /data\/buys\.json does not match its schema: .*ticker/);
});

test('the shared part reads no file, so a browser can load it', () => {
  const source = readFileSync(new URL('../schema-core.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /node:|readFileSync|process\./);
});

test('sleeve labels: the three keys, each once, with a label', () => {
  const schema = read('sleeves');
  const good = [{ key: 'Core', label: 'Wide and home' }, { key: 'Growth', label: 'Software' }, { key: 'Theme', label: 'Ideas' }];
  assert.deepEqual(problemsIn(schema, good, 'sleeves'), []);
  assert.ok(problemsIn(schema, good.slice(0, 2), 'sleeves').length, 'two rows passed');
  assert.ok(problemsIn(schema, [...good.slice(0, 2), { key: 'Other', label: 'x' }], 'sleeves').length, 'an unknown key passed');
  assert.ok(problemsIn(schema, [...good.slice(0, 2), { key: 'Theme', label: '  ' }], 'sleeves').length, 'a blank label passed');
  assert.ok(problemsIn(schema, [...good.slice(0, 2), { key: 'Theme' }], 'sleeves').length, 'a missing label passed');
  assert.ok(problemsIn(schema, { Core: 'x' }, 'sleeves').length, 'an object passed');
});
