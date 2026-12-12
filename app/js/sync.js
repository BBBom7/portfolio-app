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
];

const BUYS = 'data/buys.json';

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
 * One whole sync: send the waiting purchases, then fetch what changed. Purchases that cannot be sent do not
 * stop the rest: the prices and the status are still fetched, and the reason is returned. No connection, or a
 * token GitHub does not accept, stops everything at once.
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
  return { sent, ...await pull(o), pushError };
}
