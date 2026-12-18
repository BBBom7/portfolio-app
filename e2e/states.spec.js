// The screens before there is much to show: an empty workspace (nothing owned, nothing bought) and a sparse one
// (the first weeks: one purchase). Every screen must still say something true, with no broken figure, at the
// narrowest phone width.
import { test, expect, app, openOrders, choosePassphrase, enterToken, demo, TOKEN } from './helpers.js';

/** @typedef {import('@playwright/test').Page} Page */

const tab = (/** @type {Page} */ page, /** @type {string} */ name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const SCREENS = [['Today', 'today'], ['Portfolio', 'portfolio'], ['Dips', 'dips'], ['Activity', 'activity'], ['Info', 'info']];
const BROKEN = /NaN|undefined|Infinity|\bnull\b|Not available|\[object/;

/** @param {Page} page @param {string} state */
async function walk(page, state) {
  test.setTimeout(90_000);   // it opens and closes every sheet of five screens and two fund pages
  for (const [name, view] of SCREENS) {
    await tab(page, name).click();
    const screen = page.locator(`[data-view="${view}"]`);
    await expect(screen).toBeVisible();
    expect(await page.locator('.shell').innerText(), `${state}, ${name}`).not.toMatch(BROKEN);
    // and in what each figure opens
    const figures = screen.locator('.figure-button, .family-head, .chart-button');
    for (let i = 0, n = await figures.count(); i < n; i++) {
      await figures.nth(i).click();
      expect(await page.getByRole('dialog').innerText(), `${state}, ${name}, figure ${i + 1}`).not.toMatch(BROKEN);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    // nothing runs off the side of the narrowest phone
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${state}, ${name}: wider than the screen`).toBeLessThanOrEqual(0);
  }
  // and a fund's own page (18 Dec 2026), for the first fund of the plan and the last, held or not: the same checks.
  // Its yearly cost opens the fund's details.
  for (const { ticker } of [demo.plan[0], demo.plan[demo.plan.length - 1]]) {
    await page.evaluate((t) => { location.hash = `#fund/${t}`; }, ticker);
    const screen = page.locator(`[data-view="fund"][data-fund="${ticker}"]`);
    await expect(screen).toBeVisible();
    expect(await page.locator('.shell').innerText(), `${state}, ${ticker}`).not.toMatch(BROKEN);
    const figures = screen.locator('.figure-button:not([data-fact="fund-cost"])');
    for (let i = 0, n = await figures.count(); i < n; i++) {
      await figures.nth(i).click();
      expect(await page.getByRole('dialog').innerText(), `${state}, ${ticker}, figure ${i + 1}`).not.toMatch(BROKEN);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${state}, ${ticker}: wider than the screen`).toBeLessThanOrEqual(0);
  }
  await page.evaluate(() => { location.hash = '#today'; });
  await expect(page.locator('[data-view="today"]')).toBeVisible();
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
    // The first-run screen of the redesign is a later phase's (Q5). Until then Today says what is true with nothing owned:
    // the value, and one row for the first purchase, which opens the orders as the notice does.
    await expect(page.locator('[data-fact="state"]')).toHaveText('Buy now');   // the 10th: the window has closed
    await expect(page.locator('[data-stamp]')).toHaveText('Portfolio value');
    await expect(page.locator('[data-fact="value"]')).toHaveText('$0');
    await expect(page.locator('[data-row="orders"] b')).toHaveText('Buy now');
    await expect(page.locator('[data-row="orders"] small')).toHaveText(/^First purchase\. \d+ orders, \$[\d,]+ with fees\.$/);
    // nothing owned: no gain, no move, no line, no column, and no mix to show
    await expect(page.locator('[data-fact="gain"], [data-fact="move-day"], [data-gain-chart], [data-col], [data-row="mix"], .pair')).toHaveCount(0);
    // one thing to do: the first purchase. The open dips suggest no extra while nothing is owned, so Today leaves them to their tab
    await expect(page.locator('.go-rows .row')).toHaveCount(1);
    await expect(page.locator('[data-row="dips"]')).toHaveCount(0);
    await expect(page.locator('.tab-dot')).toHaveCount(1);
    await page.locator('[data-row="orders"]').click();
    await expect(page.getByRole('dialog', { name: 'February orders' }).locator('[data-orders-line]')).toHaveText(/^First purchase\. Limit prices come from the 09 Feb 2027 close\.$/);
    await expect(page.getByRole('dialog').locator('[data-ticket]').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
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
    // one fund bought: one column, the gain on what was put in, and the mix row names the family furthest under its target
    await tab(page, 'Today').click();
    await expect(page.locator('[data-col]')).toHaveCount(1);
    await expect(page.locator('[data-col]')).toHaveAttribute('data-col', 'DEMA');
    await expect(page.locator('[data-col-amount]')).toHaveText(/^[+\u2212]\$\d+\.\d\d$/);   // a small gain keeps its cents
    await expect(page.locator('[data-fact="gain"]')).toHaveText(await page.locator('[data-col-amount]').innerText());   // one fund: its gain is the headline
    await expect(page.locator('[data-lead-line]')).toContainText('on $281 put in since 03 Feb 2027');
    await expect(page.locator('[data-row="mix"] small')).toHaveText(/ \$\d+ under target$/);
    // five days with a price since the purchase (3 to 9 Feb): the gain line is drawn, straight from close to close with a
    // dot on each before the last; a record that short offers no range
    await expect(page.locator('[data-gain-chart] svg.gain-line .gain-stroke')).toHaveCount(1);
    await expect(page.locator('[data-gain-chart] svg.gain-line .gain-dot')).toHaveCount(4);
    await expect(page.locator('[data-gain-chart] [data-gain-dates] .gain-day')).toHaveText(['03 Feb', '09 Feb']);
    await expect(page.locator('[data-gain-chart] .chip')).toHaveCount(0);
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

  test('the first days on Today: the gain line waits for five days of prices too, while a buy is due and once the month is done', async ({ page, github }) => {
    // found 13 Dec 2026: two days of prices drew a line on Today alone, where Portfolio's waits
    github.setFile('data/holdings.json', demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })));
    github.setFile('data/buys.json', [{ id: 'firstdayspurchase002', date: '2027-02-05', ticker: 'DEMA', shares: 30, price: 95.5, fee: 2, how: 'filled' }]);
    await openApp(page);
    // the headline, the value and the one column are there; the line is not
    await expect(page.locator('[data-fact="gain"]')).toBeVisible();
    await expect(page.locator('[data-col]')).toHaveCount(1);
    await expect(page.locator('[data-gain-chart]')).toHaveCount(0);
    await (await openOrders(page)).getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('[data-fact="state"]')).toHaveText(/^Next buy on /);
    await expect(page.locator('[data-gain-chart]')).toHaveCount(0);
    expect(await page.locator('[data-col]').count()).toBeGreaterThan(1);   // Today drawn again, with the funds just bought
  });

  test('the demo, the sample workspace, at the narrowest width', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('./?demo=1');
    await walk(page, 'sample');
  });
});
