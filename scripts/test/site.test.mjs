// The published site: which files it holds, that they are exact copies, and that every import inside it resolves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { siteFiles, REPO, STAMP, WORKER } from '../site-files.mjs';
import { buildSite } from '../build-site.mjs';
import { releaseVersion, precacheList } from '../precache.mjs';

/** @param {import('node:test').TestContext} t */
function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** @param {string} dir @returns {string[]} */
const walk = (dir, base = '') => readdirSync(join(dir, base), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(dir, `${base}${e.name}/`) : [`${base}${e.name}`])).sort();

const files = siteFiles();
const published = new Map(files.map((f) => [f.to, f.from]));

test('the app page, its styles and the probe sit at the top of the site, as they always have', () => {
  assert.equal(published.get('index.html'), 'app/index.html');
  assert.equal(published.get('sw.js'), 'app/sw.js');
  assert.equal(published.get('manifest.webmanifest'), 'app/manifest.webmanifest');
  assert.equal(published.get('probe/index.html'), 'app/probe/index.html');
  assert.equal(published.get('probe/sw.js'), 'app/probe/sw.js');
});

test('the app code, the engine and the shared job files keep their repo paths, so one import path works in both', () => {
  assert.equal(published.get('app/js/main.js'), 'app/js/main.js');
  assert.equal(published.get('engine/index.js'), 'engine/index.js');
  assert.equal(published.get('job/schema-core.js'), 'job/schema-core.js');
  assert.equal(published.get('job/quotes.js'), 'job/quotes.js');
  assert.equal(published.get('job/holidays-london.json'), 'job/holidays-london.json');
  for (const name of ['buys', 'holdings', 'plan', 'prefs', 'prices', 'settings', 'sleeves', 'status']) {
    assert.equal(published.get(`job/schemas/${name}.json`), `job/schemas/${name}.json`);
  }
});

test('tests, job code that needs keys or files, and tools are not published', () => {
  for (const to of published.keys()) {
    assert.doesNotMatch(to, /(^|\/)test\//, `${to} is a test`);
    assert.doesNotMatch(to, /\.test\.m?js$/, `${to} is a test`);
  }
  for (const no of ['job/run.mjs', 'job/fetch-prices.js', 'job/schema.js', 'job/files.js', 'job/providers/eodhd.js', 'scripts/privacy-check.mjs', 'package.json']) {
    assert.equal(published.has(no), false, `${no} is published`);
  }
});

test('every engine module is published, and nothing else sits under engine/', () => {
  const engine = readdirSync(join(REPO, 'engine')).filter((n) => n.endsWith('.js')).map((n) => `engine/${n}`).sort();
  assert.ok(engine.length >= 12);
  assert.deepEqual([...published.keys()].filter((p) => p.startsWith('engine/')).sort(), engine);
});

test('every import inside the published site points at a published file', () => {
  let imports = 0;
  for (const { to, from } of files) {
    if (!to.endsWith('.js')) continue;
    const source = readFileSync(join(REPO, from), 'utf8');
    for (const m of source.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm)) {
      const spec = m[1] ?? m[2];
      assert.match(spec, /^\.\.?\//, `${to} imports "${spec}", which is not a relative path`);
      // the same relative path must resolve in the repo and in the site
      assert.ok(existsSync(join(REPO, posix.join(posix.dirname(from), spec))), `${from} imports ${spec}, which is not in the repo`);
      assert.ok(published.has(posix.join(posix.dirname(to), spec)), `${to} imports ${spec}, which is not published`);
      imports++;
    }
    assert.doesNotMatch(source, /\bimport\s*\(/, `${to} loads code while running; the offline copy needs every file listed`);
    assert.doesNotMatch(source, /from\s+['"]node:/, `${to} needs Node`);
  }
  assert.ok(imports > 20, 'the import scan found too few imports to trust');
});

test('the assembled site is an exact copy of each file, with the commit written into the one stamp file', (t) => {
  const out = join(tempDir(t), 'site');
  const commit = 'a'.repeat(40);
  const result = buildSite({ out, commit });
  assert.equal(result.files, files.length);
  assert.deepEqual(walk(out), [...published.keys()].sort());
  for (const { to, from } of files) {
    if (to === STAMP) continue;
    assert.ok(readFileSync(join(out, to)).equals(readFileSync(join(REPO, from))), `${to} differs from ${from}`);
  }
  assert.match(readFileSync(join(out, STAMP), 'utf8'), new RegExp(`export const COMMIT = '${commit}';`));
  assert.match(readFileSync(join(REPO, STAMP), 'utf8'), /export const COMMIT = '';/);
});

test('assembling again replaces an earlier site, and refuses a folder that is not one', (t) => {
  const dir = tempDir(t);
  const out = join(dir, 'site');
  buildSite({ out, commit: '' });
  writeFileSync(join(out, 'stale.txt'), 'left over');
  buildSite({ out, commit: '' });
  assert.equal(existsSync(join(out, 'stale.txt')), false);
  const other = join(dir, 'notes');
  mkdirSync(other);
  writeFileSync(join(other, 'keep.txt'), 'mine');
  assert.throws(() => buildSite({ out: other, commit: '' }), /not an earlier site/);
  assert.equal(readFileSync(join(other, 'keep.txt'), 'utf8'), 'mine');
  assert.throws(() => buildSite({ out, commit: 'not-a-commit' }), /commit/);
});

test('the fingerprint covers every published file except the worker that carries it', (t) => {
  assert.match(releaseVersion(), /^capitalos-[0-9a-f]{12}$/);
  const copy = join(tempDir(t), 'repo');
  for (const { from } of files) {
    mkdirSync(join(copy, posix.dirname(from)), { recursive: true });
    writeFileSync(join(copy, from), readFileSync(join(REPO, from)));
  }
  const before = releaseVersion(copy);
  assert.equal(before, releaseVersion());
  for (const { from, to } of files) {
    const full = join(copy, from);
    const kept = readFileSync(full);
    writeFileSync(full, Buffer.concat([kept, Buffer.from('\n')]));
    if (to === WORKER) assert.equal(releaseVersion(copy), before, 'the worker changed the fingerprint it carries');
    else assert.notEqual(releaseVersion(copy), before, `${to} is not covered`);
    writeFileSync(full, kept);
  }
});

test('the offline list is every published file but the worker and the probe, with the page under both its names', () => {
  const list = precacheList();
  assert.deepEqual(list.slice(0, 2), ['./', 'index.html']);
  assert.equal(list.includes('sw.js'), false);
  assert.ok(!list.some((p) => p.startsWith('probe/')));
  const expected = [...published.keys()].filter((p) => p !== 'sw.js' && !p.startsWith('probe/')).sort();
  assert.deepEqual([...list.slice(1)].sort(), expected);
  for (const { to, from } of files) assert.ok(statSync(join(REPO, from)).size > 0, `${to} is empty`);
});
