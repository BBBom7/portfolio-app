/**
 * The few GitHub API calls the app makes: list the repositories a token reaches, read a data file, and write
 * one of the phone's own files. Every failure becomes a `GitHubError` with a plain message.
 *
 * @module app/github
 */

const API = 'https://api.github.com';

/** The repository that holds the data. Its owner is read from the token, never written in this code. */
export const DATA_REPO = 'portfolio-data';

/** The only files the phone writes. Prices, status, bars and alerts belong to the jobs. */
export const PHONE_FILES = ['data/buys.json', 'data/prefs.json', 'data/push.json'];

/**
 * offline: no answer, or none within the time limit; stopped: the app was locked while the request was on its
 * way; auth: token not accepted; refused: no permission or too many requests; missing: no such file; conflict:
 * the file changed since it was read; scope: the token reaches the wrong repositories; failed: anything else.
 * @typedef {'offline' | 'stopped' | 'auth' | 'refused' | 'missing' | 'conflict' | 'scope' | 'failed'} ErrorKind
 */

export class GitHubError extends Error {
  /**
   * @param {ErrorKind} kind
   * @param {string} message
   */
  constructor(kind, message) {
    super(message);
    this.name = 'GitHubError';
    this.kind = kind;
  }
}

/**
 * @param {string} typed
 * @returns {string | null} what is wrong with the text as a token, before GitHub is asked
 */
export function tokenProblem(typed) {
  const token = typed.trim();
  if (!token) return 'Paste the token.';
  if (!token.startsWith('github_pat_')) return 'This is not a fine-grained token. A fine-grained token starts with github_pat_.';
  if (token.length < 30 || !/^[A-Za-z0-9_]+$/.test(token)) return 'The token looks incomplete. Copy it again in full.';
  return null;
}

