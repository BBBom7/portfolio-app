// The deploy workflow and the two scripts that assemble the published site (security review S1, 11 Dec 2026).
// The job that builds what GitHub Pages serves must run nothing but this repo's own code: no package install,
// no browser download, no tests. Only the last job may publish.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../site-files.mjs';

const read = (/** @type {string} */ p) => readFileSync(join(REPO, p), 'utf8');

/**
 * The jobs of a workflow file, by name, as their own text. Enough for these checks; not a YAML reader.
 * @param {string} text
 * @returns {{ top: string, jobs: Record<string, string> }}
 */
function workflow(text) {
  const at = text.indexOf('\njobs:\n');
  assert.ok(at > 0, 'no jobs block');
  /** @type {Record<string, string>} */
  const jobs = {};
  let name = '';
  for (const line of text.slice(at + 7).split('\n')) {
    const start = /^ {2}([a-z][a-z0-9_-]*):\s*$/.exec(line);
    if (start) { name = start[1]; jobs[name] = ''; } else if (name) jobs[name] += line + '\n';
  }
  return { top: text.slice(0, at), jobs };
}

/** The permissions block of a job or of the top of the file, as sorted "name: level" lines. @param {string} text @param {string} indent */
function permissions(text, indent) {
  const m = new RegExp(`^${indent}permissions:\\n((?:${indent}  .+\\n)+)`, 'm').exec(text);
  return m ? m[1].split('\n').map((l) => l.trim()).filter(Boolean).sort() : null;
}

const deploy = workflow(read('.github/workflows/deploy.yml'));

