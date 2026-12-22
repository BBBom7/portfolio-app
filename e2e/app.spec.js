// The app in a browser, on the assembled site, with the GitHub API replaced by a stand-in holding made-up data.
import { execFileSync } from 'node:child_process';
import { test, expect, app, openOrders, setUp, unlock, enterToken, choosePassphrase, addPurchase, workerReady, hasWorker, setHidden, addPasskeyProvider, claimTheWrite, makeToken, demo, VALUE, TOKEN, NOW, SITE_HOST } from './helpers.js';
import { REPO } from '../scripts/site-files.mjs';

const unlockScreen = (/** @type {import('@playwright/test').Page} */ page) => page.locator('[data-screen="unlock"]');
const notices = (/** @type {import('@playwright/test').Page} */ page) => page.getByRole('list', { name: 'Notices' });
const fact = (/** @type {import('@playwright/test').Page} */ page, /** @type {string} */ id) => page.locator(`[data-fact="${id}"]`);

test.describe('first load, and offline after unlock', () => {
  test('a cold load sets up, shows the synced data, and opens again offline from the encrypted copy', async ({ page, context, github }) => {
    test.skip(!hasWorker(), 'Needs the service worker, which Playwright supports in Chromium only.');
    const words = await setUp(page);
    // the 10th, nothing bought this month: the buy is late, and the notice beside the name says what to do
    await expect(fact(page, 'state')).toHaveText('Buy now');
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, at the 09 Feb close');
    // Today names the open dips in one row and leaves their cards to the Dips screen
    await expect(page.locator('[data-row="dips"]')).toContainText('2 dips open');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Dips' }).click();
    await expect(page.locator('[data-dip]')).toHaveCount(2);
    await page.getByRole('link', { name: 'Today' }).click();
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
    await workerReady(page);

    github.state.offline = true;
    await context.setOffline(true);
    await page.reload();
    await unlock(page, words);
    await expect(fact(page, 'value')).toHaveText(VALUE);
    await expect(fact(page, 'state')).toHaveText('Buy now');
    await expect((await openOrders(page)).locator('[data-orders-line]')).toContainText('The window closed on the 7th.');
    await page.keyboard.press('Escape');
    await expect(notices(page)).toContainText('Offline. Showing the copy from 10 Feb 2027');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Portfolio' }).click();
    await expect(page.locator('[data-holding]')).toHaveCount(demo.plan.length);
  });

  test('the wrong passphrase opens nothing', async ({ page }) => {
    await setUp(page);
    await page.reload();
    await unlock(page, 'these are not the right words');
    await expect(page.getByRole('alert')).toHaveText('That passphrase does not open the offline copy.');
    await expect(app(page)).toHaveCount(0);
  });
});

test.describe('purchases', () => {
  test('a purchase added offline waits, then syncs when the connection returns', async ({ page, context, github }) => {
    test.skip(!hasWorker(), 'Offline tests run in Chromium only, with the service worker.');
    await setUp(page);
    github.state.offline = true;
    await context.setOffline(true);
    await addPurchase(page, { fund: 'DEMB', shares: '4', price: '41.5' });
    await expect(page.locator('[data-purchase]')).toHaveCount(demo.buys.length + 1);
    await expect(page.locator('[data-purchase]').filter({ hasText: 'Waiting to sync' })).toHaveCount(1);
    await expect(notices(page)).toContainText('1 purchase change is waiting to sync.');
    expect(github.file('data/buys.json')).toHaveLength(demo.buys.length);

    github.state.offline = false;
    await context.setOffline(false);
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
    await expect(page.locator('[data-purchase]').filter({ hasText: 'Waiting to sync' })).toHaveCount(0);
    const stored = github.file('data/buys.json');
    expect(stored).toHaveLength(demo.buys.length + 1);
    expect(stored.at(-1)).toMatchObject({ ticker: 'DEMB', shares: 4, price: 41.5, fee: 2, how: 'manual', date: '2027-02-10' });
    expect(stored.at(-1).id).toMatch(/^[a-z0-9]{20}$/);
  });

  test('a purchase added offline survives closing the app, and syncs when it next opens online', async ({ page, context, github }) => {
    test.skip(!hasWorker(), 'Needs the service worker, which Playwright supports in Chromium only.');
    const words = await setUp(page);
    await workerReady(page);
    github.state.offline = true;
    await context.setOffline(true);
    await addPurchase(page);
    await page.reload(); // closed and opened again, still offline
    await expect(page.locator('[data-screen="unlock"]')).toBeVisible();
    github.state.offline = false;
    await context.setOffline(false);
    expect(github.file('data/buys.json')).toHaveLength(demo.buys.length); // locked: nothing is sent
    await unlock(page, words);
    await expect.poll(() => github.file('data/buys.json').length).toBe(demo.buys.length + 1);
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
  });

  test('a purchase can be edited and deleted, and each change reaches GitHub by its id', async ({ page, github }) => {
    await setUp(page);
    await addPurchase(page, { fund: 'DEMF', shares: '2', price: '60' });
    await expect.poll(() => github.file('data/buys.json').length).toBe(demo.buys.length + 1);
    const id = github.file('data/buys.json').at(-1).id;

    // the whole row opens the purchase: there is no separate Edit
    await expect(page.locator(`[data-purchase="${id}"]`).getByRole('link')).toHaveCount(1);
    await page.locator(`[data-purchase="${id}"]`).getByRole('link').click();
    await page.getByRole('button', { name: 'One order' }).click();
    await page.getByLabel('Shares').fill('3');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => github.file('data/buys.json').at(-1).shares).toBe(3);
    expect(github.file('data/buys.json')).toHaveLength(demo.buys.length + 1);

    await page.locator(`[data-purchase="${id}"]`).getByRole('link').click();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page.locator(`[data-purchase="${id}"]`)).toHaveCount(0);
    await expect.poll(() => github.file('data/buys.json')).toEqual(JSON.parse(JSON.stringify(demo.buys)));
  });

  test('a double tap on Save records one purchase, not two', async ({ page, github }) => {
    await setUp(page);
    await page.getByRole('link', { name: 'Activity' }).click();
    await page.getByRole('link', { name: 'Add Purchase' }).click();
    await page.getByRole('button', { name: 'One order' }).click();
    await page.getByLabel('Shares').fill('2');
    await page.getByLabel('Price').fill('10');
    await page.evaluate(() => { const form = /** @type {HTMLFormElement} */ (document.querySelector('form')); form.requestSubmit(); form.requestSubmit(); });
    await expect(page.locator('[data-purchase]')).toHaveCount(demo.buys.length + 1);
    await expect.poll(() => github.file('data/buys.json').length).toBe(demo.buys.length + 1);
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
    expect(github.file('data/buys.json')).toHaveLength(demo.buys.length + 1);
  });

  test('when the purchases cannot be sent, the prices and the status still refresh', async ({ page, github }) => {
    await setUp(page);
    github.state.alwaysConflict = true;
    await addPurchase(page);
    await expect(notices(page)).toContainText('Nothing was overwritten.');
    github.setFile('data/status.json', { ...demo.status, stale: ['DEMD'] });
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Sync Now' }).click();
    await expect(fact(page, 'stale')).toHaveText('1: DEMD');
    await expect(notices(page)).toContainText('Nothing was overwritten.');
  });

  test('a purchase that cannot be right is not saved', async ({ page, github }) => {
    await setUp(page);
    await page.getByRole('link', { name: 'Activity' }).click();
    await page.getByRole('link', { name: 'Add Purchase' }).click();
    await page.getByRole('button', { name: 'One order' }).click();
    await page.getByLabel('Shares').fill('0');
    await page.getByLabel('Price').fill('10');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('alert')).toHaveText('Shares: enter a number above zero.');
    await page.getByLabel('Shares').fill('2');
    await page.getByLabel('Date').fill('2027-02-11');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('alert')).toHaveText('Date: a purchase cannot be dated after today.');
    expect(github.log.some((r) => r.method === 'PUT')).toBe(false);
  });

  test('From IBKR: the fund\'s Position and Cost Basis from the broker\'s row become the order behind them, with the check line; a row that cannot be right is refused', async ({ page, github }) => {
    await setUp(page);
    const fund = 'DEMB', fee = demo.settings.fee_per_order_usd;
    const mine = demo.buys.filter((/** @type {any} */ b) => b.ticker === fund);
    const held = mine.reduce((/** @type {number} */ a, /** @type {any} */ b) => a + b.shares, 0);
    const cost = Math.round(mine.reduce((/** @type {number} */ a, /** @type {any} */ b) => a + b.shares * b.price + b.fee, 0) * 100) / 100;
    await page.getByRole('link', { name: 'Activity' }).click();
    await page.getByRole('link', { name: 'Add Purchase' }).click();
    await expect(page.getByRole('button', { name: 'From IBKR' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByLabel('Fund').selectOption(fund);
    await expect(page.locator('#p-position + .field-note')).toHaveText(`Before this purchase: ${held} ${held === 1 ? 'share' : 'shares'}`);
    // nothing worked out until both figures are in
    await expect(page.locator('[data-worked]')).toBeHidden();
    // refused: a position not above what is recorded
    await page.getByLabel('IBKR Position').fill(String(held));
    await page.getByLabel('IBKR Cost Basis').fill((cost + 50).toFixed(2));
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('alert')).toHaveText(`IBKR’s position is not above the ${held} ${fund} shares already recorded.`);
    expect(github.log.some((r) => r.method === 'PUT')).toBe(false);
    // 2 more shares at $12.34 with the usual fee
    const after = Math.round((cost + 2 * 12.34 + fee) * 100) / 100;
    await page.getByLabel('IBKR Position').fill(String(held + 2));
    await page.getByLabel('IBKR Cost Basis').fill(after.toFixed(2));
    await expect(page.locator('[data-worked] strong')).toHaveText(`Bought 2 shares at $12.34, fee $${fee.toFixed(2)}`);
    await expect(page.locator('[data-worked]')).toContainText(`${fund} after this: ${held + 2} shares`);
    await expect(page.locator('[data-worked]')).toContainText('IBKR’s Position, Avg Price and Cost Basis should read the same.');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect.poll(() => github.file('data/buys.json').length).toBe(demo.buys.length + 1);
    expect(github.file('data/buys.json').at(-1)).toMatchObject({ ticker: fund, shares: 2, price: 12.34, fee, how: 'manual' });
  });
});