/** @param {string} text */
function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** @param {string} base64 */
function fromBase64(base64) {
  const binary = atob(base64.replace(/\s/g, ''));
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

/**
 * @typedef {{ unchanged: true } | { unchanged: false, etag: string | null, sha: string, text: string }} FileRead
 */

/**
 * @typedef {ReturnType<typeof createGitHub>} GitHub
 */

/** How long any one request may take. A stalled network (a sign-in page, a weak signal) then reads as no connection. */
export const REQUEST_LIMIT_MS = 20000;

/**
 * @param {object} o
 * @param {string} o.token
 * @param {(url: string, init?: RequestInit) => Promise<Response>} [o.fetch]
 * @param {AbortSignal} [o.signal]    the unlocked session's stop signal: locking stops every request in flight
 * @param {number} [o.timeoutMs]      the time limit of each request
 */
export function createGitHub({ token, fetch: send = (url, init) => fetch(url, init), signal, timeoutMs = REQUEST_LIMIT_MS }) {
  /**
   * Runs one step of a request (sending it, or reading its answer) under the stop signal and the time limit.
   * @template T
   * @param {(signal: AbortSignal) => Promise<T>} step
   * @param {AbortSignal} limit
   * @returns {Promise<T>}
   */
  async function guarded(step, limit) {
    if (signal?.aborted) throw new GitHubError('stopped', 'The app was locked before the request was sent.');
    try {
      return await step(signal ? AbortSignal.any([signal, limit]) : limit);
    } catch (e) {
      if (e instanceof GitHubError) throw e;
      if (signal?.aborted) throw new GitHubError('stopped', 'The app was locked while the request was on its way.');
      if (limit.aborted) throw new GitHubError('offline', 'GitHub did not answer in time.');
      throw new GitHubError('offline', 'No connection to GitHub.');
    }
  }

  /**
   * One request, answered or not: only "no connection", "locked" and "token not accepted" are errors here. The
   * answer's body is read under the same limit, through `json` on what this returns.
   * @param {string} path
   * @param {{ method?: string, headers?: Record<string, string>, body?: string }} [o]
   * @returns {Promise<Response>}
   */
  async function ask(path, { method = 'GET', headers = {}, body } = {}) {
    const limit = AbortSignal.timeout(timeoutMs);
    const res = await guarded((both) => send(API + path, {
      method, body, cache: 'no-store', signal: both,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...headers },
    }), limit);
    if (res.status === 401) throw new GitHubError('auth', 'GitHub did not accept the token. It may have expired or been revoked.');
    const readJson = res.json.bind(res);
    res.json = () => guarded(() => readJson(), limit);
    return res;
  }

  /**
   * A yes-or-no question put to GitHub while the token is checked. "No" is 403 or 404. A 403 or 429 that is
   * GitHub limiting requests is neither yes nor no, so the check stops instead of reading it as a refusal.
   * @param {Response} res
   * @returns {Promise<boolean>} whether GitHub refused
   */
  async function refused(res) {
    if (res.status !== 403 && res.status !== 404 && res.status !== 429) return false;
    const message = res.status === 404 ? '' : String((await res.json().catch(() => null))?.message ?? '');
    if (res.status === 429 || /rate limit/i.test(message) || res.headers.get('retry-after')) {
      throw new GitHubError('refused', 'GitHub is limiting requests just now, so the token could not be checked. Try again in a few minutes.');
    }
    return true;
  }

  /**
   * @param {string} path
   * @param {{ method?: string, headers?: Record<string, string>, body?: string, what?: string }} [o]
   */
  async function call(path, { method = 'GET', headers = {}, body, what = 'The request' } = {}) {
    const res = await ask(path, { method, headers, body });
    if (res.ok || res.status === 304) return res;
    if (res.status === 403 || res.status === 429) throw new GitHubError('refused', 'GitHub refused the request. The token may lack permission, or too many requests were made.');
    if (res.status === 404) throw new GitHubError('missing', `${what} was not found on GitHub.`);
    // GitHub answers a write whose sha is out of date with 409; 422 is treated the same, so a stale write is always merged, never forced.
    if (res.status === 409 || (res.status === 422 && method === 'PUT')) throw new GitHubError('conflict', `${what} changed on GitHub since it was last read.`);
    throw new GitHubError('failed', `GitHub answered with an error (${res.status}).`);
  }

  return {
    /**
     * Every repository GitHub lists for this token, read to the end of the list. GitHub's documentation does not
     * say whether a token limited to selected repositories is shown only those or all of the account's, so the
     * list is taken as "what to ask about", never as proof of what the token can do.
     * @returns {Promise<Array<{ name: string, full_name: string, private: boolean, push: boolean }>>}
     *   `push` is false only when the list itself says the account cannot write there
     */
    async listedRepos() {
      /** @type {Array<{ name: string, full_name: string, private: boolean, push: boolean }>} */
      const out = [];
      for (let page = 1; page <= 50; page++) {
        const list = await (await call(`/user/repos?per_page=100&page=${page}`)).json();
        if (!Array.isArray(list)) throw new GitHubError('failed', 'GitHub sent a repository list the app cannot read.');
        for (const r of list) {
          if (r) out.push({ name: String(r.name), full_name: String(r.full_name), private: r.private === true, push: r.permissions?.push !== false });
        }
        if (list.length < 100) break;
      }
      return out;
    },

    /**
     * @param {string} repo  owner/name of a private repository
     * @returns {Promise<boolean>} whether the token can read it
     */
    async reaches(repo) {
      const res = await ask(`/repos/${repo}`);
      if (res.ok) return true;
      if (await refused(res)) return false;
      throw new GitHubError('failed', `GitHub answered with an error (${res.status}).`);
    },

    /**
     * Whether the token can write to a repository, found out without writing: GitHub is sent a write with nothing
     * in it. A token that may not write there is refused (403 or 404). A token that may is told the request is
     * incomplete (422). Nothing can be stored either way, because the request names no content.
     * Any answer but a refusal counts as "can write", so a doubt turns the token away instead of letting it in.
     * @param {string} repo  owner/name
     * @returns {Promise<boolean>}
     */
    async canWrite(repo) {
      const res = await ask(`/repos/${repo}/contents/capitalos-write-check`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (res.status >= 500) throw new GitHubError('failed', `GitHub answered with an error (${res.status}).`);
      return !await refused(res);
    },

    /**
     * @param {string} repo  owner/name
     * @param {string} path
     * @param {string | null} [etag]  from the last read; an unchanged file then costs no download
     * @returns {Promise<FileRead>}
     */
    async readFile(repo, path, etag) {
      const res = await call(`/repos/${repo}/contents/${path}`, { headers: etag ? { 'If-None-Match': etag } : {}, what: path });
      if (res.status === 304) return { unchanged: true };
      const body = await res.json();
      if (typeof body?.content !== 'string' || body.encoding !== 'base64' || typeof body.sha !== 'string') {
        throw new GitHubError('failed', `GitHub sent ${path} in a form the app cannot read.`);
      }
      return { unchanged: false, etag: res.headers.get('etag'), sha: body.sha, text: fromBase64(body.content) };
    },

    /**
     * @param {string} repo
     * @param {string} path     one of the phone's own files
     * @param {string} text
     * @param {string | null} sha  the file's last-known sha; GitHub refuses the write when it has changed
     * @param {string} message
     * @returns {Promise<{ sha: string }>}
     */
    async writeFile(repo, path, text, sha, message) {
      if (!PHONE_FILES.includes(path)) throw new Error(`the phone never writes ${path}`);
      const res = await call(`/repos/${repo}/contents/${path}`, {
        method: 'PUT', what: path, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, content: toBase64(text), ...(sha ? { sha } : {}) }),
      });
      const body = await res.json();
      if (typeof body?.content?.sha !== 'string') throw new GitHubError('failed', `GitHub did not confirm the write of ${path}.`);
      return { sha: body.content.sha };
    },
  };
}

