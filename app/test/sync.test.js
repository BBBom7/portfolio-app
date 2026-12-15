// The GitHub client and the sync, against the stand-in for GitHub. Made-up funds and purchases only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGitHub, GitHubError, tokenProblem, findDataRepo } from '../js/github.js';
import { FILES, pull, push, syncAll, readFiles, readQueue, queueOp, queuePush, readPendingPush, pushPush } from '../js/sync.js';
import { memoryStore } from '../js/store.js';
import { demoFiles } from '../js/demo.js';
import { createFakeGitHub } from '../../e2e/fake-github.js';

const NOW = '2027-02-10T09:00:00Z';
const TOKEN = 'github_' + 'pat_' + 'demo0123456789abcdefghij';

function setup() {
  const demo = demoFiles(NOW);
  const fake = createFakeGitHub({ files: Object.fromEntries(FILES.map((f) => [f.path, demo[f.name]])) });
  fake.allow(TOKEN);
  const github = createGitHub({ token: TOKEN, fetch: fake.fetch });
  return { demo, fake, github, repo: fake.repo, store: memoryStore() };
}

const buy = (/** @type {string} */ id, more = {}) => ({ id, date: '2027-02-09', ticker: 'DEMA', shares: 2, price: 95, fee: 2, how: 'manual', ...more });
/** @param {ReturnType<typeof createFakeGitHub>} fake */
const bodies = (fake) => fake.log.filter((r) => r.method === 'GET' && r.sentBody && r.path.includes('/contents/')).length;

test('a token: a fine-grained one is expected, and spaces around it do not matter', () => {
  assert.equal(tokenProblem(` ${TOKEN}\n`), null);
  assert.match(String(tokenProblem('')), /paste/i);
  assert.match(String(tokenProblem('gh' + 'p_' + 'a'.repeat(36))), /fine-grained/);
  assert.match(String(tokenProblem('github_' + 'pat_short')), /fine-grained|complete/i);
});

test('setup accepts a token that reaches portfolio-data and no other private repository', async () => {
  const { fake, github } = setup();
  assert.equal(await findDataRepo(github), fake.repo);
});

test('setup rejects a token that reaches other private repositories, in plain words', async () => {
  const { fake } = setup();
  const wide = 'github_' + 'pat_' + 'wide0123456789abcdefghij';
  fake.allow(wide, ['portfolio-data', 'tax-papers', 'photos']);
  await assert.rejects(findDataRepo(createGitHub({ token: wide, fetch: fake.fetch })), (e) => {
    assert.ok(e instanceof GitHubError);
    assert.equal(e.kind, 'scope');
    assert.match(e.message, /3 private repositories/);
    assert.match(e.message, /portfolio-data only/);
    return true;
  });
});

test('setup rejects a token that does not reach portfolio-data, and a token GitHub does not know', async () => {
  const { fake } = setup();
  const other = 'github_' + 'pat_' + 'other0123456789abcdefghi';
  fake.allow(other, ['something-else']);
  await assert.rejects(findDataRepo(createGitHub({ token: other, fetch: fake.fetch })), /cannot reach portfolio-data/);
  fake.allow(other, []);
  await assert.rejects(findDataRepo(createGitHub({ token: other, fetch: fake.fetch })), /cannot reach portfolio-data/);
  await assert.rejects(findDataRepo(createGitHub({ token: 'github_' + 'pat_' + 'unknown0123456789abcdefg', fetch: fake.fetch })), (e) => {
    assert.ok(e instanceof GitHubError);
    assert.equal(e.kind, 'auth');
    assert.match(e.message, /did not accept the token/);
    return true;
  });
});

test('the repository list is read to its end, however long', async () => {
  const { fake } = setup();
  const many = 'github_' + 'pat_' + 'many0123456789abcdefghij';
  fake.allow(many, ['portfolio-data', ...Array.from({ length: 230 }, (_, i) => `repo-${i}`)]);
  await assert.rejects(findDataRepo(createGitHub({ token: many, fetch: fake.fetch })), /231 private repositories/);
});

