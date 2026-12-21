// What every browser test shares: the stand-in for GitHub, a fixed clock, a record of every request, and the
// taps that set the app up and unlock it.
import { test as base, expect } from '@playwright/test';
import { createFakeGitHub } from './fake-github.js';
import { notFromStandIn, forStandIn, pageProblems } from './guard.js';
import { demoFiles } from '../app/js/demo.js';
import { compute } from '../app/js/model.js';
import { FILES } from '../app/js/sync.js';
import { usd } from '../app/js/format.js';

export { expect };

/** A Wednesday morning. The made-up prices end on the close before it. */
export const NOW = '2027-02-10T09:00:00Z';
export const SITE_HOST = 'localhost:4173';

/** A made-up token in the shape of a fine-grained one. Built from pieces so no check mistakes it for a real one. */
export const makeToken = (/** @type {string} */ tail) => 'github_' + 'pat_' + tail.padEnd(40, 'x');
export const TOKEN = makeToken('demo');

/** The data files the stand-in repository starts with. */
export const demo = demoFiles(NOW);
/** The portfolio value the app must show for them. */
/** The demo's portfolio value as the hero figure shows it: whole dollars. */
export const VALUE = usd(compute(demo, demo.buys, NOW).result.summary[0].total, 0);

/**
 * @typedef {object} Fixtures
 * @property {ReturnType<typeof createFakeGitHub>} github  the stand-in, already answering for this test's pages
 * @property {{ hosts: Set<string>, problems: string[], answers: Array<{ method: string, url: string, status: number }>, expected: string[] }} seen
 *   every host asked, every page error, and every answer received
 */

/** Whether this project lets the app register its service worker. WebKit runs without it: see playwright.config.js. */
export const hasWorker = () => base.info().project.use.serviceWorkers !== 'block';