test.describe('conflicts', () => {
  test('when another device wrote first, the file is read again and merged, and both purchases are kept', async ({ page, github }) => {
    await setUp(page);
    const other = { id: 'fromanotherdevice001', date: '2027-02-09', ticker: 'DEMC', shares: 1, price: 200, fee: 2, how: 'filled' };
    github.setFile('data/buys.json', [...demo.buys, other]);
    await addPurchase(page, { fund: 'DEMB', shares: '4', price: '41.5' });
    await expect.poll(() => github.file('data/buys.json').length).toBe(demo.buys.length + 2);
    const stored = github.file('data/buys.json');
    expect(stored.at(-2)).toEqual(other);
    expect(stored.at(-1)).toMatchObject({ ticker: 'DEMB', shares: 4 });
    expect(github.log.filter((r) => r.method === 'PUT').map((r) => r.status)).toEqual([409, 200]);
    await expect(page.locator('[data-purchase]')).toHaveCount(demo.buys.length + 2);
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
  });

  test('after a second conflict the app says so, overwrites nothing, and keeps the purchase for the next sync', async ({ page, github }) => {
    await setUp(page);
    const before = github.text('data/buys.json');
    github.state.alwaysConflict = true;
    await addPurchase(page);
    await expect(notices(page)).toContainText('Nothing was overwritten.');
    await expect(notices(page)).toContainText('1 purchase change is waiting to sync.');
    expect(github.text('data/buys.json')).toBe(before);
    expect(github.log.filter((r) => r.method === 'PUT')).toHaveLength(2);

    github.state.alwaysConflict = false;
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Sync Now' }).click();
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
    expect(github.file('data/buys.json')).toHaveLength(demo.buys.length + 1);
  });
});