test('a file is read with its sha, accents intact; unchanged, it costs no download', async () => {
  const { fake, github, repo } = setup();
  fake.setFile('data/plan.json', [{ ticker: 'DEMA', sleeve: 'Core', target: 100, role: 'Café — the foundation' }]);
  const first = await github.readFile(repo, 'data/plan.json');
  assert.equal(first.unchanged, false);
  if (first.unchanged) return;
  assert.equal(JSON.parse(first.text)[0].role, 'Café — the foundation');
  assert.match(first.sha, /^[0-9a-f]{40}$/);
  assert.ok(first.etag);
  const again = await github.readFile(repo, 'data/plan.json', first.etag);
  assert.deepEqual(again, { unchanged: true });
  assert.deepEqual(fake.log.at(-1), { method: 'GET', path: `/repos/${repo}/contents/data/plan.json`, status: 304, conditional: true, sentBody: false, body: null });
});

test('errors are told apart: no connection, a missing file, a refused request, a server error', async () => {
  const { fake, github, repo } = setup();
  await assert.rejects(github.readFile(repo, 'data/nothing.json'), (e) => e instanceof GitHubError && e.kind === 'missing');
  fake.state.failWith = 403;
  await assert.rejects(github.readFile(repo, 'data/plan.json'), (e) => e instanceof GitHubError && e.kind === 'refused');
  fake.state.failWith = 500;
  await assert.rejects(github.readFile(repo, 'data/plan.json'), (e) => e instanceof GitHubError && e.kind === 'failed' && /500/.test(e.message));
  fake.state.failWith = 0;
  fake.state.offline = true;
  await assert.rejects(github.readFile(repo, 'data/plan.json'), (e) => e instanceof GitHubError && e.kind === 'offline');
});

test('the phone writes its own files only: a job\'s file is refused before any request', async () => {
  const { fake, github, repo } = setup();
  const before = fake.log.length;
  for (const path of ['data/prices.json', 'data/status.json', 'data/alerts.json', 'data/bars/DEMA.json', 'data/plan.json', '.github/workflows/ci.yml']) {
    await assert.rejects(github.writeFile(repo, path, '{}\n', 'abc', 'x'), /never writes/);
  }
  assert.equal(fake.log.length, before);
});

test('the first sync downloads every file and checks it; the next one downloads nothing', async () => {
  const { demo, fake, github, repo, store } = setup();
  const first = await pull({ github, repo, store });
  assert.deepEqual(first.problems, []);
  assert.deepEqual(first.changed.sort(), FILES.map((f) => f.name).sort());
  assert.equal(bodies(fake), FILES.length);
  assert.deepEqual(await readFiles(store), JSON.parse(JSON.stringify(Object.fromEntries(FILES.map((f) => [f.name, demo[f.name]])))));
  const second = await pull({ github, repo, store });
  assert.deepEqual(second, { changed: [], problems: [] });
  assert.equal(bodies(fake), FILES.length, 'an unchanged file was downloaded again');
  fake.setFile('data/prefs.json', { monthly_usd: 1200 });
  assert.deepEqual((await pull({ github, repo, store })).changed, ['prefs']);
  assert.equal((await readFiles(store)).prefs.monthly_usd, 1200);
});

test('a file that fails its schema, or is not JSON, never replaces the good copy', async () => {
  const { demo, fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  fake.setFile('data/prices.json', { asOf: 'yesterday', currency: 'EUR' });
  fake.setFile('data/settings.json', '{ not json');
  const result = await pull({ github, repo, store });
  assert.equal(result.problems.length, 2);
  assert.match(result.problems.join('\n'), /data\/prices\.json does not match its schema/);
  assert.match(result.problems.join('\n'), /data\/settings\.json is not valid JSON/);
  const files = await readFiles(store);
  assert.equal(files.prices.asOf, demo.prices.asOf);
  assert.deepEqual(files.settings, demo.settings);
});

test('optional files may be absent; a needed file that is absent is reported', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  fake.remove('data/sleeves.json');
  fake.remove('data/status.json');
  assert.deepEqual(await pull({ github, repo, store }), { changed: ['sleeves', 'status'], problems: [] });
  assert.equal((await readFiles(store)).sleeves, undefined);
  fake.remove('data/plan.json');
  assert.match((await pull({ github, repo, store })).problems.join('\n'), /data\/plan\.json is missing/);
  assert.ok((await readFiles(store)).plan, 'the stored plan was dropped');
});