test('the scripts that assemble the site use Node\'s own modules and nothing installed', () => {
  for (const [file, allowed] of /** @type {const} */ ([['scripts/site-files.mjs', []], ['scripts/build-site.mjs', ['./site-files.mjs']]])) {
    const source = read(file);
    const imports = [...source.matchAll(/^\s*import\s[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/gm)].map((m) => m[1] ?? m[2] ?? m[3]);
    assert.ok(imports.length >= 3, `${file}: the import scan found too few imports to trust`);
    for (const spec of imports) {
      assert.ok(spec.startsWith('node:') || /** @type {readonly string[]} */ (allowed).includes(spec), `${file} imports "${spec}": only node: modules${allowed.length ? ` and ${allowed.join(', ')}` : ''} are allowed`);
    }
    assert.doesNotMatch(source, /\brequire\s*\(/, `${file} uses require`);
  }
});

test('the workflow as a whole may only read the repository', () => {
  assert.deepEqual(permissions(deploy.top, ''), ['contents: read']);
  assert.deepEqual(Object.keys(deploy.jobs), ['test', 'site', 'deploy']);
});

test('test: installs, checks and runs the browser tests, and can only read', () => {
  const job = deploy.jobs.test;
  assert.deepEqual(permissions(job, '    '), ['contents: read']);
  for (const step of ['npm ci', 'npm run check', 'npm run e2e']) assert.ok(job.includes(`run: ${step}`), `missing "${step}"`);
  assert.doesNotMatch(job, /upload-pages-artifact|deploy-pages|build-site/);
});

test('site: after the tests, on a fresh runner, it only checks out and copies: no install, no tests', () => {
  const job = deploy.jobs.site;
  assert.deepEqual(permissions(job, '    '), ['contents: read']);
  assert.match(job, /^ {4}needs: test$/m);
  const runs = [...job.matchAll(/^\s+(?:- )?run: (.+)$/gm)].map((m) => m[1]);
  assert.deepEqual(runs, ['node scripts/build-site.mjs']);
  assert.doesNotMatch(job, /\bnpm\b|\bnpx\b|playwright|setup-node/);
  const uses = [...job.matchAll(/uses: ([^@\s]+)@/g)].map((m) => m[1]);
  assert.deepEqual(uses, ['actions/checkout', 'actions/upload-pages-artifact']);
  assert.match(job, /path: site\n/);
  assert.match(job, /persist-credentials: false/);
});

test('deploy: the only job that may publish, and it runs no code from the repository', () => {
  const job = deploy.jobs.deploy;
  assert.deepEqual(permissions(job, '    '), ['id-token: write', 'pages: write']);
  assert.match(job, /^ {4}needs: site$/m);
  assert.doesNotMatch(job, /actions\/checkout|\brun:/);
  for (const [name, text] of Object.entries(deploy.jobs)) {
    if (name !== 'deploy') assert.doesNotMatch(text, /pages: write|id-token: write/, `${name} can publish`);
  }
  assert.doesNotMatch(deploy.top, /pages: write|id-token: write/);
});

test('every action in both workflows is pinned to a full commit', () => {
  for (const file of ['.github/workflows/deploy.yml', '.github/workflows/ci.yml']) {
    const uses = [...read(file).matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    assert.ok(uses.length >= 2);
    for (const u of uses) assert.match(u, /^[\w./-]+@[0-9a-f]{40}$/, `${file}: ${u} is not pinned to a commit`);
  }
});

// Decided 12 Dec 2026 (V1). Chromium gates CI and the deploy. WebKit's test build hangs and misreports on the
// development PC, so it runs as a job of its own in CI, with a time limit.
// Decided 14 Dec 2026 (B): WebKit passed on all 7 pushes of Phase 4, so a WebKit failure now fails CI. It still
// gates nothing else: the deploy runs its own Chromium tests and never waits for it.
const ci = workflow(read('.github/workflows/ci.yml'));
const scripts = JSON.parse(read('package.json')).scripts;

test('CI can only read, and Chromium is the browser that gates CI and the deploy', () => {
  assert.deepEqual(permissions(ci.top, ''), ['contents: read']);
  assert.deepEqual(Object.keys(ci.jobs), ['check', 'webkit']);
  assert.equal(scripts.e2e, 'playwright test --project=chromium');
  for (const [name, job] of /** @type {const} */ ([['CI check', ci.jobs.check], ['deploy test', deploy.jobs.test]])) {
    assert.match(job, /run: npx playwright install --with-deps chromium\n/, name);
    assert.ok(job.includes('run: npm run e2e\n'), name);
    assert.doesNotMatch(job, /webkit|continue-on-error/i, name);
  }
});

test('WebKit gates CI, not the deploy: ten minutes at most, a failure fails CI, and no job waits for it', () => {
  const job = ci.jobs.webkit;
  assert.equal(scripts['e2e:webkit'], 'playwright test --project=webkit');
  assert.match(job, /^ {4}timeout-minutes: 10$/m);
  assert.doesNotMatch(job, /continue-on-error/, 'a WebKit failure must fail CI');
  assert.match(job, /run: npx playwright install --with-deps webkit\n/);
  assert.ok(job.includes('run: npm run e2e:webkit\n'));
  for (const text of [...Object.values(ci.jobs), ...Object.values(deploy.jobs)]) assert.doesNotMatch(text, /^ {4}needs:.*webkit/m);
  assert.doesNotMatch(read('.github/workflows/deploy.yml'), /webkit/i);
});

// Found 12 Dec 2026, on the first push of these workflows: GitHub's "ubuntu-latest" is Ubuntu 26.04, and
// Playwright 1.60.0 cannot install a browser there ("Playwright does not support chromium on ubuntu26.04-x64").
// Playwright supports Ubuntu 26.04 from 1.61 on. So the version is pinned exactly, at 1.61 or later, and the
// jobs that download a browser are back on "ubuntu-latest" with every other job. A version that moves by itself,
// or one older than 1.61, fails here before it fails on the runner.
test('Playwright is pinned exactly, at a version that can install a browser on Ubuntu 26.04', () => {
  const version = JSON.parse(read('package.json')).devDependencies['@playwright/test'];
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  assert.ok(m, `"${version}" is a range, not one exact version`);
  assert.ok(Number(m[1]) > 1 || (Number(m[1]) === 1 && Number(m[2]) >= 61), `${version} cannot install a browser on Ubuntu 26.04`);
  const locked = JSON.parse(read('package-lock.json')).packages;
  for (const name of ['@playwright/test', 'playwright', 'playwright-core']) assert.equal(locked[`node_modules/${name}`].version, version, `the lockfile holds another ${name}`);
});

test('each job that downloads a browser runs on ubuntu-latest, and no other job downloads one', () => {
  const browserJobs = /** @type {const} */ ([['deploy test', deploy.jobs.test], ['CI check', ci.jobs.check], ['CI webkit', ci.jobs.webkit]]);
  for (const [name, job] of browserJobs) {
    assert.match(job, /playwright install/, name);
    assert.match(job, /^ {4}runs-on: ubuntu-latest$/m, name);
  }
  const all = { ...Object.fromEntries(Object.entries(deploy.jobs).map(([n, t]) => [`deploy ${n}`, t])), ...Object.fromEntries(Object.entries(ci.jobs).map(([n, t]) => [`CI ${n}`, t])) };
  for (const [name, job] of Object.entries(all)) {
    if (/playwright/.test(job)) assert.ok(browserJobs.some(([known]) => known === name), `${name} downloads a browser and is not in this test`);
  }
});