test.describe('the token', () => {
  test('a wrong token is turned away in plain words, and the right one is then accepted', async ({ page, github }) => {
    await page.goto('./');
    await choosePassphrase(page);

    await enterToken(page, 'gh' + 'p_' + 'a'.repeat(36));
    await expect(page.getByRole('alert')).toHaveText('This is not a fine-grained token. A fine-grained token starts with github_pat_.');
    expect(github.log).toHaveLength(0);

    await enterToken(page, makeToken('unknown'));
    await expect(page.getByRole('alert')).toHaveText('GitHub did not accept the token. It may have expired or been revoked.');

    const wide = makeToken('wide');
    github.allow(wide, ['portfolio-data', 'tax-papers', 'photos']);
    await enterToken(page, wide);
    await expect(page.getByRole('alert')).toHaveText('This token reaches 3 private repositories. It must reach portfolio-data only. Create a new token with only that repository selected.');

    const elsewhere = makeToken('elsewhere');
    github.allow(elsewhere, ['something-else']);
    await enterToken(page, elsewhere);
    await expect(page.getByRole('alert')).toContainText('This token cannot reach portfolio-data.');
    await expect(page.locator('[data-screen="token"]')).toBeVisible();
    expect(github.log.some((r) => r.path.includes('/contents/'))).toBe(false);

    // a token that can also write to a public repository, which every token can read
    const publicToo = makeToken('publictoo');
    github.allow(publicToo, ['portfolio-data', 'a-public-repo']);
    await enterToken(page, publicToo);
    await expect(page.getByRole('alert')).toHaveText('This token can also write to a-public-repo. It must be able to write to portfolio-data only. Create a new token with only that repository selected.');
    expect(github.log.some((r) => r.path.includes('/contents/data/'))).toBe(false);

    await enterToken(page, TOKEN);
    await expect(fact(page, 'value')).toHaveText(VALUE);
  });

  // GitHub's documentation does not say whether the repository list of a limited token holds only its own
  // repositories or all of the account's. The other tests run with the first answer; this one with the second.
  test('a token for portfolio-data alone is accepted even when GitHub lists every repository of the account', async ({ page, github }) => {
    github.state.listing = 'all';
    github.addRepo('tax-papers', { private: true });
    github.addRepo('recipe-site', { private: false });
    await setUp(page);
    const wide = makeToken('wideagain');
    github.allow(wide, ['portfolio-data', 'recipe-site']);
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Replace Token' }).click();
    await enterToken(page, wide);
    await expect(page.getByRole('alert')).toContainText('This token can also write to recipe-site.');
  });

  test('a token GitHub stops accepting is reported, and a new one can be entered', async ({ page, github }) => {
    await setUp(page);
    github.revoke(TOKEN);
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Sync Now' }).click();
    await expect(notices(page)).toHaveText('GitHub did not accept the token. It may have expired or been revoked.');
    await expect(fact(page, 'prices-as-of')).toHaveText('09 Feb 2027'); // the stored copy is still shown
    const next = makeToken('renewed');
    github.allow(next);
    await page.getByRole('button', { name: 'Replace Token' }).click();
    await enterToken(page, next);
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
    await expect(fact(page, 'token-age')).toHaveText('0 days. Expires about 11 May 2027.');
  });

  test('the token\'s age is shown, with a reminder from 30 days before it ends', async ({ page }) => {
    await setUp(page);
    await page.getByRole('link', { name: 'Info' }).click();
    await expect(fact(page, 'token-age')).toHaveText('0 days. Expires about 11 May 2027.');
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
    await page.clock.setSystemTime(new Date(Date.parse(NOW) + 60 * 86400000 - 60000));
    await page.getByRole('link', { name: 'Today' }).click();
    await expect(notices(page)).not.toContainText('GitHub token'); // 59 days old: 31 days left
    await page.clock.setSystemTime(new Date(Date.parse(NOW) + 61 * 86400000 + 60000));
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Portfolio' }).click();
    await expect(notices(page)).toContainText('The GitHub token expires in 29 days, on 11 May 2027.');
  });
});

test.describe('the lock', () => {
  test('five minutes in the background drops the key and the data; less does not', async ({ page }) => {
    const words = await setUp(page);
    await setHidden(page, true);
    await page.clock.fastForward('04:59');
    await setHidden(page, false);
    await expect(fact(page, 'value')).toHaveText(VALUE);

    await setHidden(page, true);
    await page.clock.fastForward('05:00');
    // still hidden: the key and the data are gone, and the page shows only its cover
    await expect(app(page)).toHaveCount(0);
    await expect(page.getByText(VALUE)).toHaveCount(0);
    await expect(unlockScreen(page)).toBeHidden();
    await setHidden(page, false);
    await expect(unlockScreen(page)).toBeVisible();
    await unlock(page, words);
    await expect(fact(page, 'value')).toHaveText(VALUE);
  });

  test('Lock on the Info screen locks at once', async ({ page }) => {
    await setUp(page);
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Lock' }).click();
    await expect(unlockScreen(page)).toBeVisible();
    await expect(app(page)).toHaveCount(0);
  });

  test('locking stops the requests to GitHub that are still on their way', async ({ page, github, browserName }) => {
    test.skip(browserName !== 'chromium', 'Playwright\'s WebKit does not reliably report a request that was cut off. The unit tests cover the rule itself.');
    await setUp(page);
    await page.getByRole('link', { name: 'Info' }).click();
    github.state.stall = true; // from here on GitHub never answers
    const before = github.log.length;
    const cutOff = page.waitForEvent('requestfailed', (r) => r.url().startsWith('https://api.github.com/'));
    await page.getByRole('button', { name: 'Sync Now' }).click();
    await expect.poll(() => github.log.length).toBeGreaterThan(before);
    await page.getByRole('button', { name: 'Lock' }).click();
    await cutOff; // cut off by the lock, long before the 20-second limit
    await expect(unlockScreen(page)).toBeVisible();
  });

  test('Start Over erases the offline copy on the phone and leaves GitHub alone', async ({ page, github }) => {
    await setUp(page);
    await page.reload();
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Start Over' }).click();
    await expect(page.locator('[data-screen="setup"]')).toBeVisible();
    expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);
    expect(github.file('data/buys.json')).toHaveLength(demo.buys.length);
  });
});

