// The service worker, loaded with a fake worker global and a recording cache.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { releaseVersion, precacheList } from '../../scripts/precache.mjs';

const SOURCE = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const BASE = 'https://app.test/portfolio-app/';
/** @type {Record<string, string>} */
const TYPES = { js: 'text/javascript; charset=utf-8', json: 'application/json; charset=utf-8', html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', webmanifest: 'application/manifest+json', png: 'image/png' };
/** @param {string} url */
const typeOf = (url) => TYPES[/\.([a-z0-9]+)$/.exec(url.split('?')[0])?.[1] ?? 'html'] || TYPES.html;
/** A response as GitHub Pages sends it: 200 with the content type of the file's name, unless told otherwise. */
const served = (/** @type {string} */ body, /** @type {string} */ url, { status = 200, type = typeOf(url) } = {}) => new Response(body, { status, headers: { 'content-type': type } });
/** @param {any} req */
const urlOf = (req) => new URL(typeof req === 'string' ? req : req.url, BASE).href.split('?')[0];

/**
 * @param {(req: any, init?: any) => Promise<Response>} fetchImpl
 * @param {Record<string, string>} [cached]  what this version's cache already holds, by address
 * @param {string[]} [cacheNames]
 */
function loadWorker(fetchImpl, cached = {}, cacheNames = []) {
  /** @type {Record<string, (e: any) => void>} */
  const listeners = {};
  const store = new Map(), state = { skipped: false, claimed: false, deleted: /** @type {string[]} */ ([]), shown: /** @type {any[]} */ ([]), opened: /** @type {string[]} */ ([]), focused: 0 };
  /** @type {any[]} */
  let windows = [];
  const self = {
    addEventListener: (/** @type {string} */ type, /** @type {(e: any) => void} */ fn) => { listeners[type] = fn; },
    location: { origin: 'https://app.test', pathname: '/portfolio-app/sw.js' },
    skipWaiting: async () => { state.skipped = true; },
    registration: { showNotification: async (/** @type {string} */ title, /** @type {any} */ options) => { state.shown.push({ title, ...options }); } },
    clients: {
      claim: async () => { state.claimed = true; },
      matchAll: async () => windows,
      openWindow: async (/** @type {string} */ url) => { state.opened.push(url); },
    },
  };
  const hit = async (/** @type {any} */ req) => { const u = urlOf(req); return u in cached ? served(cached[u], u) : undefined; };
  const cache = { put: async (/** @type {any} */ key, /** @type {Response} */ res) => { store.set(urlOf(key), await res.text()); }, match: hit };
  const caches = {
    open: async () => cache,
    keys: async () => cacheNames,
    delete: async (/** @type {string} */ name) => { state.deleted.push(name); return true; },
    match: hit,
  };
  new Function('self', 'caches', 'fetch', SOURCE)(self, caches, fetchImpl);
  return {
    store, state,
    setWindows: (/** @type {any[]} */ list) => { windows = list; },
    /** @returns {Promise<string | null>} the body the page got, or null when the worker left the request alone */
    fire: async (/** @type {any} */ request) => {
      /** @type {Promise<Response> | undefined} */
      let responded;
      listeners.fetch({ request, respondWith: (/** @type {Promise<Response>} */ p) => { responded = p; }, waitUntil: () => {} });
      if (!responded) return null;
      return (await responded).text();
    },
    /** @param {string} type @param {any} [event] */
    run: async (type, event = {}) => {
      /** @type {Promise<unknown> | undefined} */
      let done;
      listeners[type]({ ...event, waitUntil: (/** @type {Promise<unknown>} */ p) => { done = p; } });
      await done;
    },
  };
}

const get = (/** @type {string} */ path, mode = 'cors') => ({ method: 'GET', mode, url: BASE + path });
const VERSION = /const VERSION = '([^']+)';/.exec(SOURCE)?.[1];

