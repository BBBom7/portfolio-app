/**
 * Sync with the data repository. Reading: each file is fetched only when it changed, checked against its
 * schema, and stored. Writing: the phone's purchase changes wait in a queue and are written with the file's
 * last-known sha; on a conflict the file is read again, merged by id and written once more.
 *
 * @module app/sync
 */
import { GitHubError } from './github.js';
import { applyOps, formatFile, newId } from './merge.js';
import { checkFile } from './schemas.js';

/** @import { GitHub } from './github.js' */
/** @import { Store } from './store.js' */
/** @import { Op, StoredBuy } from './merge.js' */
/** @import { StoredPush } from './push.js' */

/** The files the app reads. `name` is also the schema's name. */
export const FILES = [
  { name: 'plan', path: 'data/plan.json', needed: true },
  { name: 'settings', path: 'data/settings.json', needed: true },
  { name: 'holdings', path: 'data/holdings.json', needed: true },
  { name: 'buys', path: 'data/buys.json', needed: true },
  { name: 'prefs', path: 'data/prefs.json', needed: false },
  { name: 'sleeves', path: 'data/sleeves.json', needed: false },
  { name: 'prices', path: 'data/prices.json', needed: true },
  { name: 'status', path: 'data/status.json', needed: false },
  { name: 'badges', path: 'data/badges.json', needed: false },
  { name: 'alerts', path: 'data/alerts.json', needed: false },
  { name: 'push', path: 'data/push.json', needed: false },
];

const BUYS = 'data/buys.json';
const PREFS = 'data/prefs.json';
const PENDING_PREFS = 'prefs-pending';
const PUSH = 'data/push.json';
const PENDING_PUSH = 'push-pending';

/**
 * A stored file: its content with what is needed to ask for it again and to write it.
 * @typedef {{ etag: string | null, sha: string, value: any }} StoredFile
 */

/**
 * @param {Store} store
 * @returns {Promise<Record<string, any>>} the stored files by name; a file never fetched is absent
 */
export async function readFiles(store) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const { name } of FILES) {
    const file = /** @type {StoredFile | undefined} */ (await store.get(`file:${name}`));
    if (file) out[name] = file.value;
  }
  return out;
}

/**
 * A change waiting in the queue, with an id of its own so that exactly the changes that were sent are removed.
 * @typedef {Op & { opId: string }} QueuedOp
 */

/**
 * @param {Store} store
 * @returns {Promise<QueuedOp[]>} the purchase changes not yet stored on GitHub
 */
export const readQueue = async (store) => (await store.get('queue')) ?? [];

/** Queue changes run one after another, so two of them can never read the same list and lose each other's work. */
let turn = Promise.resolve();

/**
 * @param {Store} store
 * @param {(queue: QueuedOp[]) => QueuedOp[]} change
 * @returns {Promise<void>}
 */
function changeQueue(store, change) {
  const run = turn.then(async () => { await store.set('queue', change(await readQueue(store))); });
  turn = run.catch(() => {});
  return run;
}

/**
 * @param {Store} store
 * @param {Op} op
 */
export function queueOp(store, op) {
  const queued = { ...op, opId: newId() };
  return changeQueue(store, (queue) => [...queue, queued]);
}

/**
 * Fetches what changed. A file that is not valid JSON or fails its schema is reported and the stored copy is
 * kept. No connection, or a token GitHub does not accept, stops the whole sync with that error.
 * @param {{ github: GitHub, repo: string, store: Store }} o
 * @returns {Promise<{ changed: string[], problems: string[] }>}
 */
export async function pull({ github, repo, store }) {
  /** @type {string[]} */
  const changed = [];
  /** @type {string[]} */
  const problems = [];
  const reads = await Promise.all(FILES.map(async (file) => {
    const stored = /** @type {StoredFile | undefined} */ (await store.get(`file:${file.name}`));
    try {
      return { file, stored, read: await github.readFile(repo, file.path, stored?.etag) };
    } catch (e) {
      if (!(e instanceof GitHubError) || e.kind !== 'missing') throw e;
      return { file, stored, read: null };
    }
  }));
  // GitHub answers "not found" for every file when the token lost its access to the repository.
  if (reads.every((r) => r.read === null)) {
    throw new GitHubError('missing', 'The token no longer reaches the data files. Create a new token and enter it under Status.');
  }
  for (const { file: { name, path, needed }, stored, read } of reads) {
    const key = `file:${name}`;
    if (read === null) {
      if (needed) problems.push(`${path} is missing from the data repository.`);
      else if (stored) { await store.delete(key); changed.push(name); }
      continue;
    }
    if (read.unchanged) continue;
    let value;
    try { value = JSON.parse(read.text); } catch { problems.push(`${path} is not valid JSON.`); continue; }
    try { checkFile(name, value, path); } catch (e) { problems.push(e instanceof Error ? e.message : String(e)); continue; }
    await store.set(key, { etag: read.etag, sha: read.sha, value });
    changed.push(name);
  }
  return { changed, problems };
}

