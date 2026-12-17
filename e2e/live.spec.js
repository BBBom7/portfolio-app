// Live prices (B, 16 Dec 2026) from the owner's published Google Sheet. A stand-in answers for Google, so no request
// leaves the test. Made-up funds and prices.
import { test, expect, setUp, demo } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute } from '../app/js/model.js';

/** @typedef {import('@playwright/test').Page} Page */
const SHEET = 'https://docs.google.com/spreadsheets/d/e/2PACX-madeUpSheet_123/pub?gid=0&single=true&output=csv';
const BUY_DAY = '2027-02-02T09:00:00Z';
/** The last stored close of a demo fund. @param {Record<string, any>} files @param {string} t @returns {number} */
const close = (files, t) => files.prices.funds[t].at(-1)[2];

/**
 * Google, as the app sees it. The real address answers with a redirect to googleusercontent.com, which the page's policy
 * allows (checked against Google on 16 Dec 2026); a test browser does not route a redirect's second request, so the
 * stand-in answers with the file at once, and any request to googleusercontent.com is stopped.
 * @param {Page} page
 * @param {string | (() => { status: number, body: string })} answer
 */
async function google(page, answer) {
  /** @type {string[]} */
  const asked = [];
  await page.context().route('https://docs.google.com/**', (route) => {
    asked.push(route.request().url());
    const a = typeof answer === 'string' ? { status: 200, body: answer } : answer();
    return route.fulfill({ status: a.status, body: a.body, headers: { 'content-type': 'text/csv; charset=utf-8', 'access-control-allow-origin': '*' } });
  });
  await page.context().route('https://*.googleusercontent.com/**', (route) => route.abort());
  return asked;
}

/** A sheet with every demo fund a cent above its last close, traded at 08:55 London, and the S&P 500. @param {Record<string, any>} files */
const sheet = (files, date = '2/10/2027') => [
  'Ticker,Price,Currency,Updated',
  ...files.plan.map((/** @type {any} */ p) => `${p.ticker},${(close(files, p.ticker) + 0.01).toFixed(2)},USD,${date} 8:55:00`),
  'SPX,6012.34,USD,2/9/2027 16:34:59',
].join('\n');

test.describe('live prices', () => {
  // Live times are shown on the phone's own clock (17 Dec 2026), so these tests read them as a phone in Muscat would,
  // whatever the machine's own zone (GitHub's runners are on UTC).
  test.use({ timezoneId: 'Asia/Muscat' });

  test('Today lists each fund\'s live price beside its last close, with the time it traded, once the sheet is set', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    const asked = await google(page, sheet(demo));
    await setUp(page);
    const block = page.locator('[data-live="today"]');
    await expect(block).toBeVisible();
    await expect(block.locator('h3')).toHaveText('Live prices');
    const first = demo.plan[0].ticker;
    const row = block.locator(`[data-live-row="${first}"]`);
    await expect(row).toContainText(`$${(close(demo, first) + 0.01).toFixed(2)}`);
    await expect(row).toContainText('12:55');   // 08:55 in London is 12:55 in Muscat
    // 16:34 on 9 Feb in New York is 01:34 on 10 Feb in Muscat, the phone's today: the time alone
    await expect(block.locator('[data-live-row="SPX"]')).toContainText('01:34');
    await expect(block).toContainText('Your Google Sheets prices, delayed up to 20 minutes.');
    expect(asked.length).toBeGreaterThan(0);
  });

  test('an order ticket offers its fund\'s live price, and one tap puts it in as IBKR\'s price', async ({ page, github }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    const files = demoFiles(BUY_DAY);
    for (const [name, path] of [['prices', 'data/prices.json'], ['status', 'data/status.json'], ['buys', 'data/buys.json']]) github.setFile(path, files[name]);
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    await google(page, sheet(files, '2/2/2027'));
    await setUp(page);
    const order = compute(files, files.buys, BUY_DAY).result.buy_plan[0];
    await expect(page.locator('[data-live="today"]')).toBeVisible();
    await page.getByRole('button', { name: 'See Orders' }).click();
    const ticket = page.getByRole('dialog').locator(`[data-ticket="${order.ticker}"]`);
    const live = (close(files, order.ticker) + 0.01).toFixed(2);
    await expect(ticket.locator('[data-live-price]')).toHaveText(`Live price $${live} at 12:55`);   // 08:55 London on the phone's clock
    await ticket.getByRole('button', { name: `Use live price for ${order.ticker}` }).click();
    await expect(ticket.getByLabel(/IBKR’s price now/)).toHaveValue(live);
    await expect(ticket.locator('[data-copy="limit"] [data-value]')).toHaveText(live);
  });

  test('without a sheet set, nothing is asked of Google and no block is shown', async ({ page, seen }) => {
    await setUp(page);
    await expect(page.locator('[data-view="today"]')).toBeVisible();
    await expect(page.locator('[data-live]')).toHaveCount(0);
    expect([...seen.hosts]).not.toContain('docs.google.com');
  });

  test('a sheet that cannot be read says so in one quiet line, and a row in pence is never shown as dollars', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    const first = demo.plan[0].ticker;
    let fail = true;
    await google(page, () => (fail ? { status: 500, body: '' } : { status: 200, body: `Ticker,Price,Currency,Updated\n${first},8800,GBX,2/10/2027 8:55:00` }));
    await setUp(page);
    await expect(page.locator('[data-live="today"]')).toContainText('Live prices could not be read just now.');
    fail = false;
    await page.clock.fastForward(3 * 60 * 1000);
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('link', { name: 'Today' }).click();
    await expect(page.locator('[data-live="today"]')).toContainText('Live prices could not be read just now.');
    await expect(page.locator(`[data-live-row="${first}"]`)).toHaveCount(0);
  });

  test('the demo has no sheet and asks Google for nothing', async ({ page, seen }) => {
    await page.goto('./?demo=1');
    await expect(page.locator('[data-view="today"]')).toBeVisible();
    await expect(page.locator('[data-live]')).toHaveCount(0);
    expect([...seen.hosts]).not.toContain('docs.google.com');
  });
});