test('the page and its code come from this version\'s cache, so one release never mixes with another', async () => {
  let asked = 0;
  const w = loadWorker(async (req) => { asked++; return served('new code', urlOf(req)); }, { [BASE + 'app/js/main.js']: 'this version', [BASE]: 'this page', [BASE + 'engine/index.js']: 'this engine' });
  assert.equal(await w.fire(get('app/js/main.js')), 'this version');
  assert.equal(await w.fire(get('engine/index.js')), 'this engine');
  assert.equal(await w.fire(get('', 'navigate')), 'this page');
  assert.equal(await w.fire(get('index.html', 'navigate')), 'this page');
  assert.equal(await w.fire(get('?demo=1', 'navigate')), 'this page');
  assert.equal(asked, 0);
});

test('a file the cache does not hold comes from the network and is not kept', async () => {
  const w = loadWorker(async (req) => served('fetched', urlOf(req)));
  assert.equal(await w.fire(get('app/js/later.js')), 'fetched');
  assert.equal(w.store.size, 0);
});

test('the worker leaves alone: other sites, anything that is not a read, the probe, and pages outside the app', async () => {
  const w = loadWorker(async () => { throw new Error('the worker fetched'); });
  assert.equal(await w.fire({ method: 'GET', mode: 'cors', url: 'https://api.github.com/repos/someone/portfolio-data/contents/data/buys.json' }), null);
  assert.equal(await w.fire({ method: 'GET', mode: 'no-cors', url: 'https://logos.example/issuer.png' }), null);
  assert.equal(await w.fire({ method: 'PUT', mode: 'cors', url: BASE + 'app/js/main.js' }), null);
  assert.equal(await w.fire(get('probe/', 'navigate')), null);
  assert.equal(await w.fire(get('probe/probe.js')), null);
  assert.equal(await w.fire({ method: 'GET', mode: 'navigate', url: 'https://app.test/other-page.html' }), null);
  assert.equal(w.store.size, 0);
});

test('a new version is installed whole or not at all, with every file fetched past the browser cache', async () => {
  /** @type {Array<[string, string | undefined]>} */
  const asked = [];
  const ok = loadWorker(async (path, init) => { asked.push([path, init?.cache]); return served('x', path === './' ? 'index.html' : path); });
  await ok.run('install');
  assert.equal(ok.state.skipped, true);
  assert.equal(ok.store.get(BASE + 'app/js/main.js'), 'x');
  assert.equal(ok.store.get(BASE), 'x');
  assert.equal(ok.store.size, precacheList().length);
  assert.ok(asked.every(([, cache]) => cache === 'reload'));
  // one file missing: the install fails, so the version in use is not replaced by a broken one
  const broken = loadWorker(async (path) => (path === 'engine/dips.js' ? served('Not found', path, { status: 404 }) : served('x', path === './' ? 'index.html' : path)));
  await assert.rejects(broken.run('install'), /engine\/dips\.js/);
  assert.equal(broken.state.skipped, false);
});

// A hotel or airport sign-in page answers every address with its own page and "200 OK".
test('a sign-in page is never stored in place of the app', async () => {
  const portal = loadWorker(async (path) => served('<html>Sign in to Wi-Fi</html>', path, { type: 'text/html' }));
  await assert.rejects(portal.run('install'));
  assert.equal(portal.state.skipped, false);
  const redirected = loadWorker(async (path) => Object.defineProperty(served('x', path === './' ? 'index.html' : path), 'redirected', { value: true }));
  await assert.rejects(redirected.run('install'));
});

test('taking over removes this app\'s older versions and nothing else', async () => {
  const w = loadWorker(async () => served('', ''), {}, ['capitalos-000000000000', String(VERSION), 'another-app-cache']);
  await w.run('activate');
  assert.deepEqual(w.state.deleted, ['capitalos-000000000000']);
  assert.equal(w.state.claimed, true);
});

