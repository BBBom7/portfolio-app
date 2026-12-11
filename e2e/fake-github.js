// A stand-in for the GitHub API, for tests. It answers the few requests the app makes the way GitHub does:
// repository lists, file reads with ETags, and file writes that need the file's current sha. It holds made-up
// data only and runs inside the test process; nothing here is published.
import { createHash } from 'node:crypto';

export const API = 'https://api.github.com';

/** @param {string} text */
const blobSha = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex');
/** GitHub sends file content as base64 broken into 60-character lines. @param {string} text */
const wrapped = (text) => (Buffer.from(text, 'utf8').toString('base64').match(/.{1,60}/g) ?? []).join('\n') + '\n';

/**
 * @typedef {object} FakeRequest
 * @property {string} method
 * @property {string} url
 * @property {Record<string, string>} headers  lower-case names
 * @property {string | null} [body]
 */

/**
 * @typedef {object} FakeResponse
 * @property {number} status
 * @property {Record<string, string>} headers
 * @property {string} body
 */

/**
 * GitHub's documentation does not say which repositories `GET /user/repos` lists for a fine-grained token that
 * was limited to selected repositories (read 11 Dec 2026). So the stand-in can answer both ways (`state.listing`):
 *   'selected'  only the repositories selected for the token;
 *   'all'       every repository of the account, whatever the token was limited to.
 * Either way a token reads a private repository, and writes any repository, only when it was selected for it.
 *
 * @param {object} [options]
 * @param {string} [options.owner]
 * @param {Record<string, unknown>} [options.files]  path to parsed content, for the data repository
 */
