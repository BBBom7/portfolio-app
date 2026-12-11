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
 * offline: no answer; auth: token not accepted; refused: no permission or too many requests; missing: no such
 * file; conflict: the file changed since it was read; scope: the token reaches the wrong repositories;
 * failed: anything else.
 * @typedef {'offline' | 'auth' | 'refused' | 'missing' | 'conflict' | 'scope' | 'failed'} ErrorKind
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

/**
 * @param {object} o
 * @param {string} o.token
 * @param {(url: string, init?: RequestInit) => Promise<Response>} [o.fetch]
 */
export function createGitHub({ token, fetch: send = (url, init) => fetch(url, init) }) {
  /**
   * @param {string} path
   * @param {{ method?: string, headers?: Record<string, string>, body?: string, what?: string }} [o]
   */
  async function call(path, { method = 'GET', headers = {}, body, what = 'The request' } = {}) {
    /** @type {Response} */
    let res;
    try {
      res = await send(API + path, { method, body, cache: 'no-store', headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, ...headers } });
    } catch {
      throw new GitHubError('offline', 'No connection to GitHub.');
    }
    if (res.ok || res.status === 304) return res;
    if (res.status === 401) throw new GitHubError('auth', 'GitHub did not accept the token. It may have expired or been revoked.');
    if (res.status === 403 || res.status === 429) throw new GitHubError('refused', 'GitHub refused the request. The token may lack permission, or too many requests were made.');
    if (res.status === 404) throw new GitHubError('missing', `${what} was not found on GitHub.`);
    // GitHub answers a write whose sha is out of date with 409; 422 is treated the same, so a stale write is always merged, never forced.
    if (res.status === 409 || (res.status === 422 && method === 'PUT')) throw new GitHubError('conflict', `${what} changed on GitHub since it was last read.`);
    throw new GitHubError('failed', `GitHub answered with an error (${res.status}).`);
  }

  return {
    /**
     * Every private repository the token reaches.
     * @returns {Promise<Array<{ name: string, full_name: string }>>}
     */
    async privateRepos() {
      /** @type {Array<{ name: string, full_name: string }>} */
      const out = [];
      for (let page = 1; page <= 50; page++) {
        const list = await (await call(`/user/repos?visibility=private&per_page=100&page=${page}`)).json();
        if (!Array.isArray(list)) throw new GitHubError('failed', 'GitHub sent a repository list the app cannot read.');
        for (const r of list) if (r && r.private === true) out.push({ name: String(r.name), full_name: String(r.full_name) });
        if (list.length < 100) break;
      }
      return out;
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
 * The data repository a token reaches, by its full name. The token must reach that private repository and no
 * other, so a token made too wide is turned away at setup.
 * @param {GitHub} github
 * @returns {Promise<string>} owner/portfolio-data
 */
export async function findDataRepo(github) {
  const repos = await github.privateRepos();
  if (repos.length > 1) {
    throw new GitHubError('scope', `This token reaches ${repos.length} private repositories. It must reach ${DATA_REPO} only. Create a new token with only that repository selected.`);
  }
  if (repos.length !== 1 || repos[0].name !== DATA_REPO) {
    throw new GitHubError('scope', `This token cannot reach ${DATA_REPO}. Create it with only that repository selected, and Contents set to read and write.`);
  }
  return repos[0].full_name;
}