test('the offline list holds the app only: no data file, no outside address', () => {
  const list = precacheList();
  assert.ok(!list.some((p) => /^data\/|\/data\/|:\/\//.test(p)), 'a data file or an outside address is in the offline list');
  assert.ok(list.includes('engine/index.js') && list.includes('job/schemas/buys.json') && list.includes('app/js/main.js'));
});

// The app is served only from the cache named by VERSION, so a release under an old VERSION would never reach a phone.
test('VERSION is the fingerprint of the published files and PRECACHE lists them: run "npm run precache" after changing them', () => {
  assert.equal(VERSION, releaseVersion());
  const list = /const PRECACHE = \[([\s\S]*?)\];/.exec(SOURCE)?.[1].split('\n').map((l) => l.trim().replace(/^'|',$/g, '')).filter(Boolean);
  assert.deepEqual(list, precacheList());
});

test('a push shows a notification, and adds no advice line (B, 17 Dec 2026)', async () => {
  const w = loadWorker(async () => served('', ''));
  await w.run('push', { data: { text: () => 'Demo alert text' } });
  await w.run('push', { data: null });
  assert.equal(w.state.shown.length, 2);
  assert.equal(w.state.shown[0].title, 'CapitalOS');
  assert.match(w.state.shown[0].body, /Demo alert text/);
  assert.equal(w.state.shown[0].body, 'Demo alert text');
  for (const n of w.state.shown) assert.doesNotMatch(n.body, /General information, not financial advice\./);
});

test('tapping a notification brings the open app forward, or opens it', async () => {
  const w = loadWorker(async () => served('', ''));
  let closed = 0;
  const notification = { close: () => { closed++; } };
  await w.run('notificationclick', { notification });
  assert.deepEqual(w.state.opened, ['./']);
  let focused = 0;
  w.setWindows([{ focus: async () => { focused++; } }]);
  await w.run('notificationclick', { notification });
  assert.equal(focused, 1);
  assert.equal(closed, 2);
  assert.deepEqual(w.state.opened, ['./']);
});

// ---- Phase 5: the job's alerts ----

/** What the job sends: the declarative form, which iOS before 18.4 hands to this handler instead of showing it. */
const declarative = (/** @type {object} */ n) => ({ data: { json: () => ({ web_push: 8030, notification: n }), text: () => JSON.stringify({ web_push: 8030, notification: n }) } });

test('a job alert that reaches the handler is shown as it was written: its title, its text, its tag and where a tap goes', async () => {
  const w = loadWorker(async () => served('', ''));
  const title = 'DEMA dipped 13% in a month', body = 'Optional extra buy: 12 shares at $20.00 or less, spare cash only.';
  await w.run('push', declarative({ title, body, navigate: 'https://app.test/portfolio-app/#dip-alert', tag: 'dip' }));
  assert.equal(w.state.shown.length, 1);
  assert.deepEqual(w.state.shown[0], { title, body, tag: 'dip', data: { navigate: 'https://app.test/portfolio-app/#dip-alert' } });
});

test('a text is shown as it came, with nothing added, whether it is the job\'s form or plain text', async () => {
  const w = loadWorker(async () => served('', ''));
  await w.run('push', declarative({ title: 'Buy day: 2 orders, $800', body: 'Place them in IBKR between 18:30 and 20:15 today.', navigate: 'https://app.test/portfolio-app/' }));
  assert.equal(w.state.shown[0].body, 'Place them in IBKR between 18:30 and 20:15 today.');
  assert.equal(w.state.shown[0].tag, undefined);
  await w.run('push', { data: { text: () => 'Plain text', json: () => { throw new SyntaxError('not JSON'); } } });
  assert.equal(w.state.shown[1].body, 'Plain text');
});

test('where the phone has already made the notification itself, the handler adds none', async () => {
  const w = loadWorker(async () => served('', ''));
  await w.run('push', { ...declarative({ title: 'CapitalOS', body: 'x', navigate: 'https://app.test/portfolio-app/' }), notification: { title: 'CapitalOS' } });
  assert.deepEqual(w.state.shown, []);
});

test('tapping an alert opens the address it carries, when that address is this app\'s, and the app otherwise', async () => {
  const w = loadWorker(async () => served('', ''));
  const tap = async (/** @type {any} */ data) => w.run('notificationclick', { notification: { close: () => {}, data } });
  await tap({ navigate: 'https://app.test/portfolio-app/#dips' });
  await tap({ navigate: 'https://elsewhere.example/portfolio-app/' });
  await tap({ navigate: 'not an address' });
  await tap(undefined);
  assert.deepEqual(w.state.opened, ['https://app.test/portfolio-app/#dips', './', './', './']);
});