export function createFakeGitHub({ owner = 'demo-owner', files = {} } = {}) {
  const repo = `${owner}/portfolio-data`;
  /** @type {Map<string, string>} path -> text */
  const store = new Map(Object.entries(files).map(([path, value]) => [path, JSON.stringify(value, null, 2) + '\n']));
  /** @type {Map<string, { private: boolean, push: boolean }>} the account's repositories; `push`: the account may write */
  const repos = new Map([['portfolio-data', { private: true, push: true }], ['a-public-repo', { private: false, push: true }]]);
  /** @type {Map<string, string[]>} token -> names of the repositories selected for it */
  const tokens = new Map();
  /** @type {Array<{ method: string, path: string, status: number, conditional: boolean, sentBody: boolean, body: string | null }>} */
  const log = [];
  /** @type {string[]} writes that went through to a repository other than the data repository: there must never be one */
  const otherWrites = [];
  const state = { offline: false, stall: false, alwaysConflict: false, failWith: 0, staleStatus: 409, listing: /** @type {'selected' | 'all'} */ ('selected'), limitWrites: false };

  /** @param {number} status @param {unknown} body @param {Record<string, string>} [headers] @returns {FakeResponse} */
  const json = (status, body, headers = {}) => ({ status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers }, body: body == null ? '' : JSON.stringify(body) });

  /**
   * @param {FakeRequest} req
   * @returns {FakeResponse}
   */
  function answer(req) {
    const url = new URL(req.url);
    const auth = req.headers.authorization ?? '';
    const reach = tokens.get(auth.replace(/^Bearer /, ''));
    if (!reach) return json(401, { message: 'Bad credentials' });
    if (state.failWith) return json(state.failWith, { message: 'Server error' });

    if (req.method === 'GET' && url.pathname === '/user/repos') {
      const page = Number(url.searchParams.get('page') ?? 1), per = Number(url.searchParams.get('per_page') ?? 30);
      const only = url.searchParams.get('visibility');
      const all = [...repos].filter(([name, r]) => (state.listing === 'all' || reach.includes(name)) && (only !== 'private' || r.private))
        .map(([name, r]) => ({ name, full_name: `${owner}/${name}`, private: r.private, permissions: { admin: r.push, push: r.push, pull: true } }));
      return json(200, all.slice((page - 1) * per, page * per));
    }

    // One repository: a public one answers anyone, a private one only a token selected for it.
    const one = /^\/repos\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    if (one && req.method === 'GET') {
      const found = one[1] === owner ? repos.get(one[2]) : undefined;
      if (!found || (found.private && !reach.includes(one[2]))) return json(404, { message: 'Not Found' });
      return json(200, { name: one[2], full_name: `${owner}/${one[2]}`, private: found.private });
    }

    const m = /^\/repos\/([^/]+\/[^/]+)\/contents\/(.+)$/.exec(url.pathname);
    // A write to any other repository: refused unless the token was selected for it and the account may write.
    if (m && m[1] !== repo && req.method === 'PUT') {
      const name = m[1].startsWith(`${owner}/`) ? m[1].slice(owner.length + 1) : '';
      const found = repos.get(name);
      if (!found) return json(404, { message: 'Not Found' });
      if (state.limitWrites) return json(403, { message: 'You have exceeded a secondary rate limit. Please wait a few minutes before you try again.' });
      if (!reach.includes(name) || !found.push) return json(403, { message: 'Resource not accessible by personal access token' });
      const body = JSON.parse(req.body || '{}');
      if (typeof body.message !== 'string' || typeof body.content !== 'string') return json(422, { message: 'Invalid request.\n\n"content" wasn\'t supplied. "message" wasn\'t supplied.' });
      otherWrites.push(`${m[1]}/${decodeURIComponent(m[2])}`);
      return json(201, { content: { path: decodeURIComponent(m[2]), sha: blobSha(Buffer.from(body.content, 'base64').toString('utf8')) } });
    }
    if (!m || m[1] !== repo || !reach.includes('portfolio-data')) return json(404, { message: 'Not Found' });
    const path = decodeURIComponent(m[2]);
    const text = store.get(path);

    if (req.method === 'GET') {
      if (text == null) return json(404, { message: 'Not Found' });
      const sha = blobSha(text), etag = `W/"${sha}"`;
      if (req.headers['if-none-match'] === etag) return { status: 304, headers: { etag }, body: '' };
      return json(200, { name: path.split('/').pop(), path, sha, size: Buffer.byteLength(text), encoding: 'base64', content: wrapped(text) }, { etag });
    }

    if (req.method === 'PUT') {
      const body = JSON.parse(req.body ?? '{}');
      if (state.alwaysConflict) return json(409, { message: `${path} does not match ${body.sha}` });
      if (text != null && !body.sha) return json(422, { message: 'Invalid request. "sha" wasn\'t supplied.' });
      if (text != null && body.sha !== blobSha(text)) return json(state.staleStatus, { message: `${path} does not match ${body.sha}` });
      const next = Buffer.from(String(body.content), 'base64').toString('utf8');
      store.set(path, next);
      return json(text == null ? 201 : 200, { content: { path, sha: blobSha(next) }, commit: { message: body.message } });
    }
    return json(405, { message: 'Method not allowed' });
  }

  return {
    repo, owner, state, log, otherWrites,
    /** Adds a repository to the account. @param {string} name @param {{ private?: boolean, push?: boolean }} [o] */
    addRepo(name, { private: isPrivate = true, push = true } = {}) { repos.set(name, { private: isPrivate, push }); },
    /** Selects repositories for a token; a name the account does not hold yet becomes a private repository. @param {string} token @param {string[]} [names] */
    allow(token, names = ['portfolio-data']) {
      for (const name of names) if (!repos.has(name)) repos.set(name, { private: true, push: true });
      tokens.set(token, names);
    },
    /** Forgets a token, as GitHub does when one is revoked or runs out. @param {string} token */
    revoke(token) { tokens.delete(token); },
    /** @param {string} path @returns {any} */
    file: (path) => (store.has(path) ? JSON.parse(/** @type {string} */ (store.get(path))) : undefined),
    /** @param {string} path */
    text: (path) => store.get(path),
    /** Stores a file, as another device or a job would. @param {string} path @param {unknown} value */
    setFile(path, value) { store.set(path, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n'); },
    /** @param {string} path */
    remove(path) { store.delete(path); },
    /**
     * @param {FakeRequest} req
     * @returns {FakeResponse | null | 'stall'} null when the phone is offline; 'stall' when the connection hangs
     *   and no answer ever comes (`state.stall`)
     */
    handle(req) {
      const path = new URL(req.url).pathname;
      if (state.offline || state.stall) {
        log.push({ method: req.method, path, status: 0, conditional: false, sentBody: false, body: null });
        return state.offline ? null : 'stall';
      }
      const res = answer(req);
      log.push({ method: req.method, path, status: res.status, conditional: 'if-none-match' in req.headers, sentBody: res.body.length > 0, body: req.method === 'GET' ? null : req.body ?? null });
      return res;
    },
    /** The fake as a `fetch` function, for tests that run outside a browser. */
    get fetch() {
      const self = this;
      /** @param {string | URL} url @param {RequestInit} [init] */
      return async (url, init = {}) => {
        /** @type {Record<string, string>} */
        const headers = {};
        new Headers(init.headers).forEach((v, k) => { headers[k] = v; });
        const res = self.handle({ method: init.method ?? 'GET', url: String(url), headers, body: typeof init.body === 'string' ? init.body : null });
        if (!res) throw new TypeError('Failed to fetch');
        if (res === 'stall') return new Promise((_, reject) => { init.signal?.addEventListener('abort', () => reject(init.signal?.reason)); });
        return new Response(res.status === 304 || res.status === 204 ? null : res.body, { status: res.status, headers: res.headers });
      };
    },
  };
}
