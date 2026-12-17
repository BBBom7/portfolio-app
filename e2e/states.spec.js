// The screens before there is much to show: an empty workspace (nothing owned, nothing bought) and a sparse one
// (the first weeks: one purchase). Every screen must still say something true, with no broken figure, at the
// narrowest phone width.
import { test, expect, app, choosePassphrase, enterToken, demo, TOKEN } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */

const tab = (/** @type {Page} */ page, /** @type {string} */ name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const SCREENS = [['Today', 'today'], ['Portfolio', 'portfolio'], ['Dips', 'dips'], ['Activity', 'activity'], ['Info', 'info']];
const BROKEN = /NaN|undefined|Infinity|\bnull\b|Not available|\[object/;

/** @param {Page} page @param {string} state */
async function walk(page, state) {
  for (const [name, view] of SCREENS) {
    await tab(page, name).click();
    const screen = page.locator(`[data-view="${view}"]`);
    await expect(screen).toBeVisible();
    expect(await page.locator('.shell').innerText(), `${state}, ${name}`).not.toMatch(BROKEN);
    // and in what each figure opens
    const figures = screen.locator('.figure-button, .fund-button, .family-head, .family-tile, .chart-button');
    for (let i = 0, n = await figures.count(); i < n; i++) {
      await figures.nth(i).click();
      expect(await page.getByRole('dialog').innerText(), `${state}, ${name}, figure ${i + 1}`).not.toMatch(BROKEN);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    // nothing runs off the side of the narrowest phone
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${state}, ${name}: wider than the screen`).toBeLessThanOrEqual(0);
  }
}

/** @param {Page} page */
async function openApp(page) {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('./');
  await choosePassphrase(page);
  await enterToken(page, TOKEN);
  await expect(app(page)).toBeVisible();
  await expect(page.locator('[data-fact="value"]')).toBeVisible();
}

test.describe('before there is much to show', () => {
  test('an empty workspace: nothing owned and nothing bought', async ({ page, github }) => {
    github.setFile('data/holdings.json', demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })));
    github.setFile('data/buys.json', []);
    await openApp(page);
    await expect(page.locator('[data-fact="state"]')).toHaveText('Buy now');
    await expect(page.locator('.decision-detail')).toContainText('First purchase.');
    await expect(page.locator('[data-fact="value"]')).toHaveText('$0');
    await expect(page.locator('[data-tile]')).toHaveCount(0);       // nothing owned: no tile says a move or a gain
    await expect(page.locator('.mix-block')).toHaveCount(0);        // nothing bought: no mix to show
    await walk(page, 'empty');
    // a dip in an empty portfolio suggests nothing, and says why in true words
    await tab(page, 'Dips').click();
    await expect(page.locator('[data-dip] [data-extra]').first()).toHaveText('None: nothing is owned yet');
    await expect(page.locator('[data-dip]').first()).not.toContainText('$0');
    await tab(page, 'Portfolio').click();
    await expect(page.locator('.value-line')).toHaveCount(0);       // no line without a purchase
    await expect(page.locator('[data-holding]')).toHaveCount(demo.plan.length);
    await expect(page.locator('[data-holding]').first()).toContainText('Not bought yet');
    await tab(page, 'Activity').click();
    await expect(page.locator('[data-purchase]')).toHaveCount(0);
    await expect(page.locator('[data-month]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Add Purchase' })).toBeVisible();
  });

  test('a sparse workspace: one purchase, made this month', async ({ page, github }) => {
    github.setFile('data/holdings.json', demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })));
    github.setFile('data/buys.json', [{ id: 'sparsepurchase000001', date: '2027-02-03', ticker: 'DEMA', shares: 3, price: 93.1, fee: 2, how: 'filled' }]);
    await openApp(page);
    await walk(page, 'sparse');
    // one fund bought: its family is the whole of the mix now, the others at nothing, each still a tile
    await tab(page, 'Today').click();
    await expect(page.locator('.mix-bar[data-mix="weight"] .mix-part')).toHaveCount(1);
    await expect(page.locator('.family-tile')).toHaveCount(3);
    await expect(page.locator('.family-tile .family-weight')).toHaveText(['100.0%', '0.0%', '0.0%']);
    await tab(page, 'Portfolio').click();
    await expect(page.locator('[data-holding="DEMA"]')).toContainText('3 shares');
    await tab(page, 'Activity').click();
    await expect(page.locator('[data-purchase]')).toHaveCount(1);
    await expect(page.locator('[data-fact="month-2027-02"]')).toHaveText('$281.30');
    // five days with a price since the purchase (3 to 9 Feb): the value line is drawn
    await tab(page, 'Portfolio').click();
    await expect(page.locator('.value-line')).toHaveCount(1);
  });

  test('the first days: with fewer than five days of prices since the first purchase, the value line waits', async ({ page, github }) => {
    github.setFile('data/holdings.json', demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })));
    github.setFile('data/buys.json', [{ id: 'firstdayspurchase001', date: '2027-02-08', ticker: 'DEMA', shares: 30, price: 95.5, fee: 2, how: 'filled' }]);
    await openApp(page);
    await walk(page, 'first days');
    await tab(page, 'Portfolio').click();
    await expect(page.locator('.value-card [data-fact="gain"]')).toBeVisible();
    await expect(page.locator('.value-line')).toHaveCount(0);
    await expect(page.locator('.value-card')).not.toContainText('Value since the first purchase');
  });

  test('the first days on Today: once the month is done, its short line waits for five days of prices too', async ({ page, github }) => {
    // found 13 Dec 2026: two days of prices drew a line on Today alone, where Portfolio's waits
    github.setFile('data/holdings.json', demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })));
    github.setFile('data/buys.json', [{ id: 'firstdayspurchase002', date: '2027-02-05', ticker: 'DEMA', shares: 30, price: 95.5, fee: 2, how: 'filled' }]);
    await openApp(page);
    await page.getByRole('button', { name: 'See Orders' }).click();   // the line shows only once the month is done
    await page.getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('[data-fact="state"]')).toHaveText(/^Buy on /);
    await expect(page.locator('.value-block .t-hero')).not.toHaveClass(/compact/);   // Today drawn again, done
    await expect(page.locator('.dips-block .dip-card').first()).toBeVisible();
    await expect(page.locator('.value-block .sparkline')).toHaveCount(0);
  });

  test('the demo, the sample workspace, at the narrowest width', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('./?demo=1');
    await walk(page, 'sample');
  });
});
