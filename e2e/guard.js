// The browser tests' guard against reaching the real GitHub. The tests replace api.github.com with a stand-in.
// Naming the host is not enough to tell them apart: both answer at api.github.com. So the rule is on answers:
// every answer a test receives from api.github.com must be one the stand-in gave, with the same method, path
// and status. An answer the stand-in never gave came from somewhere else.
//
// A request that was cut off before any answer (a reload, the lock, the end of the test) is not counted: it
// brought nothing back. With the tests' routing in place such a request never leaves the test browser.

/** The host the app talks to, and the stand-in answers for. */
export const GITHUB_HOST = 'api.github.com';

/**
 * @param {Array<{ method: string, url: string, status: number }>} received  every answer the browser got, from any host
 * @param {Array<{ method: string, path: string, status: number }>} given    the stand-in's log
 * @returns {string[]} the answers from api.github.com that the stand-in did not give, as "METHOD path status"
 */
export function notFromStandIn(received, given) {
  /** @type {Map<string, number>} */
  const open = new Map();
  for (const g of given) {
    const key = `${g.method} ${g.path} ${g.status}`;
    open.set(key, (open.get(key) ?? 0) + 1);
  }
  /** @type {string[]} */
  const foreign = [];
  for (const r of received) {
    const url = new URL(r.url);
    // OPTIONS is the browser asking permission before the real request; the test tool answers it itself.
    if (url.host !== GITHUB_HOST || r.method === 'OPTIONS') continue;
    const key = `${r.method} ${url.pathname} ${r.status}`;
    const left = open.get(key) ?? 0;
    if (left > 0) open.set(key, left - 1);
    else foreign.push(key);
  }
  return foreign;
}

/**
 * What the stand-in is shown of a request. Playwright's WebKit cannot deliver a "304 unchanged" answer from a
 * route (found 11 Dec 2026). Where the browser cannot take one, the question "has it changed?" (If-None-Match)
 * is left out, so the stand-in sends the whole file, as GitHub does for a request without that question. The
 * "unchanged costs no download" path is then tested in Chromium and in the unit tests only.
 * @template {{ method: string, url: string, headers: Record<string, string>, body?: string | null }} T
 * @param {T} request
 * @param {{ takesUnchanged: boolean }} browser
 * @returns {T}
 */
export function forStandIn(request, { takesUnchanged }) {
  if (takesUnchanged || !('if-none-match' in request.headers)) return request;
  const { 'if-none-match': _question, ...headers } = request.headers;
  return { ...request, headers };
}

// The report as the test tool hands it over: it splits the browser's text at the first colon, so the address
// reads "https: /api.github.com/...". The browser's own wording, with "https://", is taken too.
const CUT_OFF_BY_RELOAD = /^Fetch API cannot load https:(?: \/|\/\/)api\.github\.com\/\S* due to access control checks\.$/;

/**
 * The errors on a page that count against a test. When a page reloads, WebKit reports each request to GitHub
 * that the reload cut off as an error on the page (seen 11 Dec 2026). Nothing went wrong: the request was dropped
 * with the page. In WebKit that one report is left out. Every other error counts, and Chromium counts them all.
 * @param {string[]} problems
 * @param {{ browserName: string }} browser
 * @returns {string[]}
 */
export function pageProblems(problems, { browserName }) {
  if (browserName !== 'webkit') return problems;
  return problems.filter((p) => !CUT_OFF_BY_RELOAD.test(p));
}