/**
 * Sends the queued purchase changes in one write.
 * @param {{ github: GitHub, repo: string, store: Store }} o
 * @returns {Promise<{ sent: number }>}
 */
export async function push({ github, repo, store }) {
  const queue = await readQueue(store);
  if (!queue.length) return { sent: 0 };

  const fresh = async () => {
    const read = await github.readFile(repo, BUYS);
    if (read.unchanged) throw new GitHubError('failed', `GitHub did not send ${BUYS}.`);
    /** @type {StoredFile} */
    const file = { etag: read.etag, sha: read.sha, value: checkFile('buys', JSON.parse(read.text), BUYS) };
    await store.set('file:buys', file);
    return file;
  };

  const sent = new Set(queue.map((op) => op.opId));
  let base = /** @type {StoredFile | undefined} */ (await store.get('file:buys')) ?? await fresh();
  for (let attempt = 0; ; attempt++) {
    const merged = checkFile('buys', applyOps(/** @type {StoredBuy[]} */ (base.value), queue), BUYS);
    try {
      const { sha } = await github.writeFile(repo, BUYS, formatFile(merged), base.sha, `app: ${queue.length} purchase change${queue.length === 1 ? '' : 's'}`);
      await store.set('file:buys', { etag: null, sha, value: merged });
      // exactly the changes that were sent leave the queue; one made meanwhile stays
      await changeQueue(store, (now) => now.filter((op) => !sent.has(op.opId)));
      return { sent: queue.length };
    } catch (e) {
      if (!(e instanceof GitHubError) || e.kind !== 'conflict') throw e;
      if (attempt >= 1) {
        throw new GitHubError('conflict', 'The purchases changed on GitHub twice while this phone was sending its own. Nothing was overwritten. The purchases entered here are kept and go out with the next sync.');
      }
      base = await fresh();
    }
  }
}

/**
 * The settings the phone itself sets: the appearance, and each fund's details (the mark its tile wears and its
 * yearly cost; B, 18 Dec 2026).
 * @typedef {{ appearance?: 'dark' | 'light' | 'auto', fundDetails?: Record<string, { mark?: string, cost?: number }> }} PhonePrefs
 */

/**
 * @param {Store} store
 * @returns {Promise<PhonePrefs | null>} the settings chosen on this phone and not yet stored on GitHub
 */
export const readPendingPrefs = async (store) => (await store.get(PENDING_PREFS)) ?? null;

/**
 * Settings with a change laid over them. The appearance is replaced. Fund details are merged fund by fund: a fund
 * the change names takes the change's details whole, and every other fund keeps its own.
 * @param {Record<string, any>} base
 * @param {PhonePrefs} change
 * @returns {Record<string, any>}
 */
export function mergePrefs(base, change) {
  const out = { ...base, ...change };
  if (change.fundDetails) out.fundDetails = { ...(base.fundDetails ?? {}), ...change.fundDetails };
  return out;
}

/** Settings changes run one after another, so two of them can never read the same waiting settings and lose one. */
let prefsTurn = Promise.resolve();

/**
 * A setting chosen on the phone. It waits here until it is written; a later choice replaces an earlier one, and a
 * fund's details replace that fund's earlier ones. Only the appearance and the fund details are set this way.
 * @param {Store} store
 * @param {PhonePrefs} change
 * @returns {Promise<void>}
 */
export function queuePrefs(store, change) {
  const keys = Object.keys(change);
  if (keys.length === 0 || keys.some((k) => k !== 'appearance' && k !== 'fundDetails')) return Promise.reject(new Error('prefs: only the appearance and the fund details are set from the phone'));
  try { checkFile('prefs', change, 'prefs'); } catch (e) { return Promise.reject(e); }
  const run = prefsTurn.then(async () => { await store.set(PENDING_PREFS, mergePrefs((await readPendingPrefs(store)) ?? {}, change)); });
  prefsTurn = run.catch(() => {});
  return run;
}

/**
 * Writes the waiting settings into prefs.json, keeping everything else the file holds. If the file changed on
 * GitHub meanwhile it is read again and written once more. A file that does not exist yet is created.
 * @param {{ github: GitHub, repo: string, store: Store }} o
 * @returns {Promise<{ sent: boolean }>}
 */
