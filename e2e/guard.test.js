// The browser tests' guard, as a rule of its own: every answer a test receives from api.github.com must be one
// the stand-in gave. An answer the stand-in never gave came from the real GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notFromStandIn, forStandIn, pageProblems } from './guard.js';

const got = (/** @type {string} */ method, /** @type {string} */ path, status = 200) => ({ method, url: `https://api.github.com${path}`, status });
const gave = (/** @type {string} */ method, /** @type {string} */ path, status = 200) => ({ method, path, status });

test('every answer the stand-in gave, and no other, passes', () => {
  assert.deepEqual(notFromStandIn([], []), []);
  const both = [['GET', '/user/repos'], ['GET', '/repos/o/portfolio-data/contents/data/buys.json'], ['PUT', '/repos/o/portfolio-data/contents/data/buys.json']];
  assert.deepEqual(notFromStandIn(both.map(([m, p]) => got(m, p)), both.map(([m, p]) => gave(m, p))), []);
});

test('an answer the stand-in never gave is named', () => {
  assert.deepEqual(notFromStandIn([got('GET', '/user/repos?per_page=100&page=1'), got('GET', '/zen')], [gave('GET', '/user/repos')]), ['GET /zen 200']);
});

test('the same request answered twice must have been answered twice by the stand-in', () => {
  const twice = [got('GET', '/user/repos'), got('GET', '/user/repos')];
  assert.deepEqual(notFromStandIn(twice, [gave('GET', '/user/repos')]), ['GET /user/repos 200']);
  assert.deepEqual(notFromStandIn(twice, [gave('GET', '/user/repos'), gave('GET', '/user/repos')]), []);
});

test('the method and the status count: the real GitHub refusing a made-up token is not the stand-in accepting it', () => {
  assert.deepEqual(notFromStandIn([got('PUT', '/repos/o/r/contents/x')], [gave('GET', '/repos/o/r/contents/x')]), ['PUT /repos/o/r/contents/x 200']);
  assert.deepEqual(notFromStandIn([got('GET', '/user/repos', 401)], [gave('GET', '/user/repos', 200)]), ['GET /user/repos 401']);
});

test('not counted: the browser\'s own permission check, other hosts, and what the stand-in answered to a page already gone', () => {
  assert.deepEqual(notFromStandIn([got('OPTIONS', '/user/repos', 204), got('GET', '/user/repos')], [gave('GET', '/user/repos')]), []);
  assert.deepEqual(notFromStandIn([{ method: 'GET', url: 'http://localhost:4173/portfolio-app/sw.js', status: 200 }], []), []);
  // a reload or the end of a test can cut a request off after the stand-in answered: that answer went nowhere
  assert.deepEqual(notFromStandIn([], [gave('GET', '/user/repos'), gave('GET', '/user/repos', 0)]), []);
});

// Decided 11 Dec 2026 (W1). Playwright's WebKit cannot deliver a "304 unchanged" answer from a route. So where
// the browser cannot take one, the stand-in is not asked "has it changed?": it sends the whole file, as GitHub
// does for a request without that question.
test('where the browser can take "unchanged", the stand-in sees the request as it was sent', () => {
  const sent = { method: 'GET', url: 'https://api.github.com/repos/o/r/contents/data/plan.json', headers: { authorization: 'Bearer x', 'if-none-match': 'W/"abc"' }, body: null };
  assert.deepEqual(forStandIn(sent, { takesUnchanged: true }), sent);
});

test('where it cannot, the question "has it changed?" is left out, and nothing else', () => {
  const sent = { method: 'GET', url: 'https://api.github.com/repos/o/r/contents/data/plan.json', headers: { authorization: 'Bearer x', 'if-none-match': 'W/"abc"', accept: 'application/vnd.github+json' }, body: null };
  assert.deepEqual(forStandIn(sent, { takesUnchanged: false }), { ...sent, headers: { authorization: 'Bearer x', accept: 'application/vnd.github+json' } });
  assert.equal(sent.headers['if-none-match'], 'W/"abc"', 'the request itself was changed');
  const write = { method: 'PUT', url: 'https://api.github.com/repos/o/r/contents/data/buys.json', headers: { authorization: 'Bearer x' }, body: '{"sha":"abc"}' };
  assert.deepEqual(forStandIn(write, { takesUnchanged: false }), write);
});

// Decided 12 Dec 2026 (V1). When a page reloads, WebKit reports each request to GitHub that the reload cut off
// as an error on the page. Nothing went wrong: the request was dropped with the page. In WebKit that one report
// is not counted. Every other error on the page still fails the test, and Chromium counts them all. The wording
// below is the report as the test tool hands it over, colon and space included (seen 11 Dec 2026).
const cutOff = (/** @type {string} */ path, host = 'api.github.com') => `Fetch API cannot load https: /${host}${path} due to access control checks.`;

test('in WebKit, the report of a request to GitHub that a reload cut off is not a problem', () => {
  const reports = [cutOff('/repos/o/portfolio-data/contents/data/plan.json'), cutOff('/user/repos?per_page=100&page=1')];
  assert.deepEqual(pageProblems(reports, { browserName: 'webkit' }), []);
  assert.deepEqual(pageProblems(['Fetch API cannot load https://api.github.com/user due to access control checks.'], { browserName: 'webkit' }), []);
});

test('every other error on the page counts in WebKit too', () => {
  const real = [
    'TypeError: undefined is not an object',
    'Refused to connect to https://example.com/ because it does not appear in the connect-src directive of the Content Security Policy.',
    cutOff('/x', 'example.com'),
    cutOff('/x', 'api.github.com.example.com'),
    `Unhandled: ${cutOff('/user')}`,
    `${cutOff('/user')} TypeError: Load failed`,
  ];
  assert.deepEqual(pageProblems([cutOff('/user'), ...real], { browserName: 'webkit' }), real);
});

test('Chromium counts every error on the page, that report included', () => {
  const all = [cutOff('/user'), 'TypeError: x is not a function'];
  assert.deepEqual(pageProblems(all, { browserName: 'chromium' }), all);
  assert.deepEqual(pageProblems([], { browserName: 'chromium' }), []);
});
