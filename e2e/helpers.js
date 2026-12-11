// What every browser test shares: the stand-in for GitHub, a fixed clock, a record of every request, and the
// taps that set the app up and unlock it.
import { test as base, expect } from '@playwright/test';
import { createFakeGitHub } from './fake-github.js';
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
export const VALUE = usd(compute(demo, demo.buys, NOW).result.summary[0].total);

/**
 * @typedef {object} Fixtures
 * @property {ReturnType<typeof createFakeGitHub>} github  the stand-in, already answering for this test's pages
 * @property {{ hosts: Set<string>, problems: string[] }} seen  every host asked, and every page error
 */

export const test = base.extend(/** @type {any} */ ({
  github: async ({ context }, use) => {
    const fake = createFakeGitHub({ files: Object.fromEntries(FILES.map((f) => [f.path, demo[f.name]])) });
    fake.allow(TOKEN);
    await context.route('https://api.github.com/**', async (route) => {
      const req = route.request();
      const res = fake.handle({ method: req.method(), url: req.url(), headers: await req.allHeaders(), body: req.postData() });
      if (!res) { await route.abort('internetdisconnected'); return; }
      await route.fulfill({ status: res.status, body: res.body, headers: { ...res.headers, 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag' } });
    });
    await use(fake);
    // One writer per file: whatever the test did, the phone wrote nothing but the purchases. The only other
    // write-shaped request is the token check's empty one, which GitHub refuses or calls incomplete.
    for (const r of fake.log) {
      if (r.method === 'GET') continue;
      if (r.path.endsWith('/contents/capitalos-write-check')) {
        expect(r.body ?? '{}', 'the write check carried content').toBe('{}');
        expect([0, 403, 404, 422], `the write check to ${r.path} was answered ${r.status}`).toContain(r.status);
      } else expect(`${r.method} ${r.path}`).toBe(`PUT /repos/${fake.repo}/contents/data/buys.json`);
    }
    expect(fake.otherWrites, 'something was written outside the data repository').toEqual([]);
  },

  seen: async ({ context }, use) => {
    const seen = { hosts: new Set(), problems: /** @type {string[]} */ ([]) };
    context.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http')) seen.hosts.add(u.host); });
    context.on('weberror', (e) => seen.problems.push(String(e.error())));
    context.on('console', (m) => { if (/Content Security Policy|Refused to /.test(m.text())) seen.problems.push(m.text()); });
    await use(seen);
    expect(seen.problems, 'page errors or blocked content').toEqual([]);
    for (const host of seen.hosts) expect(['api.github.com', SITE_HOST], `a request went to ${host}`).toContain(host);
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
 * @returns {Promise<string>} the five words
 */
export async function setUp(page, token = TOKEN) {
  await page.goto('./');
  const words = await choosePassphrase(page);
  await enterToken(page, token);
  await expect(page.locator('[data-fact="value"]')).toHaveText(VALUE);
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
  await page.getByRole('link', { name: 'Purchases' }).click();
  await page.getByRole('link', { name: 'Add Purchase' }).click();
  if (date) await page.getByLabel('Date').fill(date);
  await page.getByLabel('Fund').selectOption(fund);
  await page.getByLabel('Shares').fill(shares);
  await page.getByLabel('Price').fill(price);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Purchases' })).toBeVisible();
}

/** Waits until the service worker has stored the app and controls the page. @param {import('@playwright/test').Page} page */
export async function workerReady(page) {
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