export async function pushPrefs({ github, repo, store }) {
  const change = await readPendingPrefs(store);
  if (!change) return { sent: false };

  /** @returns {Promise<StoredFile | null>} the file as GitHub has it now, or null when there is none */
  const fresh = async () => {
    try {
      const read = await github.readFile(repo, PREFS);
      if (read.unchanged) throw new GitHubError('failed', `GitHub did not send ${PREFS}.`);
      return { etag: read.etag, sha: read.sha, value: checkFile('prefs', JSON.parse(read.text), PREFS) };
    } catch (e) {
      if (e instanceof GitHubError && e.kind === 'missing') return null;
      throw e;
    }
  };

  let base = /** @type {StoredFile | null} */ ((await store.get('file:prefs')) ?? await fresh());
  for (let attempt = 0; ; attempt++) {
    const merged = checkFile('prefs', mergePrefs(base?.value ?? {}, change), PREFS);
    try {
      const { sha } = await github.writeFile(repo, PREFS, formatFile(merged), base?.sha ?? null, 'app: settings');
      await store.set('file:prefs', { etag: null, sha, value: merged });
      // a choice made while this one was on its way stays waiting
      const now = await readPendingPrefs(store);
      if (now && JSON.stringify(now) === JSON.stringify(change)) await store.delete(PENDING_PREFS);
      return { sent: true };
    } catch (e) {
      if (!(e instanceof GitHubError) || e.kind !== 'conflict') throw e;
      if (attempt >= 1) throw new GitHubError('conflict', 'The settings changed on GitHub twice while this phone was sending its own. Nothing was overwritten. The choice made here is kept and goes out with the next sync.');
      base = await fresh();
    }
  }
}

/**
 * @param {Store} store
 * @returns {Promise<StoredPush | null>} the alert subscription made on this phone and not yet stored on GitHub
 */
export const readPendingPush = async (store) => (await store.get(PENDING_PUSH)) ?? null;

/**
 * A subscription made on the phone waits here until it is written; a later one replaces an earlier one.
 * @param {Store} store
 * @param {StoredPush} record
 */
export async function queuePush(store, record) {
  await store.set(PENDING_PUSH, checkFile('push', record, PUSH));
}

/**
 * Writes the waiting subscription to data/push.json, over what the file holds: this phone's subscription is the
 * one to keep, and the job's removal of an old one is no reason to keep that one. If the file changed on GitHub
 * meanwhile its sha is read again and the write repeated once. A file that does not exist yet is created.
 * @param {{ github: GitHub, repo: string, store: Store }} o
 * @returns {Promise<{ sent: boolean }>}
 */
export async function pushPush({ github, repo, store }) {
  const record = await readPendingPush(store);
  if (!record) return { sent: false };
  const text = formatFile(record);

  /** @returns {Promise<string | null>} the sha of the file as GitHub has it now, or null when there is none */
  const freshSha = async () => {
    try {
      const read = await github.readFile(repo, PUSH);
      if (read.unchanged) throw new GitHubError('failed', `GitHub did not send ${PUSH}.`);
      return read.sha;
    } catch (e) {
      if (e instanceof GitHubError && e.kind === 'missing') return null;
      throw e;
    }
  };

  let sha = /** @type {StoredFile | undefined} */ ((await store.get('file:push')))?.sha || (await freshSha());
  for (let attempt = 0; ; attempt++) {
    try {
      const written = await github.writeFile(repo, PUSH, text, sha, 'app: alerts');
      await store.set('file:push', { etag: null, sha: written.sha, value: record });
      // a subscription made while this one was on its way stays waiting
      const now = await readPendingPush(store);
      if (now && JSON.stringify(now) === JSON.stringify(record)) await store.delete(PENDING_PUSH);
      return { sent: true };
    } catch (e) {
      if (!(e instanceof GitHubError) || e.kind !== 'conflict') throw e;
      if (attempt >= 1) throw new GitHubError('conflict', 'The alert subscription changed on GitHub twice while this phone was sending its own. Nothing was overwritten. Turn alerts on again from Info.');
      sha = await freshSha();
    }
  }
}

/**
 * One whole sync: send the waiting purchases and settings, then fetch what changed. Purchases that cannot be
 * sent do not stop the rest: the prices and the status are still fetched, and the reason is returned. No
 * connection, or a token GitHub does not accept, stops everything at once.
 * @param {{ github: GitHub, repo: string, store: Store }} o
 * @returns {Promise<{ sent: number, changed: string[], problems: string[], pushError: string | null }>}
 */
export async function syncAll(o) {
  let sent = 0;
  /** @type {string | null} */
  let pushError = null;
  try {
    ({ sent } = await push(o));
  } catch (e) {
    if (e instanceof GitHubError && (e.kind === 'offline' || e.kind === 'auth')) throw e;
    pushError = e instanceof Error ? e.message : String(e);
  }
  try {
    await pushPrefs(o);
  } catch (e) {
    if (e instanceof GitHubError && (e.kind === 'offline' || e.kind === 'auth')) throw e;
    pushError ??= e instanceof Error ? e.message : String(e);
  }
  try {
    await pushPush(o);
  } catch (e) {
    if (e instanceof GitHubError && (e.kind === 'offline' || e.kind === 'auth')) throw e;
    pushError ??= e instanceof Error ? e.message : String(e);
  }
  return { sent, ...await pull(o), pushError };
}