test.describe('unlock with a passkey', () => {
  test('a passkey with PRF unlocks the app, and after a reload Face ID starts by itself: no tap', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Needs a passkey provider with PRF. Only Chromium\'s has it: Playwright\'s own, for all browsers, answers no extension (tried at 1.65.2).');
    await addPasskeyProvider(page, { prf: true, largeBlob: true });
    await page.goto('./');
    await page.getByRole('button', { name: 'Set Up Face ID' }).click();
    await expect(page.locator('[data-setup-status]')).toContainText('The passkey is saved in');
    await page.getByRole('button', { name: 'Confirm with Face ID' }).click();
    await enterToken(page, TOKEN);
    await expect(fact(page, 'value')).toHaveText(VALUE);
    await page.getByRole('link', { name: 'Info' }).click();
    await expect(fact(page, 'token-age')).toHaveText('0 days. Expires about 10 Feb 2028.');

    // closed on Status, it opens on Today after the next unlock; Face ID starts as the locked screen shows (B, 18 Dec
    // 2026), so the passkey opens the app with no tap on Unlock
    await page.reload();
    await expect(fact(page, 'value')).toHaveText(VALUE);
    await expect(unlockScreen(page)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page');
  });

  test('Face ID starts once by itself: a cancelled prompt leaves the Unlock button and says nothing, and a tap then unlocks', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Needs a passkey provider with PRF. Only Chromium\'s has it: Playwright\'s own, for all browsers, answers no extension (tried at 1.65.2).');
    await addPasskeyProvider(page, { prf: true, largeBlob: true });
    await page.goto('./');
    await page.getByRole('button', { name: 'Set Up Face ID' }).click();
    await page.getByRole('button', { name: 'Confirm with Face ID' }).click();
    await enterToken(page, TOKEN);
    await expect(fact(page, 'value')).toHaveText(VALUE);
    // from the next load on, the first Face ID prompt is cancelled, as a person turning it away would; each request is counted
    await page.addInitScript(() => {
      const container = /** @type {any} */ (navigator.credentials), real = container.get.bind(container);
      const w = /** @type {any} */ (window);
      w.prompts = 0;
      container.get = (/** @type {any} */ o) => { w.prompts++; return w.prompts === 1 ? Promise.reject(new DOMException('The prompt was cancelled.', 'NotAllowedError')) : real(o); };
    });
    await page.reload();
    await expect(unlockScreen(page)).toBeVisible();
    await expect.poll(() => page.evaluate(() => /** @type {any} */ (window).prompts)).toBe(1);
    const unlock = page.getByRole('button', { name: 'Unlock' });
    await expect(unlock).toBeEnabled();
    await expect(unlockScreen(page).locator('.alert')).toHaveText('');
    // it does not ask again by itself
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => /** @type {any} */ (window).prompts)).toBe(1);
    await unlock.click();
    await expect(fact(page, 'value')).toHaveText(VALUE);
    expect(await page.evaluate(() => /** @type {any} */ (window).prompts)).toBe(2);
  });

  test('without PRF, the key is stored inside the passkey and read back', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Needs a passkey provider that stores a key (largeBlob). Only Chromium\'s does: Playwright\'s own, for all browsers, answers no extension (tried at 1.65.2).');
    await addPasskeyProvider(page, { prf: false, largeBlob: true });
    await page.goto('./');
    await page.getByRole('button', { name: 'Set Up Face ID' }).click();
    await page.getByRole('button', { name: 'Confirm with Face ID' }).click();
    await page.getByRole('button', { name: 'Store the Key' }).click();
    await page.getByRole('button', { name: 'Read the Key Back' }).click();
    await enterToken(page, TOKEN);
    await expect(fact(page, 'value')).toHaveText(VALUE);

    // Face ID starts by itself after the reload, and the key is read back from the passkey with no tap
    await page.reload();
    await expect(fact(page, 'value')).toHaveText(VALUE);
  });

  test('a passkey that returns no key: the app explains Apple Passwords, offers another try, then the passphrase', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Needs a passkey provider that says it cannot store a key. Only Chromium\'s can be set so: Playwright\'s own, for all browsers, says nothing either way (tried at 1.65.2).');
    await addPasskeyProvider(page, { prf: false, largeBlob: false });
    await page.goto('./');
    await page.getByRole('button', { name: 'Set Up Face ID' }).click();
    await page.getByRole('button', { name: 'Confirm with Face ID' }).click();
    const status = page.locator('[data-setup-status]');
    await expect(status).toContainText('This passkey did not return an unlock key. On an iPhone the passkey must be saved in Apple Passwords.');
    await page.getByRole('button', { name: 'Try Again' }).click();
    await page.getByRole('button', { name: 'Confirm with Face ID' }).click();
    await expect(status).toContainText('must be saved in Apple Passwords');
    await expect(page.locator('[data-screen="token"]')).toHaveCount(0);

    const words = await choosePassphrase(page);
    await enterToken(page, TOKEN);
    await expect(fact(page, 'value')).toHaveText(VALUE);
    await page.reload();
    await unlock(page, words);
    await expect(fact(page, 'value')).toHaveText(VALUE);
  });

  // The two tests below use Playwright's own virtual passkey, which works in every browser. It creates and
  // answers passkeys but returns no extension result: no PRF, and not a word about storing a key. A password
  // manager that ignores both extensions looks the same to the app.
  test('a passkey that says nothing about storing a key: the app tries, takes no silence for a yes, explains Apple Passwords, and the passphrase then works', async ({ page, context }) => {
    await context.credentials.install();
    await page.goto('./');
    await page.getByRole('button', { name: 'Set Up Face ID' }).click();
    await page.getByRole('button', { name: 'Confirm with Face ID' }).click();
    const status = page.locator('[data-setup-status]');
    // it did not say it cannot hold a key, so the app offers to store one
    await expect(status).toContainText('the unlock key is stored inside it');
    await page.getByRole('button', { name: 'Store the Key' }).click();
    // the passkey did not confirm the write: there is nothing to read back, and no key
    await expect(status).toContainText('This passkey did not return an unlock key. On an iPhone the passkey must be saved in Apple Passwords.');
    await expect(page.getByRole('button', { name: 'Read the Key Back' })).toHaveCount(0);
    await expect(page.locator('[data-screen="token"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Try Again' })).toBeVisible();

    const words = await choosePassphrase(page);
    await enterToken(page, TOKEN);
    await expect(fact(page, 'value')).toHaveText(VALUE);
    // what was stored is the passphrase, not the passkey: after a reload the app asks for the words
    await page.reload();
    await unlock(page, words);
    await expect(fact(page, 'value')).toHaveText(VALUE);
  });

  test('a key that cannot be read back is never used: the passkey says it stored the key, then returns none, then another', async ({ page, context }) => {
    await context.credentials.install();
    await page.goto('./');
    const status = page.locator('[data-setup-status]');

    for (const [start, readBack] of /** @type {const} */ ([['Set Up Face ID', 'none'], ['Try Again', 'another']])) {
      await claimTheWrite(page, readBack);
      await page.getByRole('button', { name: start }).click();
      await page.getByRole('button', { name: 'Confirm with Face ID' }).click();
      await page.getByRole('button', { name: 'Store the Key' }).click();
      await expect(status).toContainText('The key is stored. One last confirmation reads it back.');
      await page.getByRole('button', { name: 'Read the Key Back' }).click();
      await expect(status, `read back: ${readBack}`).toContainText('This passkey did not return an unlock key.');
      await expect(page.locator('[data-screen="token"]'), `read back: ${readBack}`).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Use a Passphrase' })).toBeVisible();
    }

    // nothing was kept: the app starts at setup again, with no unlock to ask for
    await page.reload();
    await expect(page.locator('[data-screen="setup"]')).toBeVisible();
    await expect(unlockScreen(page)).toHaveCount(0);
  });
});