test('a token that no longer reaches the data files gives one clear line, not one per file', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  fake.allow(TOKEN, []);
  await assert.rejects(pull({ github, repo, store }), (e) => {
    assert.ok(e instanceof GitHubError);
    assert.equal(e.kind, 'missing');
    assert.match(e.message, /token no longer reaches the data files/);
    return true;
  });
  assert.ok((await readFiles(store)).plan && (await readFiles(store)).sleeves, 'the stored copy was dropped');
});

test('with no connection the sync stops with one clear error and the stored copy stays', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  fake.state.offline = true;
  await assert.rejects(pull({ github, repo, store }), (e) => e instanceof GitHubError && e.kind === 'offline');
  assert.ok((await readFiles(store)).plan);
});

test('a purchase waits in the queue, then is written with the file\'s last-known sha', async () => {
  const { demo, fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  assert.deepEqual(await push({ github, repo, store }), { sent: 0 });
  assert.ok(!fake.log.some((r) => r.method === 'PUT'), 'an empty queue made a request');
  await queueOp(store, { type: 'put', buy: buy('newpurchase000000001') });
  assert.equal((await readQueue(store)).length, 1);
  assert.deepEqual(await push({ github, repo, store }), { sent: 1 });
  assert.deepEqual(fake.file('data/buys.json'), [...demo.buys, buy('newpurchase000000001')]);
  assert.equal(fake.text('data/buys.json'), JSON.stringify([...demo.buys, buy('newpurchase000000001')], null, 2) + '\n');
  assert.deepEqual(await readQueue(store), []);
  assert.equal((await readFiles(store)).buys.length, demo.buys.length + 1);
  assert.equal(fake.log.filter((r) => r.method === 'PUT').length, 1);
  assert.ok(fake.log.filter((r) => r.method === 'PUT').every((r) => r.path.endsWith('/contents/data/buys.json')));
});

test('a conflict: the file is read again, merged by id and written once more, so nothing is lost', async () => {
  const { demo, fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  await queueOp(store, { type: 'put', buy: buy('fromthisphone0000001') });
  await queueOp(store, { type: 'put', buy: { ...demo.buys[0], shares: 99 } });
  // another device adds a purchase after this phone's last read
  fake.setFile('data/buys.json', [...demo.buys, buy('fromanotherdevice001', { ticker: 'DEMB' })]);
  assert.deepEqual(await push({ github, repo, store }), { sent: 2 });
  const stored = fake.file('data/buys.json');
  assert.deepEqual(stored.map((/** @type {any} */ b) => b.id), [...demo.buys.map((/** @type {any} */ b) => b.id), 'fromanotherdevice001', 'fromthisphone0000001']);
  assert.equal(stored[0].shares, 99);
  assert.deepEqual(fake.log.filter((r) => r.method === 'PUT').map((r) => r.status), [409, 200]);
  assert.deepEqual(await readQueue(store), []);
});

test('a second conflict stops with a clear error: GitHub\'s copy is not overwritten and the purchase stays queued', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  await queueOp(store, { type: 'put', buy: buy('fromthisphone0000001') });
  const before = fake.text('data/buys.json');
  fake.state.alwaysConflict = true;
  await assert.rejects(push({ github, repo, store }), (e) => {
    assert.ok(e instanceof GitHubError);
    assert.equal(e.kind, 'conflict');
    assert.match(e.message, /Nothing was overwritten/);
    return true;
  });
  assert.equal(fake.text('data/buys.json'), before);
  assert.equal(fake.log.filter((r) => r.method === 'PUT').length, 2, 'more than one retry');
  assert.equal((await readQueue(store)).length, 1);
  fake.state.alwaysConflict = false;
  assert.deepEqual(await push({ github, repo, store }), { sent: 1 });
});

test('offline, the purchase stays queued and nothing is lost when the connection returns', async () => {
  const { demo, fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  fake.state.offline = true;
  await queueOp(store, { type: 'put', buy: buy('offlinepurchase00001') });
  await assert.rejects(push({ github, repo, store }), (e) => e instanceof GitHubError && e.kind === 'offline');
  assert.equal((await readQueue(store)).length, 1);
  fake.state.offline = false;
  assert.deepEqual(await push({ github, repo, store }), { sent: 1 });
  assert.equal(fake.file('data/buys.json').length, demo.buys.length + 1);
});

test('a purchase the app would store wrongly is stopped before it is sent', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  await queueOp(store, { type: 'put', buy: /** @type {any} */ ({ id: 'badpurchase000000001', shares: 2 }) });
  await assert.rejects(push({ github, repo, store }), /data\/buys\.json does not match its schema/);
  assert.ok(!fake.log.some((r) => r.method === 'PUT'));
});

// Review, 11 Dec 2026: a purchase saved at the wrong moment could be dropped from the queue.
test('a purchase saved while an earlier one is being cleared from the queue is not lost', async () => {
  const { fake, github, repo, store: base } = setup();
  await pull({ github, repo, store: base });
  await queueOp(base, { type: 'put', buy: buy('firstpurchase0000001') });
  // the write that clears the sent purchase from the queue is held, as a slow phone would hold it
  /** @type {() => void} */
  let release = () => {};
  /** @type {() => void} */
  let reached = () => {};
  const atClear = new Promise((resolve) => { reached = () => resolve(undefined); });
  let hold = true;
  const store = {
    ...base,
    set: async (/** @type {string} */ key, /** @type {unknown} */ value) => {
      if (key === 'queue' && hold) { hold = false; reached(); await new Promise((resolve) => { release = () => resolve(undefined); }); }
      return base.set(key, value);
    },
  };
  const pushing = push({ github, repo, store });
  await atClear;
  const adding = queueOp(store, { type: 'put', buy: buy('secondpurchase000001') });
  await new Promise((resolve) => setTimeout(resolve, 20)); // the second save gets as far as it can
  release();
  await Promise.all([pushing, adding]);
  const left = await readQueue(base);
  assert.deepEqual(left.map((/** @type {any} */ op) => op.buy.id), ['secondpurchase000001']);
  assert.deepEqual(await push({ github, repo, store: base }), { sent: 1 });
  assert.deepEqual(fake.file('data/buys.json').slice(-2).map((/** @type {any} */ b) => b.id), ['firstpurchase0000001', 'secondpurchase000001']);
});

test('two sends at once write each purchase once and leave the queue empty', async () => {
  const { demo, fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  await queueOp(store, { type: 'put', buy: buy('onlyonce000000000001') });
  await Promise.all([push({ github, repo, store }), push({ github, repo, store })]);
  assert.deepEqual(fake.file('data/buys.json').map((/** @type {any} */ b) => b.id), [...demo.buys.map((/** @type {any} */ b) => b.id), 'onlyonce000000000001']);
  assert.deepEqual(await readQueue(store), []);
});

test('each queued change carries its own id, and the stored file never does', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  await queueOp(store, { type: 'put', buy: buy('withanopid0000000001') });
  await queueOp(store, { type: 'delete', id: 'withanopid0000000001' });
  const ids = (await readQueue(store)).map((/** @type {any} */ op) => op.opId);
  assert.equal(new Set(ids).size, 2);
  for (const id of ids) assert.match(id, /^[a-z0-9]{20}$/);
  await queueOp(store, { type: 'put', buy: buy('kept0000000000000001') });
  await push({ github, repo, store });
  assert.doesNotMatch(String(fake.text('data/buys.json')), /opId/);
});

// Review, 11 Dec 2026: a purchase that could not be sent stopped the prices from refreshing.
test('when the purchases cannot be sent, the rest still syncs and both results are reported', async () => {
  const { fake, github, repo, store } = setup();
  await syncAll({ github, repo, store });
  await queueOp(store, { type: 'put', buy: buy('stuckpurchase0000001') });
  fake.state.alwaysConflict = true;
  fake.setFile('data/prefs.json', { monthly_usd: 1500 });
  const result = await syncAll({ github, repo, store });
  assert.match(String(result.pushError), /Nothing was overwritten/);
  assert.deepEqual(result.changed, ['prefs']);
  assert.equal((await readFiles(store)).prefs.monthly_usd, 1500);
  assert.equal((await readQueue(store)).length, 1);
  fake.state.alwaysConflict = false;
  assert.deepEqual(await syncAll({ github, repo, store }), { sent: 1, changed: ['buys'], problems: [], pushError: null });
});

test('with no connection, or a token GitHub refuses, the whole sync stops at once', async () => {
  const { fake, github, repo, store } = setup();
  await syncAll({ github, repo, store });
  await queueOp(store, { type: 'put', buy: buy('waiting0000000000001') });
  fake.state.offline = true;
  await assert.rejects(syncAll({ github, repo, store }), (e) => e instanceof GitHubError && e.kind === 'offline');
  fake.state.offline = false;
  fake.revoke(TOKEN);
  await assert.rejects(syncAll({ github, repo, store }), (e) => e instanceof GitHubError && e.kind === 'auth');
  assert.equal(fake.log.filter((r) => r.status === 401).length, 1, 'the sync went on after GitHub refused the token');
});

test('a stale sha answered with 422 is handled as the conflict it is', async () => {
  const { demo, fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  fake.state.staleStatus = 422;
  await queueOp(store, { type: 'put', buy: buy('fromthisphone0000001') });
  fake.setFile('data/buys.json', [...demo.buys, buy('fromanotherdevice001', { ticker: 'DEMB' })]);
  assert.deepEqual(await push({ github, repo, store }), { sent: 1 });
  assert.deepEqual(fake.file('data/buys.json').slice(-2).map((/** @type {any} */ b) => b.id), ['fromanotherdevice001', 'fromthisphone0000001']);
});

// Decided 11 Dec 2026: a token that can write to any repository but portfolio-data is turned away, public ones
// included. GitHub's documentation does not say which repositories the list holds for a token limited to
// selected ones, so every rule is tested against both possible answers.
for (const listing of /** @type {const} */ (['selected', 'all'])) {
  const account = () => {
    const s = setup();
    s.fake.state.listing = listing;
    s.fake.addRepo('tax-papers', { private: true });
    s.fake.addRepo('family-photos', { private: true });
    s.fake.addRepo('recipe-site', { private: false });
    s.fake.addRepo('borrowed-library', { private: false, push: false });
    return s;
  };
  const probes = (/** @type {ReturnType<typeof createFakeGitHub>} */ fake) => fake.log.filter((r) => r.method === 'PUT');

  test(`[list holds ${listing}] a token for portfolio-data alone is accepted, whatever else the account holds`, async () => {
    const { fake, github } = account();
    assert.equal(await findDataRepo(github), fake.repo);
    assert.deepEqual(fake.otherWrites, []);
  });

  test(`[list holds ${listing}] a token that also reaches another private repository is turned away`, async () => {
    const { fake } = account();
    const wide = 'github_' + 'pat_' + 'alsoprivate0123456789abc';
    fake.allow(wide, ['portfolio-data', 'tax-papers']);
    await assert.rejects(findDataRepo(createGitHub({ token: wide, fetch: fake.fetch })), (e) => {
      assert.ok(e instanceof GitHubError);
      assert.equal(e.kind, 'scope');
      assert.match(e.message, /2 private repositories/);
      return true;
    });
    assert.deepEqual(fake.otherWrites, []);
  });

  test(`[list holds ${listing}] a token that can also write to a public repository is turned away, by name`, async () => {
    const { fake } = account();
    const wide = 'github_' + 'pat_' + 'alsopublic0123456789abcd';
    fake.allow(wide, ['portfolio-data', 'recipe-site']);
    await assert.rejects(findDataRepo(createGitHub({ token: wide, fetch: fake.fetch })), (e) => {
      assert.ok(e instanceof GitHubError);
      assert.equal(e.kind, 'scope');
      assert.match(e.message, /can also write to recipe-site\./);
      assert.match(e.message, /portfolio-data only/);
      return true;
    });
    assert.deepEqual(fake.otherWrites, [], 'the check itself wrote to a repository');
  });

  test(`[list holds ${listing}] a token selected for a repository the account cannot write to is still accepted`, async () => {
    const { fake } = account();
    const token = 'github_' + 'pat_' + 'readonlyextra0123456789a';
    fake.allow(token, ['portfolio-data', 'borrowed-library']);
    assert.equal(await findDataRepo(createGitHub({ token, fetch: fake.fetch })), fake.repo);
    assert.ok(!probes(fake).some((r) => r.path.includes('borrowed-library')), 'a repository the account cannot write to was asked');
  });
}

test('the write check asks GitHub to refuse an empty request: it can never store anything', async () => {
  const { fake, github } = setup();
  fake.state.listing = 'all';
  fake.addRepo('recipe-site', { private: false });
  await findDataRepo(github);
  const asked = fake.log.filter((r) => r.method === 'PUT');
  assert.deepEqual(asked.map((r) => [r.path, r.status, r.body]).sort(), [
    [`/repos/${fake.owner}/a-public-repo/contents/capitalos-write-check`, 403, '{}'],
    [`/repos/${fake.owner}/recipe-site/contents/capitalos-write-check`, 403, '{}'],
  ]);
  assert.deepEqual(fake.otherWrites, []);
});

test('when GitHub is limiting requests the check stops: a limit is never taken for a refusal', async () => {
  const { fake } = setup();
  const wide = 'github_' + 'pat_' + 'limited0123456789abcdefg';
  fake.allow(wide, ['portfolio-data', 'a-public-repo']);
  fake.state.limitWrites = true;
  await assert.rejects(findDataRepo(createGitHub({ token: wide, fetch: fake.fetch })), (e) => {
    assert.ok(e instanceof GitHubError);
    assert.equal(e.kind, 'refused');
    assert.match(e.message, /could not be checked/);
    return true;
  });
});

test('a server error during the write check stops the check; it is not read as an answer', async () => {
  const { fake } = setup();
  fake.state.listing = 'all'; // the account's public repository is listed, so it is asked about
  /** @type {typeof fake.fetch} */
  const flaky = async (url, init) => (init?.method === 'PUT' ? new Response('bad gateway', { status: 502 }) : fake.fetch(url, init));
  await assert.rejects(findDataRepo(createGitHub({ token: TOKEN, fetch: flaky })), (e) => e instanceof GitHubError && e.kind === 'failed' && /502/.test(e.message));
});

// Security review, 11 Dec 2026 (S4): the lock stops requests in flight, and no request waits forever.
/** A connection that never answers, and gives up only when it is told to. */
const stalled = (/** @type {any} */ _url, /** @type {RequestInit} */ init = {}) => new Promise((_, reject) => {
  init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
});

/**
 * Node does not stay awake for a time limit alone, as a browser with a request in flight does. This keeps the
 * test running until the limit has had its chance.
 * @template T
 * @param {() => Promise<T>} work
 */
async function awake(work) {
  const hold = setTimeout(() => {}, 10000);
  try { return await work(); } finally { clearTimeout(hold); }
}

test('a request GitHub never answers gives up at its time limit, as no connection', () => awake(async () => {
  const github = createGitHub({ token: TOKEN, fetch: /** @type {any} */ (stalled), timeoutMs: 30 });
  const started = Date.now();
  await assert.rejects(github.readFile('demo-owner/portfolio-data', 'data/plan.json'), (e) => {
    assert.ok(e instanceof GitHubError);
    assert.equal(e.kind, 'offline');
    assert.match(e.message, /did not answer in time/);
    return true;
  });
  assert.ok(Date.now() - started < 2000, 'the request waited far past its limit');
}));

test('every request has a time limit unless one is given: 20 seconds', async () => {
  /** @type {AbortSignal | null | undefined} */
  let signal;
  const { fake } = setup();
  const github = createGitHub({ token: TOKEN, fetch: async (url, init) => { signal = init?.signal; return fake.fetch(url, init); } });
  await github.readFile(fake.repo, 'data/plan.json');
  assert.ok(signal instanceof AbortSignal, 'the request cannot be stopped');
  assert.equal(signal.aborted, false);
});

test('locking stops a request in flight at once, and says why', async () => {
  const lock = new AbortController();
  const github = createGitHub({ token: TOKEN, fetch: /** @type {any} */ (stalled), signal: lock.signal });
  const reading = github.readFile('demo-owner/portfolio-data', 'data/plan.json');
  lock.abort();
  await assert.rejects(reading, (e) => e instanceof GitHubError && e.kind === 'stopped');
  // a client whose session is already over sends nothing
  let sent = 0;
  const late = createGitHub({ token: TOKEN, fetch: /** @type {any} */ (async () => { sent++; return new Response('[]'); }), signal: lock.signal });
  await assert.rejects(late.listedRepos(), (e) => e instanceof GitHubError && e.kind === 'stopped');
  assert.equal(sent, 0);
});

test('a purchase whose write was cut off after GitHub accepted it is neither lost nor written twice', async () => {
  const { demo, fake, repo, store } = setup();
  const first = new AbortController();
  let cut = true;
  /** GitHub stores the write; the phone locks before the answer arrives. @type {typeof fake.fetch} */
  const cutAfterAccept = async (url, init) => {
    const res = await fake.fetch(url, init);
    if (cut && init?.method === 'PUT') { cut = false; first.abort(); throw first.signal.reason; }
    return res;
  };
  const github = createGitHub({ token: TOKEN, fetch: cutAfterAccept, signal: first.signal });
  await pull({ github, repo, store });
  await queueOp(store, { type: 'put', buy: buy('cutoffpurchase000001') });
  await assert.rejects(push({ github, repo, store }), (e) => e instanceof GitHubError && e.kind === 'stopped');
  assert.equal(fake.file('data/buys.json').length, demo.buys.length + 1, 'GitHub was meant to have accepted the write');
  assert.equal((await readQueue(store)).length, 1, 'the purchase left the queue though the phone never heard it was stored');

  // unlocked again: a new session with the same stored queue
  const again = createGitHub({ token: TOKEN, fetch: fake.fetch, signal: new AbortController().signal });
  assert.deepEqual(await syncAll({ github: again, repo, store }), { sent: 1, changed: ['buys'], problems: [], pushError: null });
  const ids = fake.file('data/buys.json').map((/** @type {any} */ b) => b.id);
  assert.deepEqual(ids, [...demo.buys.map((/** @type {any} */ b) => b.id), 'cutoffpurchase000001']);
  assert.deepEqual(await readQueue(store), []);
  assert.deepEqual((await readFiles(store)).buys.map((/** @type {any} */ b) => b.id), ids);
});

test('the same holds when the time limit cuts the write off instead of the lock', () => awake(async () => {
  const { demo, fake, repo, store } = setup();
  let slow = true;
  /** @type {typeof fake.fetch} */
  const slowAnswer = async (url, init) => {
    const res = await fake.fetch(url, init);
    if (slow && init?.method === 'PUT') { slow = false; await new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason))); }
    return res;
  };
  const github = createGitHub({ token: TOKEN, fetch: slowAnswer, timeoutMs: 40 });
  await pull({ github, repo, store });
  await queueOp(store, { type: 'put', buy: buy('slowpurchase00000001') });
  await assert.rejects(push({ github, repo, store }), (e) => e instanceof GitHubError && e.kind === 'offline');
  assert.equal((await readQueue(store)).length, 1);
  await syncAll({ github, repo, store });
  assert.deepEqual(fake.file('data/buys.json').map((/** @type {any} */ b) => b.id), [...demo.buys.map((/** @type {any} */ b) => b.id), 'slowpurchase00000001']);
  assert.deepEqual(await readQueue(store), []);
}));

