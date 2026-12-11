// The lock on the offline copy: keys, sealing and opening. Made-up values only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PBKDF2_ITERATIONS, randomBytes, keyFromSecret, keyFromPassphrase, normalizePassphrase, seal, open } from '../js/crypto.js';
import { WORDS, suggestPassphrase, pickIndex, SUGGESTED_WORDS } from '../js/passphrase.js';

const text = (/** @type {ArrayBuffer} */ buf) => Buffer.from(buf).toString('latin1');

test('what is sealed opens again with the same key and name, accents and symbols included', async () => {
  const key = await keyFromSecret(randomBytes(32));
  const value = { fund: 'DEMA', note: 'café — 10 €', rows: [1, 2.5, null] };
  assert.deepEqual(await open(key, await seal(key, value, 'file:buys'), 'file:buys'), value);
});

test('a sealed value shows nothing of what is inside, and never looks the same twice', async () => {
  const key = await keyFromSecret(randomBytes(32));
  const a = await seal(key, { ticker: 'DEMA', shares: 12345 }, 'x');
  const b = await seal(key, { ticker: 'DEMA', shares: 12345 }, 'x');
  assert.equal(a.iv.length, 12);
  assert.ok(!text(a.data).includes('DEMA') && !text(a.data).includes('12345'));
  assert.notDeepEqual(a.iv, b.iv);
  assert.notEqual(text(a.data), text(b.data));
});

test('another key, a changed byte or another name does not open it', async () => {
  const key = await keyFromSecret(randomBytes(32));
  const box = await seal(key, { a: 1 }, 'file:buys');
  await assert.rejects(open(await keyFromSecret(randomBytes(32)), box, 'file:buys'));
  await assert.rejects(open(key, box, 'file:prefs'));
  const bent = new Uint8Array(box.data.slice(0));
  bent[0] ^= 1;
  await assert.rejects(open(key, { iv: box.iv, data: bent.buffer }, 'file:buys'));
});

test('the same secret gives the same key, and a key cannot be read back out', async () => {
  const secret = randomBytes(32);
  const box = await seal(await keyFromSecret(secret), 'kept', 'n');
  assert.equal(await open(await keyFromSecret(secret), box, 'n'), 'kept');
  const key = await keyFromSecret(secret);
  assert.equal(key.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('raw', key));
  await assert.rejects(keyFromSecret(randomBytes(16)), /32 bytes/);
});

test('a passphrase key: at least 600,000 rounds, its own salt, and typing differences do not matter', async () => {
  assert.ok(PBKDF2_ITERATIONS >= 600000);
  const salt = randomBytes(16);
  const key = await keyFromPassphrase('amber canoe lantern orbit pebble', salt, PBKDF2_ITERATIONS);
  const box = await seal(key, 'kept', 'n');
  assert.equal(await open(await keyFromPassphrase('  Amber  canoe LANTERN orbit\tpebble ', salt, PBKDF2_ITERATIONS), box, 'n'), 'kept');
  await assert.rejects(open(await keyFromPassphrase('amber canoe lantern orbit pebbles', salt, PBKDF2_ITERATIONS), box, 'n'));
  await assert.rejects(open(await keyFromPassphrase('amber canoe lantern orbit pebble', randomBytes(16), PBKDF2_ITERATIONS), box, 'n'));
  assert.equal(key.extractable, false);
  await assert.rejects(keyFromPassphrase('amber canoe lantern orbit pebble', salt, 599999), /600,000/);
  await assert.rejects(keyFromPassphrase('amber canoe lantern orbit pebble', randomBytes(8), PBKDF2_ITERATIONS), /salt/);
  assert.equal(normalizePassphrase('  Amber  canoe\nLANTERN '), 'amber canoe lantern');
});

test('the word list: at least 1,024 different plain words of three to eight letters', () => {
  assert.ok(WORDS.length >= 1024, `only ${WORDS.length} words`);
  assert.equal(new Set(WORDS).size, WORDS.length, 'a word appears twice');
  for (const w of WORDS) assert.match(w, /^[a-z]{3,8}$/, `"${w}"`);
});

test('a suggested passphrase is five words from the list, picked without bias', () => {
  const words = suggestPassphrase().split(' ');
  assert.equal(words.length, SUGGESTED_WORDS);
  assert.ok(SUGGESTED_WORDS >= 4);
  for (const w of words) assert.ok(WORDS.includes(w));
  assert.notEqual(suggestPassphrase(), suggestPassphrase());
  // a draw above the largest whole multiple of the list size is thrown away, not folded back onto the first words
  const draws = [0xffffffff, 7];
  assert.equal(pickIndex(1000, () => /** @type {number} */ (draws.shift())), 7);
  assert.equal(pickIndex(1000, () => 4294967295 - 296), 999);
  assert.equal(pickIndex(1000, () => 1000), 0);
});