test.describe('what leaves the phone, and what stays readable on it', () => {
  test('a whole session asks only the site and api.github.com', async ({ page, github, seen }) => {
    const words = await setUp(page);
    await workerReady(page);
    await addPurchase(page);
    for (const name of ['Portfolio', 'Dips', 'Activity', 'Info', 'Today']) await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Sync Now' }).click();
    await page.reload();
    await unlock(page, words);
    await expect(fact(page, 'value')).not.toHaveText(VALUE); // the new purchase counts
    await expect.poll(() => github.log.filter((r) => r.method === 'PUT').length).toBe(1);
    expect([...seen.hosts].sort()).toEqual(['api.github.com', SITE_HOST]);
  });

  test('a page on the same origin that reads everything finds only ciphertext', async ({ page, context, github }) => {
    // data with marks that appear nowhere in the app's own code
    const token = makeToken('markertokenvalue9471');
    github.allow(token);
    github.setFile('data/plan.json', demo.plan.map((/** @type {any} */ p) => ({ ...p, label: `Marker ${p.ticker} Zeta` })));
    github.setFile('data/settings.json', { ...demo.settings, monthly_usd: 7654321 });
    github.setFile('data/buys.json', [...demo.buys, { id: 'uniquemarkerid000001', date: '2027-02-09', ticker: 'DEMA', shares: 31337, price: 9876.54321, fee: 2, how: 'manual' }]);
    github.setFile('data/prefs.json', { ...demo.prefs, fundDetails: { ...demo.prefs.fundDetails, ZQ9MARKER: { mark: 'globe' } } });
    await page.goto('./');
    await choosePassphrase(page);
    await enterToken(page, token);
    await expect(page.locator('[data-holding], [data-fact="value"]').first()).toBeVisible();
    await workerReady(page);
    await addPurchase(page, { shares: '424242', price: '11.5' });

    const reader = await context.newPage();
    await reader.goto('/dump.html');
    const dump = await reader.evaluate(() => /** @type {any} */ (window).dump);

    const boxes = dump.databases.find((/** @type {any} */ d) => d.db === 'capitalos' && d.store === 'boxes');
    const meta = dump.databases.find((/** @type {any} */ d) => d.db === 'capitalos' && d.store === 'meta');
    expect(dump.databases).toHaveLength(2);
    expect(boxes.entries.map((/** @type {any} */ e) => e[0]).sort()).toEqual(['check', 'file:alerts', 'file:buys', 'file:holdings', 'file:plan', 'file:prefs', 'file:prices', 'file:push', 'file:settings', 'file:sleeves', 'file:status', 'queue', 'sync', 'token'].sort());
    for (const [, value] of boxes.entries) expect(Object.keys(JSON.parse(value)).sort()).toEqual(['data', 'iv']);
    expect(meta.entries.map((/** @type {any} */ e) => e[0])).toEqual(['unlock']);
    expect(Object.keys(JSON.parse(meta.entries[0][1])).sort()).toEqual(['createdAt', 'iterations', 'method', 'salt']);
    if (hasWorker()) expect(dump.caches.length).toBeGreaterThan(40); // the worker's cache holds the app, and is read too
    // readable outside the boxes: the Appearance choice alone, so a new readable key fails here (push review F5)
    expect(JSON.parse(dump.local)).toEqual({ 'capitalos-appearance': 'dark' });
    expect(JSON.parse(dump.session)).toEqual({});

    const everything = JSON.stringify(dump);
    const marks = [token, 'markertokenvalue9471', github.owner, 'Marker DEMA Zeta', 'Zeta', '7654321', 'uniquemarkerid000001', '31337', '9876.54321', '424242', 'Wide and home', 'demopurchase00000001'];
    for (const mark of marks.slice(0, 10)) expect(everything, `"${mark}" is readable`).not.toContain(mark);
    // the demo's own words are in the app's code, which the cache holds; they must not be in the stored data
    const stored = JSON.stringify(dump.databases) + dump.local + dump.session;
    for (const mark of [...marks, 'DEMA', '"ticker"', 'monthly_usd', 'portfolio-data', 'asOf', 'ZQ9MARKER', '"mark"', '"funds"']) expect(stored, `"${mark}" is readable in the offline copy`).not.toContain(mark);
  });

  test('the published engine files are identical to engine/ at the commit the site was made from', async ({ request }) => {
    const stamp = await (await request.get('app/js/build.js')).text();
    const commit = /export const COMMIT = '([0-9a-f]{40})';/.exec(stamp)?.[1];
    expect(commit, 'the site does not name its commit').toBeTruthy();
    const git = (/** @type {string[]} */ ...args) => execFileSync('git', ['-C', REPO, ...args], { maxBuffer: 16 * 1024 * 1024 });
    const tracked = git('ls-tree', '--name-only', `${commit}`, 'engine/').toString().split('\n').filter((p) => /^engine\/[^/]+\.js$/.test(p));
    expect(tracked.length).toBeGreaterThanOrEqual(12);
    for (const path of tracked) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect((await res.body()).equals(git('show', `${commit}:${path}`)), `${path} differs from the commit`).toBe(true);
    }
    // nothing else under engine/ is published, tests least of all
    const worker = await (await request.get('sw.js')).text();
    const listed = [...worker.matchAll(/'(engine\/[^']+)'/g)].map((m) => m[1]).sort();
    expect(listed).toEqual([...tracked].sort());
    expect((await request.get('engine/test/run.test.js')).status()).toBe(404);
    expect((await request.get('job/run.mjs')).status()).toBe(404);
  });
});

test.describe('what the jobs reported', () => {
  test('the Info screen shows the prices\' date, the last sync, and the stale, held and review funds', async ({ page, github }) => {
    github.setFile('data/status.json', {
      ...demo.status, stale: ['DEMD'], held: [{ symbol: 'DEME', date: '2027-02-09', close: 8.1, previousClose: 10.4 }],
      review: [{ symbol: 'DEMF', date: '2027-02-09', reason: 'cross-check', close: 60, closeB: 61 }, { symbol: 'DEMF', date: '2027-02-08', reason: 'bar-changed' }],
    });
    await setUp(page);
    await page.getByRole('link', { name: 'Info' }).click();
    await expect(fact(page, 'prices-as-of')).toHaveText('09 Feb 2027');
    await expect(fact(page, 'last-sync')).toContainText('10 Feb 2027');
    await expect(fact(page, 'waiting')).toHaveText('0');
    await expect(fact(page, 'stale')).toHaveText('1: DEMD');
    await expect(fact(page, 'held')).toHaveText('1: DEME');
    await expect(fact(page, 'review')).toHaveText('1: DEMF');
    await expect(fact(page, 'rules-version')).toHaveText(demo.status.engineVersion);
    await expect(page.getByText('General information, not financial advice.')).toBeVisible();
  });

  test('a job that ran other rules is called out', async ({ page, github }) => {
    github.setFile('data/status.json', { ...demo.status, engineVersion: '2020-01-01' });
    await setUp(page);
    await expect(notices(page).getByRole('listitem')).toHaveText([`Rules differ: the price job ran rules version 2020-01-01, and this app runs ${demo.status.engineVersion}.`]);
  });

  test('a job that ran another commit raises no notice; both commits are on Data Status as plain facts', async ({ page, github, request }) => {
    github.setFile('data/status.json', { ...demo.status, appCommit: 'f'.repeat(40) });
    await setUp(page);
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
    await page.getByRole('link', { name: 'Info' }).click();
    const own = /COMMIT = '([0-9a-f]{40})'/.exec(await (await request.get('app/js/build.js')).text())?.[1] ?? '';
    await expect(fact(page, 'job-commit')).toHaveText('fffffff');
    await expect(fact(page, 'app-commit')).toHaveText(own.slice(0, 7));
    expect(own.slice(0, 7)).not.toBe('fffffff');
    await expect(notices(page).getByRole('listitem')).toHaveCount(0);
  });

  test('a data file that fails its schema is reported and the good copy stays', async ({ page, github }) => {
    await setUp(page);
    github.setFile('data/prices.json', { asOf: 'yesterday', currency: 'EUR' });
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Sync Now' }).click();
    await expect(notices(page)).toContainText('data/prices.json does not match its schema');
    await page.getByRole('link', { name: 'Today' }).click();
    await expect(fact(page, 'value')).toHaveText(VALUE);
  });

  test('prices more than one trading day old are called out, calmly: late prices are the usual state for now', async ({ page }) => {
    await setUp(page);
    await page.clock.setSystemTime(new Date('2027-02-12T09:00:00Z'));
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Portfolio' }).click();
    const late = notices(page).getByRole('listitem').filter({ hasText: 'Prices are from the 09 Feb 2027 close. A newer close has not arrived yet.' });
    await expect(late).toBeVisible();
    // it reads as where things stand, not as a fault: the quiet kind of notice, in the neutral colors
    await expect(late).toHaveClass(/calm/);
    const colors = await late.evaluate((li) => { const r = getComputedStyle(document.documentElement), p = document.createElement('span'); document.body.append(p); const c = (/** @type {string} */ t) => { p.style.color = r.getPropertyValue(t); return getComputedStyle(p).color; }; const out = { text: getComputedStyle(li).color, quiet: c('--text-2'), brass: c('--accent'), loss: c('--loss') }; p.remove(); return out; });
    expect(colors.text).toBe(colors.quiet);
  });
});