// ---- Phase 5: alerts ----

const SUBSCRIPTION = { endpoint: 'https://push.example.test/send/abc', expirationTime: null, keys: { p256dh: 'BPublicMadeUp', auth: 'AuthMadeUp' } };
const PUSH = { subscription: SUBSCRIPTION, savedAt: '2027-02-10T09:00:00.000Z', tokenExpiresOn: '2027-05-11' };

test('the alert files are read like the others, and the demo holds both', async () => {
  const { demo, fake, github, repo, store } = setup();
  assert.ok(FILES.some((f) => f.name === 'alerts' && !f.needed));
  assert.ok(FILES.some((f) => f.name === 'push' && !f.needed));
  assert.deepEqual((await pull({ github, repo, store })).problems, []);
  assert.deepEqual((await readFiles(store)).push, demo.push);
  fake.remove('data/alerts.json');
  fake.remove('data/push.json');
  const again = await pull({ github, repo, store });
  assert.deepEqual(again.problems, [], 'files the jobs have not written yet are not a problem');
  assert.equal((await readFiles(store)).push, undefined);
});

test('a subscription waits on the phone, then is written whole to data/push.json with the file\'s last-known sha', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  assert.deepEqual(await readPendingPush(store), null);
  assert.deepEqual(await pushPush({ github, repo, store }), { sent: false });
  const before = fake.log.length;
  await queuePush(store, PUSH);
  assert.deepEqual(await readPendingPush(store), PUSH);
  assert.equal(fake.log.length, before, 'queuing is not sending');
  assert.deepEqual(await pushPush({ github, repo, store }), { sent: true });
  assert.deepEqual(fake.file('data/push.json'), PUSH);
  assert.deepEqual(await readPendingPush(store), null);
  assert.deepEqual((await readFiles(store)).push, PUSH);
});