/**
 * Runs the checks a few at a time.
 * @template T
 * @param {T[]} items
 * @param {(item: T) => Promise<boolean>} test
 * @returns {Promise<T[]>} the items the test said yes to, in their order
 */
async function keep(items, test) {
  /** @type {boolean[]} */
  const yes = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(6, items.length) }, async () => {
    while (next < items.length) { const i = next++; yes[i] = await test(items[i]); }
  }));
  return items.filter((_, i) => yes[i]);
}

/**
 * The data repository a token reaches, by its full name. A token made too wide is turned away at setup:
 *   - it must read portfolio-data and no other private repository;
 *   - it must not be able to write to any other repository, public ones included.
 * The repository list only says which repositories to ask about. What the token can do is asked of each one.
 * @param {GitHub} github
 * @returns {Promise<string>} owner/portfolio-data
 */
export async function findDataRepo(github) {
  const listed = await github.listedRepos();
  const reached = await keep(listed.filter((r) => r.private), (r) => github.reaches(r.full_name));
  if (reached.length > 1) {
    throw new GitHubError('scope', `This token reaches ${reached.length} private repositories. It must reach ${DATA_REPO} only. Create a new token with only that repository selected.`);
  }
  if (reached.length !== 1 || reached[0].name !== DATA_REPO) {
    throw new GitHubError('scope', `This token cannot reach ${DATA_REPO}. Create it with only that repository selected, and Contents set to read and write.`);
  }
  const writable = await keep(listed.filter((r) => !r.private && r.push), (r) => github.canWrite(r.full_name));
  if (writable.length) {
    throw new GitHubError('scope', `This token can also write to ${writable.map((r) => r.name).join(', ')}. It must be able to write to ${DATA_REPO} only. Create a new token with only that repository selected.`);
  }
  return reached[0].full_name;
}