test.describe('demo mode', () => {
  test('the address flag opens made-up data with no token, no unlock and no request to GitHub', async ({ page, github, seen }) => {
    await page.goto('./?demo=1');
    await expect(page.locator('[data-demo]')).toHaveText('Demo data');
    await expect(fact(page, 'value')).toHaveText(VALUE);
    await addPurchase(page);
    await expect(page.locator('[data-purchase]')).toHaveCount(demo.buys.length + 1);
    await expect(page.getByText('Waiting to sync')).toHaveCount(0);
    for (const name of ['Portfolio', 'Dips', 'Activity', 'Info', 'Today']) await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name }).click();
    expect(github.log).toHaveLength(0);
    expect([...seen.hosts]).toEqual([SITE_HOST]);
    expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);

    await page.reload();
    await page.getByRole('link', { name: 'Activity' }).click();
    await expect(page.locator('[data-purchase]')).toHaveCount(demo.buys.length);
  });

  test('the setting opens the demo, keeps it on the next visit, and leaves it again', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Open the Demo' }).click();
    await expect(page.locator('[data-demo]')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-demo]')).toBeVisible();
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Leave the Demo' }).click();
    await expect(page.locator('[data-screen="setup"]')).toBeVisible();
    await page.reload();
    await expect(page.locator('[data-screen="setup"]')).toBeVisible();
  });

  test('the demo never touches a real offline copy', async ({ page }) => {
    const words = await setUp(page);
    await page.goto('./?demo=1');
    await expect(page.locator('[data-demo]')).toBeVisible();
    await addPurchase(page);
    await page.goto('./');
    await unlock(page, words);
    await expect(fact(page, 'value')).toHaveText(VALUE);
    await expect(page.locator('[data-demo]')).toHaveCount(0);
  });
});

