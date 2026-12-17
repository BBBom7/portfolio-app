// Alerts on the phone: the Turn On Alerts tap, what Info says about them, and the calendar file. Notifications and
// push do not exist in a test browser, so a stand-in answers for them; no push service is ever asked. The test
// server gives the app a made-up alerts key, because the real one is the owner's to add.
import { readFileSync } from 'node:fs';
import { test, expect, setUp, unlock, demo, enterToken, makeToken, hasWorker } from './helpers.js';
import { buyingWindowIcs, FILE_NAME } from '../app/js/calendar-file.js';

/** @typedef {import('@playwright/test').Page} Page */

const tab = (/** @type {Page} */ page, /** @type {string} */ name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const fact = (/** @type {Page} */ page, /** @type {string} */ id) => page.locator(`[data-fact="${id}"]`);
const ENDPOINT = 'https://push.example.test/send/e2e';
const KEYS = { p256dh: 'BPublicKeyMadeUpForTheTest', auth: 'AuthSecretMadeUp' };

/**
 * Stands in for the phone's notifications and push before the app loads. `answer` is what the permission prompt
 * gives. Everything asked is kept in `window.__asked`, so a test can say what the app did and in which order.
 * @param {Page} page
 * @param {'granted' | 'denied'} [answer]
 * @param {string | null} [held]  the address of a subscription the phone already holds
 */
async function standIn(page, answer = 'granted', held = null) {
  await page.addInitScript(({ answer, endpoint, keys, held }) => {
    /** @type {string[]} */
    const asked = [];
    /** @type {any} */ (window).__asked = asked;
    /** @type {any} */
    let subscription = held ? { endpoint: held, unsubscribe: async () => { asked.push('unsubscribe'); subscription = null; return true; } } : null;
    const fake = { permission: 'default', requestPermission: async () => { asked.push('permission'); fake.permission = answer; return answer; } };
    Object.defineProperty(window, 'Notification', { value: fake, configurable: true });
    PushManager.prototype.subscribe = async function subscribe(/** @type {any} */ options) {
      asked.push(`subscribe:${options?.userVisibleOnly}:${options?.applicationServerKey?.byteLength}`);
      subscription = { endpoint, expirationTime: null, unsubscribe: async () => true, toJSON: () => ({ endpoint, expirationTime: null, keys }) };
      return subscription;
    };
    PushManager.prototype.getSubscription = async () => subscription;
  }, { answer, endpoint: ENDPOINT, keys: KEYS, held });
}

/** Subscribing goes through the service worker, which the WebKit project runs without (see playwright.config.js). */
const NEEDS_WORKER = 'the alerts go through the service worker, which WebKit runs without';

const asked = (/** @type {Page} */ page) => page.evaluate(() => /** @type {any} */ (window).__asked);

test.describe('alerts on the phone', () => {
  test('nothing is asked until Turn On Alerts is tapped; the tap asks for permission first, then subscribes and stores the subscription', async ({ page, github }) => {
    test.skip(!hasWorker(), NEEDS_WORKER);
    await standIn(page);
    await setUp(page);
    await tab(page, 'Info').click();
    const row = page.getByRole('button', { name: /^Turn On Alerts/ });
    await expect(row).toHaveText('Turn On AlertsOff');
    await expect(page.locator('[data-previews]')).toContainText('Show Previews to When Unlocked');
    expect(await asked(page), 'the phone was asked before any tap').toEqual([]);

    await row.click();
    await expect(fact(page, 'alerts')).toHaveText('On');
    await expect(page.getByRole('button', { name: /^Turn On Alerts/ })).toHaveCount(0);
    // 65 bytes is the length of the key the app gives the push service
    expect(await asked(page)).toEqual(['permission', 'subscribe:true:65']);
    await expect.poll(() => github.file('data/push.json')?.subscription?.endpoint).toBe(ENDPOINT);
    const stored = github.file('data/push.json');
    expect(stored.subscription.keys).toEqual(KEYS);
    expect(stored.tokenExpiresOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(stored.savedAt).toMatch(/^2027-02-10T09:00:/);   // the page's clock runs on from 09:00
    // the phone writes its own subscription file and nothing of the job's
    expect(github.log.filter((r) => r.method === 'PUT').map((r) => r.path.split('/contents/')[1])).toEqual(['data/push.json']);
  });

  test('a refused permission says so, subscribes nothing and writes nothing', async ({ page, github }) => {
    await standIn(page, 'denied');
    await setUp(page);
    await tab(page, 'Info').click();
    await page.getByRole('button', { name: /^Turn On Alerts/ }).click();
    await expect(fact(page, 'alerts')).toHaveText('Blocked');
    await expect(page.locator('[data-alerts-note]')).toHaveText('Notifications were not allowed.');
    expect(await asked(page)).toEqual(['permission']);
    expect(github.log.filter((r) => r.method === 'PUT')).toEqual([]);
  });

  test('a subscription the job saw end shows as expired, and tapping drops the dead one and turns alerts on again with a newer record', async ({ page, github }) => {
    test.skip(!hasWorker(), NEEDS_WORKER);
    await standIn(page, 'granted', 'https://push.example.test/send/dead');
    github.setFile('data/alerts.json', { month: '2027-02', levels: {}, market: null, push: { gone: '2027-02-09T02:41:00.000Z', code: 410 } });
    github.setFile('data/push.json', { subscription: null, savedAt: '2027-02-01T08:00:00.000Z', tokenExpiresOn: '2027-05-01' });
    await setUp(page);
    await tab(page, 'Info').click();
    await expect(page.getByRole('button', { name: /^Turn On Alerts/ })).toHaveText('Turn On AlertsExpired');
    await expect(page.locator('[data-alerts-note]')).toHaveText('The alert subscription on this phone ended on 09 Feb 2027.');
    await page.getByRole('button', { name: /^Turn On Alerts/ }).click();
    await expect(fact(page, 'alerts')).toHaveText('On');
    await expect(page.locator('[data-alerts-note]')).toHaveCount(0);
    // the dead subscription went before the new one was made, so the new one is not the dead one again
    expect(await asked(page)).toEqual(['permission', 'unsubscribe', 'subscribe:true:65']);
    await expect.poll(() => github.file('data/push.json')?.subscription?.endpoint).toBe(ENDPOINT);
    await expect.poll(() => github.file('data/push.json')?.savedAt ?? '').toMatch(/^2027-02-10T09:00:/);
  });

  test('a phone that already holds a subscription the file knows says On without a tap', async ({ page, github }) => {
    test.skip(!hasWorker(), NEEDS_WORKER);
    await standIn(page);
    github.setFile('data/push.json', { subscription: { endpoint: ENDPOINT, expirationTime: null, keys: KEYS }, savedAt: '2027-02-01T08:00:00.000Z', tokenExpiresOn: null });
    await page.addInitScript((endpoint) => {
      // the phone's own subscription, made on an earlier day
      PushManager.prototype.getSubscription = async () => ({ endpoint });
      /** @type {any} */ (window).Notification.permission = 'granted';
    }, ENDPOINT);
    await setUp(page);
    await tab(page, 'Info').click();
    await expect(fact(page, 'alerts')).toHaveText('On');
    expect(await asked(page)).toEqual([]);
  });

  test('in the demo no alert can be turned on, and the calendar file is still offered', async ({ page, github }) => {
    await standIn(page);
    await page.goto('./?demo=1');
    await tab(page, 'Info').click();
    await expect(page.getByRole('button', { name: /^Turn On Alerts/ })).toHaveCount(0);
    await expect(fact(page, 'alerts')).toHaveCount(0);
    await expect(page.locator('[data-previews]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add Buying Window to Calendar' })).toBeVisible();
    expect(await asked(page)).toEqual([]);
    expect(github.log).toHaveLength(0);
  });
});

test.describe('a tap on a dip alert (B, 17 Dec 2026)', () => {
  test('opens Dips: through the unlock, and while the app is open; any other opening is Today', async ({ page }) => {
    const words = await setUp(page);
    // the app is open on Today; the alert's address arrives (what iOS does with the declarative alert's "navigate")
    await page.evaluate(() => { location.hash = '#dip-alert'; });
    await expect(page.locator('[data-view="dips"]')).toBeVisible();
    await expect(page).toHaveURL(/#dips$/);
    // closed and opened again from the alert (a fresh load of its address): it asks to unlock, then shows Dips
    await page.goto('about:blank');
    await page.goto('./#dip-alert');
    await unlock(page, words);
    await expect(page.locator('[data-view="dips"]')).toBeVisible();
    await expect(page).toHaveURL(/#dips$/);
    // a screen left open is not an alert: closed on Dips and opened again, the app is on Today
    await page.reload();
    await unlock(page, words);
    await expect(page.locator('[data-view="today"]')).toBeVisible();
  });
});

test.describe('the calendar file', () => {
  test('Info hands over the file for the buying window: 14:25 London time, weekdays in the first seven days, no amount', async ({ page }) => {
    await page.goto('./?demo=1');
    await tab(page, 'Info').click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Add Buying Window to Calendar' }).click()]);
    expect(download.suggestedFilename()).toBe(FILE_NAME);
    const path = await download.path();
    const text = readFileSync(path, 'utf8');
    expect(text).toBe(buyingWindowIcs());
    expect(text).toContain('DTSTART;TZID=Europe/London:20270101T142500');
    expect(text).toContain('RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYMONTHDAY=1,2,3,4,5,6,7');
    expect(text).toContain('SUMMARY:CapitalOS: buying window opens');
    expect(text).not.toMatch(/\$/);
  });
});

test.describe('what the stored files hold', () => {
  test('the demo carries the alert files, so the made-up app never reads another set', () => {
    expect(demo.push).toEqual({ subscription: null, savedAt: expect.any(String) });
    expect(demo.alerts.levels).toEqual({});
  });
});

test.describe('the token\'s end, kept for the weekly summary', () => {
  test('a new token refreshes the end date stored beside the subscription, and leaves the subscription as it was', async ({ page, github }) => {
    await standIn(page);
    const subscription = { endpoint: ENDPOINT, expirationTime: null, keys: KEYS };
    github.setFile('data/push.json', { subscription, savedAt: '2027-01-01T08:00:00.000Z', tokenExpiresOn: '2027-04-01' });
    await setUp(page);
    const next = makeToken('renewed');
    github.allow(next);
    await tab(page, 'Info').click();
    await page.getByRole('button', { name: 'Replace Token' }).click();
    await enterToken(page, next);
    await expect(fact(page, 'token-age')).toHaveText('0 days. Expires about 11 May 2027.');
    await expect.poll(() => github.file('data/push.json').tokenExpiresOn).toBe('2027-05-11');
    expect(github.file('data/push.json')).toEqual({ subscription, savedAt: '2027-01-01T08:00:00.000Z', tokenExpiresOn: '2027-05-11' });
  });

  test('with no subscription there is nothing to refresh, so nothing is written', async ({ page, github }) => {
    await standIn(page);
    await setUp(page);
    const next = makeToken('renewed');
    github.allow(next);
    await tab(page, 'Info').click();
    await page.getByRole('button', { name: 'Replace Token' }).click();
    await enterToken(page, next);
    await expect(fact(page, 'token-age')).toHaveText('0 days. Expires about 11 May 2027.');
    expect(github.log.filter((r) => r.method === 'PUT')).toEqual([]);
  });
});