export const test = base.extend(/** @type {any} */ ({
  github: async ({ context, browserName }, use) => {
    const fake = createFakeGitHub({ files: Object.fromEntries(FILES.map((f) => [f.path, demo[f.name]])) });
    fake.allow(TOKEN);
    await context.route('https://api.github.com/**', async (route) => {
      const req = route.request();
      const sent = { method: req.method(), url: req.url(), headers: await req.allHeaders(), body: req.postData() };
      const res = fake.handle(forStandIn(sent, { takesUnchanged: browserName !== 'webkit' }));
      if (!res) { await route.abort('internetdisconnected'); return; }
      if (res === 'stall') return; // a connection that hangs: the request is never answered
      await route.fulfill({ status: res.status, body: res.body, headers: { ...res.headers, 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag' } });
    });
    await use(fake);
    // One writer per file: whatever the test did, the phone wrote nothing but its own three files, the purchases,
    // its settings (data/prefs.json, from Phase 4) and its alert subscription (data/push.json, from Phase 5). The only other write-shaped request is the token check's
    // empty one, which GitHub refuses or calls incomplete.
    for (const r of fake.log) {
      if (r.method === 'GET') continue;
      if (r.path.endsWith('/contents/capitalos-write-check')) {
        expect(r.body ?? '{}', 'the write check carried content').toBe('{}');
        expect([0, 403, 404, 422], `the write check to ${r.path} was answered ${r.status}`).toContain(r.status);
      } else expect([`PUT /repos/${fake.repo}/contents/data/buys.json`, `PUT /repos/${fake.repo}/contents/data/prefs.json`, `PUT /repos/${fake.repo}/contents/data/push.json`], `${r.method} ${r.path}`).toContain(`${r.method} ${r.path}`);
    }
    expect(fake.otherWrites, 'something was written outside the data repository').toEqual([]);
  },

  seen: async ({ context, github, browserName }, use) => {
    const seen = { hosts: new Set(), problems: /** @type {string[]} */ ([]), answers: /** @type {Array<{ method: string, url: string, status: number }>} */ ([]), expected: /** @type {string[]} */ ([]) };
    context.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http')) seen.hosts.add(u.host); });
    context.on('response', (r) => { if (r.url().startsWith('http')) seen.answers.push({ method: r.request().method(), url: r.url(), status: r.status() }); });
    context.on('weberror', (e) => seen.problems.push(String(e.error())));
    context.on('console', (m) => { if (/Content Security Policy|Refused to /.test(m.text())) seen.problems.push(m.text()); });
    await use(seen);
    expect(pageProblems(seen.problems, { browserName }), 'page errors or blocked content').toEqual([]);
    // A test that stands in for another host names it in seen.expected; none does today, and no other host is ever asked.
    // Google's sheet addresses (live prices, 16 Dec 2026) are answered by a stand-in in the tests that set a sheet.
    const google = (/** @type {string} */ host) => host === 'docs.google.com' || host.endsWith('.googleusercontent.com');
    for (const host of seen.hosts) expect(['api.github.com', SITE_HOST, ...seen.expected], `a request went to ${host}`).toContain(google(host) ? SITE_HOST : host);
    // The host's name is not proof: the stand-in and the real GitHub share it. Every answer received from
    // api.github.com must be one the stand-in gave, in every browser.
    expect(notFromStandIn(seen.answers, github.log), 'answers from api.github.com that the stand-in did not give: a request left the test').toEqual([]);
  },

  page: async ({ page, github, seen }, use) => {
    void github; void seen; // every test runs with the stand-in and the request record in place
    await page.clock.install({ time: new Date(NOW) });
    await use(page);
  },
}));

/** @param {import('@playwright/test').Page} page */
export const app = (page) => page.locator('[data-screen="app"]');

/**
 * Opens the orders sheet from the buying notice beside the name, on Today (18 Dec 2026).
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<import('@playwright/test').Locator>} the sheet
 */
export async function openOrders(page) {
  await page.locator('[data-open-orders]').click();
  const sheet = page.locator('[data-sheet="orders"]').getByRole('dialog');
  await expect(sheet).toBeVisible();
  return sheet;
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} token
 */
export async function enterToken(page, token) {
  await page.getByLabel('Token').fill(token);
  await page.getByRole('button', { name: 'Check Token' }).click();
}

/**
 * First run with a passphrase, up to the open app with its data.
 * @param {import('@playwright/test').Page} page
 * @param {string} [token]
 * @param {string} [value]  the value the open app shows: the demo's at its closes, unless live prices change it (17 Dec 2026)
 * @returns {Promise<string>} the five words
 */
export async function setUp(page, token = TOKEN, value = VALUE) {
  await page.goto('./');
  const words = await choosePassphrase(page);
  await enterToken(page, token);
  await expect(page.locator('[data-fact="value"]')).toHaveText(value);
  return words;
}

/**
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<string>}
 */
export async function choosePassphrase(page) {
  await page.getByRole('button', { name: 'Use a Passphrase' }).click();
  const words = (await page.locator('[data-passphrase]').innerText()).trim();
  await page.getByLabel('Passphrase').fill(words);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-screen="token"]')).toBeVisible();
  return words;
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {string} words
 */
export async function unlock(page, words) {
  await expect(page.locator('[data-screen="unlock"]')).toBeVisible();
  await page.getByLabel('Passphrase').fill(words);
  await page.getByRole('button', { name: 'Unlock' }).click();
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {{ fund?: string, shares?: string, price?: string, date?: string }} [fields]
 */
export async function addPurchase(page, { fund = 'DEMB', shares = '4', price = '41.5', date } = {}) {
  await page.getByRole('link', { name: 'Activity' }).click();
  await page.getByRole('link', { name: 'Add Purchase' }).click();
  await page.getByRole('button', { name: 'One order' }).click();
  if (date) await page.getByLabel('Date').fill(date);
  await page.getByLabel('Fund').selectOption(fund);
  await page.getByLabel('Shares').fill(shares);
  await page.getByLabel('Price').fill(price);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
}

/**
 * Waits until the service worker has stored the app and controls the page. Nothing to wait for where the project
 * runs without the worker.
 * @param {import('@playwright/test').Page} page
 */
export async function workerReady(page) {
  if (!hasWorker()) return;
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready) && navigator.serviceWorker.controller !== null);
}

/**
 * @param {import('@playwright/test').Page} page
 * @param {boolean} hidden
 */
export async function setHidden(page, hidden) {
  await page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden ? 'hidden' : 'visible');
}

/**
 * A passkey provider for the test browser. `prf` and `largeBlob` say what it can do.
 * @param {import('@playwright/test').Page} page
 * @param {{ prf: boolean, largeBlob: boolean }} can
 */
export async function addPasskeyProvider(page, { prf, largeBlob }) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true, hasPrf: prf, hasLargeBlob: largeBlob,
    },
  });
  return cdp;
}

/**
 * Makes the page's passkey say it stored the key it was given, and then answer a read with no key or with
 * another key. For Playwright's own virtual passkey (`context.credentials.install()`), which says nothing about
 * storing a key by itself. Call it after the page has loaded; calling it again replaces the earlier answer.
 * @param {import('@playwright/test').Page} page
 * @param {'none' | 'another'} readBack
 */
export async function claimTheWrite(page, readBack) {
  await page.evaluate((mode) => {
    const container = /** @type {any} */ (navigator.credentials);
    const real = container.get.bind(container);
    container.get = async (/** @type {any} */ options) => {
      const cred = await real(options);
      const asked = options?.publicKey?.extensions?.largeBlob;
      /** @type {Record<string, unknown>} */
      let said = {};
      if (asked?.write) said = { largeBlob: { written: true } };
      else if (asked?.read && mode === 'another') said = { largeBlob: { blob: crypto.getRandomValues(new Uint8Array(32)).buffer } };
      cred.getClientExtensionResults = () => said;
      return cred;
    };
  }, readBack);
}