// The buying window is on the orders sheet (B, 18 Dec 2026): Today carries a quiet notice beside the name, which opens it.
test.describe('the buying window', () => {
  const marks = (/** @type {import('@playwright/test').Page} */ page) => page.locator('.daymarks li');
  const kinds = (/** @type {import('@playwright/test').Page} */ page) => marks(page).evaluateAll((all) => all.map((li) => li.getAttribute('data-kind')));
  const notice = (/** @type {import('@playwright/test').Page} */ page) => page.locator('[data-open-orders]');
  /** The color of the dot before the notice's words; "none" when there is no dot. @param {import('@playwright/test').Page} page */
  const dot = (page) => notice(page).evaluate((el) => { const c = getComputedStyle(el, '::before'); return c.content === 'none' ? 'none' : c.backgroundColor; });
  /** How each mark is drawn, as the browser worked it out. */
  const drawn = (/** @type {import('@playwright/test').Page} */ page) => marks(page).evaluateAll((all) => {
    const root = getComputedStyle(document.documentElement);
    const probe = document.createElement('span');
    document.body.append(probe);
    const color = (/** @type {string} */ token) => { probe.style.color = root.getPropertyValue(token); return getComputedStyle(probe).color; };
    // by role, so the same checks hold in both color schemes: the buying day's fill and number, and a session's ring
    const fill = color('--mark-fill'), onFill = color('--on-mark'), edge = color('--mark-edge'), raised = color('--raised');
    const out = all.map((li) => {
      const s = getComputedStyle(/** @type {Element} */ (li.querySelector('.daymark')));
      return {
        struck: s.textDecorationLine === 'line-through', ring: s.boxShadow !== 'none', quietFill: s.backgroundColor === raised,
        brassEdge: s.boxShadow.startsWith(edge), brassFill: s.backgroundColor === fill, inkText: s.color === onFill,
      };
    });
    probe.remove();
    return out;
  });

  test('a late month: the notice says "Buy now" without brass, and the sheet shows the month\'s own window, every session gone by and none marked', async ({ page }) => {
    await page.goto('./?demo=1');   // the fixed clock reads 10 Feb 2027, and nothing is bought this month
    await expect(fact(page, 'state')).toHaveText('Buy now');
    await expect(notice(page)).not.toHaveAttribute('data-window-open');
    expect(await dot(page)).toBe('none');   // brass marks the open window alone
    const sheet = await openOrders(page);
    await expect(sheet).toHaveAccessibleName('February orders');
    await expect(sheet.locator('[data-orders-line]')).toHaveText('The window closed on the 7th. Limit prices come from the 09 Feb 2027 close.');
    await expect(page.locator('[data-window]')).toHaveAttribute('data-window', '2027-02');
    await expect(page.locator('[data-window-key]')).toHaveText('Buying window, 01 to 07 Feb');
    await expect(marks(page)).toHaveText(['M1', 'T2', 'W3', 'T4', 'F5', 'S6', 'S7']);
    expect(await kinds(page)).toEqual(['past', 'past', 'past', 'past', 'past', 'closed', 'closed']);
    await expect(page.getByRole('img', { name: 'February 1 to 7. London is closed on the weekend. No session is left in this window.' })).toBeVisible();
    await expect(page.locator('.window-caption')).toHaveCount(0);   // no session today: nothing to say under the marks
    const [past, , , , , closed] = await drawn(page);
    expect(past).toMatchObject({ brassEdge: false, brassFill: false, struck: false, quietFill: true, ring: false });
    expect(closed).toMatchObject({ struck: true, ring: true, brassEdge: false, brassFill: false });
    // seven marks of one size, inside the sheet
    const boxes = await marks(page).evaluateAll((all) => all.map((li) => { const r = /** @type {Element} */ (li.querySelector('.daymark')).getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), right: r.right }; }));
    expect(new Set(boxes.map((b) => `${b.w}x${b.h}`)).size).toBe(1);
    expect(boxes[0].h).toBe(40);
    expect(boxes[6].right).toBeLessThanOrEqual(393 - 20);
  });

  test('once the month is done the notice names the next buying day, and the sheet draws next month\'s seven days without brass: sessions ringed, closed days struck out', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2027-02-02T09:00:00Z'));
    await page.goto('./?demo=1');
    await (await openOrders(page)).getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    // B, 16 Dec 2026: the next buy in place of "Done for February"; 18 Dec 2026: as the notice
    await expect(fact(page, 'state')).toHaveText('Next buy on 01 Mar');
    expect(await dot(page)).toBe('none');
    const sheet = await openOrders(page);
    await expect(sheet).toHaveAccessibleName('March orders');
    await expect(sheet.locator('[data-orders-line]')).toHaveText(/^Monday, 01 Mar 2027\. At today\u2019s prices, \d+ orders? to the funds? furthest under target\.$/);
    await expect(page.locator('[data-window]')).toHaveAttribute('data-window', '2027-03');
    await expect(page.locator('[data-window]')).toHaveAttribute('data-quiet', '');
    await expect(page.locator('[data-window-key]')).toHaveText('Next window, 01 to 07 Mar');
    expect(await kinds(page)).toEqual(['next', 'open', 'open', 'open', 'open', 'closed', 'closed']);
    await expect(page.getByRole('img', { name: 'March 1 to 7. London is closed on the weekend. The next buying day is Monday the 1st.' })).toBeVisible();
    const [next, open, , , , closed] = await drawn(page);
    expect(next).toMatchObject({ brassFill: false, brassEdge: false, ring: true, struck: false });
    expect(open).toMatchObject({ brassFill: false, brassEdge: false, ring: true, struck: false });
    expect(closed).toMatchObject({ struck: true, ring: true, brassEdge: false, brassFill: false });
    // nothing on that sheet is brass, and nothing on it can be marked filled
    await expect(sheet.locator('.primary, [data-fill], [data-all-filled]')).toHaveCount(0);
  });

  test('on a buying day the notice says the window is open, with a brass dot; on the sheet today is the filled mark, and a session gone by is told apart from one to come', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2027-02-02T09:00:00Z'));
    await page.goto('./?demo=1');
    await expect(fact(page, 'state')).toHaveText('Buying window open');
    await expect(notice(page)).toHaveAttribute('data-window-open', '');
    expect(await dot(page)).toBe('rgb(239, 184, 79)');
    // the notice is quiet: a pane of glass in the top bar, not a brass button
    expect(await notice(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(14, 18, 26, 0.7)');
    const sheet = await openOrders(page);
    await expect(sheet.locator('[data-orders-line]')).toHaveText('Limit prices come from the 01 Feb 2027 close.');
    await expect(page.locator('[data-window]')).toHaveAttribute('data-window', '2027-02');
    await expect(page.locator('[data-window-key]')).toHaveText('Buying window, 01 to 07 Feb');
    expect(await kinds(page)).toEqual(['past', 'today', 'open', 'open', 'open', 'closed', 'closed']);
    await expect(page.getByRole('img', { name: 'February 1 to 7. London is closed on the weekend. Today is Tuesday the 2nd, a buying day.' })).toBeVisible();
    const [past, today, open] = await drawn(page);
    expect(today).toMatchObject({ brassFill: true, inkText: true, ring: false });
    expect(open).toMatchObject({ brassEdge: true, brassFill: false });
    expect(past).toMatchObject({ brassEdge: false, brassFill: false, struck: false, quietFill: true });
    // the day-marks, the caption and the orders are on the sheet and not on Today
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-view="today"]').locator('.daymarks, [data-ticket], [data-order], .primary')).toHaveCount(0);
  });

  test('the light color scheme keeps the same marks: the buying day brass with an ink number, sessions to come ringed in brass', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2027-02-02T09:00:00Z'));
    await page.addInitScript(() => localStorage.setItem('capitalos-appearance', 'light'));
    await page.goto('./?demo=1');
    await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');
    expect(await dot(page)).toBe('rgb(217, 165, 74)');
    await openOrders(page);
    const [past, today, open, , , closed] = await drawn(page);
    expect(today).toMatchObject({ brassFill: true, inkText: true });
    expect(open).toMatchObject({ brassEdge: true, brassFill: false });
    expect(past).toMatchObject({ quietFill: true, brassEdge: false });
    expect(closed).toMatchObject({ struck: true, ring: true, brassEdge: false });
    expect(await page.locator('[data-kind="today"] .daymark').evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color])).toEqual(['rgb(231, 180, 91)', 'rgb(11, 14, 20)']);
  });
});