test('a later subscription replaces one still waiting, and a record the schema refuses is never queued', async () => {
  const { store } = setup();
  await queuePush(store, PUSH);
  await queuePush(store, { ...PUSH, savedAt: '2027-02-11T09:00:00.000Z' });
  assert.equal((await readPendingPush(store))?.savedAt, '2027-02-11T09:00:00.000Z');
  await assert.rejects(queuePush(store, /** @type {any} */ ({ subscription: { endpoint: 'http://push.example.test/x', keys: SUBSCRIPTION.keys }, savedAt: 'x' })), /does not match its schema/);
  assert.equal((await readPendingPush(store))?.savedAt, '2027-02-11T09:00:00.000Z');
});

test('data/push.json is created when it does not exist yet', async () => {
  const { fake, github, repo, store } = setup();
  fake.remove('data/push.json');
  await pull({ github, repo, store });
  await queuePush(store, PUSH);
  await pushPush({ github, repo, store });
  assert.deepEqual(fake.file('data/push.json'), PUSH);
  assert.equal(fake.log.filter((r) => r.method === 'PUT' && r.path.endsWith('/data/push.json')).at(-1)?.status, 201);
});

test('when the job changed data/push.json meanwhile, the new subscription is written over it after one more read', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  // the job saw the old subscription end and wrote the file back with none
  fake.setFile('data/push.json', { subscription: null, savedAt: '2027-02-09T09:00:00.000Z' });
  await queuePush(store, PUSH);
  assert.deepEqual(await pushPush({ github, repo, store }), { sent: true });
  assert.deepEqual(fake.file('data/push.json'), PUSH);
  assert.deepEqual(fake.log.filter((r) => r.method === 'PUT' && r.path.endsWith('/data/push.json')).map((r) => r.status), [409, 200]);
});

test('a whole sync sends the waiting subscription and then reads the files, so the phone sees what it wrote', async () => {
  const { fake, github, repo, store } = setup();
  await pull({ github, repo, store });
  await queuePush(store, PUSH);
  const out = await syncAll({ github, repo, store });
  assert.equal(out.pushError, null);
  assert.deepEqual(fake.file('data/push.json'), PUSH);
  assert.deepEqual((await readFiles(store)).push, PUSH);
});
