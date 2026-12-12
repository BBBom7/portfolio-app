// Appearance: dark by default, light, or whatever the iPhone is set to. The choice is one of the phone's own
// settings, written to data/prefs.json beside the monthly amount. Against the stand-in for GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APPEARANCES, schemeFor } from '../js/appearance.js';
import { createGitHub } from '../js/github.js';
import { FILES, pull, syncAll, readFiles, queuePrefs, readPendingPrefs, pushPrefs, queueOp } from '../js/sync.js';
import { checkFile } from '../js/schemas.js';
import { memoryStore } from '../js/store.js';
import { demoFiles } from '../js/demo.js';
import { compute } from '../js/model.js';
import { createFakeGitHub } from '../../e2e/fake-github.js';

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

test('dark unless light is chosen; "Match iPhone" follows the phone', () => {
  assert.deepEqual(APPEARANCES.map((a) => a.value), ['dark', 'light', 'auto']);
  assert.deepEqual(APPEARANCES.map((a) => a.label), ['Dark', 'Light', 'Match iPhone']);
  assert.equal(schemeFor('dark', true), 'dark');
  assert.equal(schemeFor('light', false), 'light');
  assert.equal(schemeFor('auto', true), 'light');
  assert.equal(schemeFor('auto', false), 'dark');
  for (const unknown of [undefined, null, '', 'sepia', 3]) assert.equal(schemeFor(/** @type {any} */ (unknown), true), 'dark', String(unknown));
});

test('the prefs file may carry an appearance, one of the three, beside the monthly amount', () => {
  for (const ok of [{ monthly_usd: null }, { monthly_usd: 750, appearance: 'light' }, { appearance: 'auto' }, { appearance: 'dark' }]) assert.doesNotThrow(() => checkFile('prefs', ok, 'prefs.json'));
  for (const bad of [{ appearance: 'sepia' }, { appearance: true }, { appearance: '' }]) assert.throws(() => checkFile('prefs', bad, 'prefs.json'), /prefs\.json/, JSON.stringify(bad));
});

test('a choice waits on the phone, then is written to prefs.json with everything the file already holds', async () => {
  const { fake, github, repo, store } = setup();
  fake.setFile('data/prefs.json', { monthly_usd: 750 });
  await pull({ github, repo, store });
  assert.deepEqual(await pushPrefs({ github, repo, store }), { sent: false });
  assert.deepEqual(puts(fake), [], 'nothing waiting made a request');

  await queuePrefs(store, { appearance: 'light' });
  assert.deepEqual(await readPendingPrefs(store), { appearance: 'light' });
  assert.deepEqual(await pushPrefs({ github, repo, store }), { sent: true });
  assert.deepEqual(fake.file('data/prefs.json'), { monthly_usd: 750, appearance: 'light' });
  assert.equal(fake.text('data/prefs.json'), JSON.stringify({ monthly_usd: 750, appearance: 'light' }, null, 2) + '\n');
  assert.deepEqual(puts(fake), ['data/prefs.json']);
  assert.equal(await readPendingPrefs(store), null);
  assert.deepEqual((await readFiles(store)).prefs, { monthly_usd: 750, appearance: 'light' });
});

test('a later choice replaces an earlier one that has not gone out yet', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  await queuePrefs(store, { appearance: 'light' });
  await queuePrefs(store, { appearance: 'auto' });
  await pushPrefs({ github, repo, store });
  assert.equal(fake.file('data/prefs.json').appearance, 'auto');
  assert.deepEqual(puts(fake), ['data/prefs.json']);
});

test('when the file changed on GitHub meanwhile, it is read again and the choice is added to the new copy', async () => {
  const { fake, github, repo, store } = setup();
  fake.setFile('data/prefs.json', { monthly_usd: 500 });
  await pull({ github, repo, store });
  fake.setFile('data/prefs.json', { monthly_usd: 900 });   // changed from another device
  await queuePrefs(store, { appearance: 'light' });
  assert.deepEqual(await pushPrefs({ github, repo, store }), { sent: true });
  assert.deepEqual(fake.file('data/prefs.json'), { monthly_usd: 900, appearance: 'light' });
});

test('when prefs.json does not exist yet, it is created with the choice alone', async () => {
  const { fake, github, repo, store } = setup();
  fake.remove('data/prefs.json');
  await pull({ github, repo, store });
  await queuePrefs(store, { appearance: 'auto' });
  assert.deepEqual(await pushPrefs({ github, repo, store }), { sent: true });
  assert.deepEqual(fake.file('data/prefs.json'), { appearance: 'auto' });
});

test('offline, the choice stays on the phone and goes out with the next sync, with any purchase', async () => {
  const { demo, fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  await queuePrefs(store, { appearance: 'light' });
  await queueOp(store, { type: 'put', buy: { id: 'newpurchase000000001', date: '2027-02-09', ticker: 'DEMA', shares: 2, price: 95, fee: 2, how: 'manual' } });
  fake.state.offline = true;
  await assert.rejects(syncAll({ github, repo, store }));
  assert.deepEqual(await readPendingPrefs(store), { appearance: 'light' });
  fake.state.offline = false;
  const done = await syncAll({ github, repo, store });
  assert.equal(done.pushError, null);
  assert.equal(await readPendingPrefs(store), null);
  assert.equal(fake.file('data/prefs.json').appearance, 'light');
  assert.equal(fake.file('data/buys.json').length, demo.buys.length + 1);
  assert.deepEqual(puts(fake).sort(), ['data/buys.json', 'data/prefs.json']);
});

test('a choice that is not one of the three is refused before it is stored', async () => {
  const { store } = setup();
  await assert.rejects(queuePrefs(store, /** @type {any} */ ({ appearance: 'sepia' })), /prefs/);
  await assert.rejects(queuePrefs(store, /** @type {any} */ ({ monthly_usd: 5 })), /appearance/);
  assert.equal(await readPendingPrefs(store), null);
});

test('the appearance changes no figure: the engine\'s result is the same with it and without it', () => {
  const demo = demoFiles(NOW);
  const plain = compute({ ...demo, prefs: { monthly_usd: null } }, demo.buys, NOW).result;
  const light = compute({ ...demo, prefs: { monthly_usd: null, appearance: 'light' } }, demo.buys, NOW).result;
  assert.deepEqual(light, plain);
});