test.describe('type', () => {
  test('the text is set in Geist, loaded from this site alone, and every digit takes the same width', async ({ page, request, seen }) => {
    await page.goto('./?demo=1');
    await expect(fact(page, 'value')).toHaveText(VALUE);
    expect((await request.get('fonts/Geist-Variable.woff2')).headers()['content-type']).toBe('font/woff2');
    expect(await (await request.get('fonts/OFL.txt')).text()).toContain('SIL OPEN FONT LICENSE Version 1.1');

    const got = await page.evaluate(async () => {
      await document.fonts.ready;
      const figure = /** @type {HTMLElement} */ (document.querySelector('[data-fact="value"]'));
      const width = (/** @type {string} */ text, /** @type {string} */ family) => {
        const span = document.createElement('span');
        span.textContent = text;
        span.style.cssText = `display: inline-block; white-space: nowrap; ${family ? `font-family: ${family};` : ''}`;
        figure.append(span);
        const w = span.getBoundingClientRect().width;
        span.remove();
        return w;
      };
      return {
        loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')),
        family: getComputedStyle(figure).fontFamily.split(',')[0].replace(/["']/g, '').trim(),
        figures: getComputedStyle(figure).fontVariantNumeric,
        ones: width('1111111111', ''),
        zeros: width('0000000000', ''),
        words: width('Portfolio value', ''),
        wordsInAnotherFace: width('Portfolio value', 'monospace'),
      };
    });
    expect(got.loaded).toEqual(['Geist']);
    expect(got.family).toBe('Geist');
    expect(got.figures).toBe('tabular-nums');
    expect(got.ones).toBeGreaterThan(0);
    expect(got.ones).toBe(got.zeros);
    expect(got.words).not.toBe(got.wordsInAnotherFace);
    expect([...seen.hosts]).toEqual([SITE_HOST]);
  });
});

test.describe('the logo', () => {
  test('the name is set as the wordmark, "OS" in brass, and every icon the page names is served as a picture', async ({ page, request }) => {
    await page.goto('./');
    // The page's own heading stands until the app draws its first screen in its place: read the one that stays.
    await expect(page.locator('[data-screen="setup"]')).toBeVisible();
    const name = page.getByRole('heading', { level: 1, name: 'CapitalOS' });
    await expect(name).toHaveText('CapitalOS');
    const colors = await name.evaluate((h1) => {
      const root = getComputedStyle(document.documentElement), probe = document.createElement('span');
      document.body.append(probe);
      const color = (/** @type {string} */ token) => { probe.style.color = root.getPropertyValue(token); return getComputedStyle(probe).color; };
      const out = { capital: getComputedStyle(h1).color, os: getComputedStyle(/** @type {Element} */ (h1.querySelector('span'))).color, text: color('--text'), accent: color('--brand') };
      probe.remove();
      return out;
    });
    expect(colors.capital).toBe(colors.text);
    expect(colors.os).toBe(colors.accent);

    const links = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="apple-touch-startup-image"]').evaluateAll((all) => all.map((l) => l.getAttribute('href') ?? ''));
    expect(links).toHaveLength(7);
    for (const href of links) expect((await request.get(href)).headers()['content-type'], href).toBe('image/png');

    await page.goto('./?demo=1');
    await expect(page.getByRole('heading', { level: 1, name: 'CapitalOS' })).toBeVisible();
  });
});

test.describe('install', () => {
  test('the page carries the manifest, the worker controls it, and every address works under /portfolio-app/', async ({ page, request }) => {
    test.skip(!hasWorker(), 'Needs the service worker, which Playwright supports in Chromium only.');
    await page.goto('./?demo=1');
    await workerReady(page);
    const manifest = await (await request.get(await page.locator('link[rel="manifest"]').getAttribute('href') ?? '')).json();
    expect(manifest).toMatchObject({ name: 'CapitalOS', short_name: 'CapitalOS', display: 'standalone', start_url: './', scope: './', theme_color: '#0A0D13', background_color: '#0A0D13' });
    for (const icon of manifest.icons) expect((await request.get(icon.src)).headers()['content-type']).toBe('image/png');
    expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`http://${SITE_HOST}/portfolio-app/sw.js`);
    expect(await page.evaluate(async () => (await caches.keys()).every((k) => /^capitalos-[0-9a-f]{12}$/.test(k)))).toBe(true);
    // the probe keeps its own address and its own worker
    expect((await request.get('probe/')).status()).toBe(200);
  });

  test('on an iPhone in Safari the Home Screen steps open once, and again when asked for', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL, viewport: { width: 393, height: 852 }, serviceWorkers: hasWorker() ? 'allow' : 'block',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
    });
    const page = await context.newPage();
    await page.goto('./?demo=1');
    const steps = page.getByRole('status').filter({ hasText: 'Add to Home Screen' });
    await expect(steps).toBeVisible({ timeout: 8000 });
    await expect(steps).toContainText('Open CapitalOS from the Home Screen and set it up there.');
    await steps.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Leave the Demo' }).click();
    await expect(page.locator('[data-install-first]')).toContainText('add CapitalOS to the Home Screen first');
    await page.goto('./?demo=1');
    await page.waitForTimeout(4000);
    await expect(page.locator('.install')).toHaveCount(0);
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('button', { name: 'Add to Home Screen' }).click();
    await expect(page.getByRole('dialog', { name: 'Add to Home Screen' })).toBeVisible();
    await context.close();
  });
});

test.describe('hardening', () => {
  // Another site can show the app in a frame: GitHub Pages cannot send the header that forbids it.
  test('inside a frame on another page the app shows nothing and starts nothing', async ({ page }) => {
    await page.goto('/frame.html');
    const frame = page.frameLocator('#framed');
    await expect(frame.locator('html')).toHaveText('', { timeout: 10000 });
    await expect(frame.locator('[data-screen], button, input, h1')).toHaveCount(0);
    const inside = page.frames().find((f) => f.url().endsWith('/portfolio-app/'));
    expect(await inside?.evaluate(async () => ({ databases: (await indexedDB.databases()).length, workers: (await navigator.serviceWorker?.getRegistrations?.() ?? []).length }))).toEqual({ databases: 0, workers: 0 });
    // opened on its own, the same address is the app
    await page.goto('./');
    await expect(page.locator('[data-screen="setup"]')).toBeVisible();
  });

  test('the fields that take the passphrase and the token keep the keyboard from learning or changing them', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Use a Passphrase' }).click();
    const off = { autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', autocomplete: 'off' };
    const attrs = (/** @type {import('@playwright/test').Locator} */ field) => field.evaluate((el) => Object.fromEntries(['autocorrect', 'autocapitalize', 'spellcheck', 'autocomplete'].map((n) => [n, el.getAttribute(n)])));
    expect(await attrs(page.getByLabel('Passphrase'))).toEqual(off);
    const words = (await page.locator('[data-passphrase]').innerText()).trim();
    await page.getByLabel('Passphrase').fill(words);
    await page.getByRole('button', { name: 'Continue' }).click();
    expect(await attrs(page.getByLabel('Token'))).toEqual(off);
    await page.reload();
    expect(await attrs(page.getByLabel('Passphrase'))).toEqual(off);
    await expect(page.getByLabel('Passphrase')).toHaveAttribute('type', 'password');
  });

  test('while the page is hidden the screen is covered, and shown again on return', async ({ page }) => {
    await setUp(page);
    await expect(page.locator('[data-cover]')).toHaveCount(0);
    await setHidden(page, true);
    await expect(page.locator('[data-cover]')).toBeVisible();
    await expect(fact(page, 'value')).toBeHidden();
    await expect(page.getByText(VALUE)).toBeHidden();
    await setHidden(page, false);
    await expect(page.locator('[data-cover]')).toHaveCount(0);
    await expect(fact(page, 'value')).toHaveText(VALUE);
  });

  test('after five minutes hidden the cover gives way to the unlock screen, never to the data', async ({ page }) => {
    const words = await setUp(page);
    await setHidden(page, true);
    await page.clock.fastForward('05:00');
    await expect(page.locator('[data-cover]')).toBeVisible();
    await setHidden(page, false);
    await expect(page.locator('[data-cover]')).toHaveCount(0);
    await expect(unlockScreen(page)).toBeVisible();
    await expect(page.getByText(VALUE)).toHaveCount(0);
    await unlock(page, words);
    await expect(fact(page, 'value')).toHaveText(VALUE);
  });

  test('the setup screens are covered too while the page is hidden: the five words are on one of them', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Use a Passphrase' }).click();
    await expect(page.locator('[data-passphrase]')).toBeVisible();
    await setHidden(page, true);
    await expect(page.locator('[data-passphrase]')).toBeHidden();
    await setHidden(page, false);
    await expect(page.locator('[data-passphrase]')).toBeVisible();
  });
});

test.describe('the tests themselves', () => {
  // This test must fail, and passes only because it does: its one request to api.github.com is answered by
  // something other than the stand-in, as a request that slipped past it would be. Nothing leaves this PC.
  test('a request to api.github.com that the stand-in did not answer fails the test', async ({ page, context }) => {
    test.fail();
    await context.route('https://api.github.com/zen', (route) => route.fulfill({ status: 200, body: 'not the stand-in', headers: { 'access-control-allow-origin': '*' } }));
    await page.goto('./?demo=1');
    await expect(page.locator('[data-demo]')).toBeVisible();
    expect(await page.evaluate(async () => (await fetch('https://api.github.com/zen')).text())).toBe('not the stand-in');
  });
});
