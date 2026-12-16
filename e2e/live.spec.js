// The live price panel (B, 16 Dec 2026): TradingView's own quotes panel, in a frame on Today and in the Orders sheet.
// A stand-in answers for TradingView's address, so no request leaves the test; the panel's address is checked as built.
import { test, expect, setUp } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute } from '../app/js/model.js';

/** @typedef {import('@playwright/test').Page} Page */
const BUY_DAY = '2027-02-02T09:00:00Z';
/** The funds a panel lists, read from its address. @param {string | null} src */
const listed = (src) => JSON.parse(decodeURIComponent(new URL(String(src)).hash.slice(1))).symbolsGroups[0].symbols.map((/** @type {any} */ s) => s.name);

test.describe('live prices', () => {
  test('Today shows TradingView\'s panel for every fund in the plan and the S&P 500, in a closed-off frame', async ({ page }) => {
    await setUp(page);
    const frame = page.locator('[data-live="today"] iframe');
    await expect(frame).toHaveCount(1);
    await expect(frame).toHaveAttribute('title', 'Live prices from TradingView');
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'no-referrer');   // the page sends the panel no address of its own
    await expect(frame).toHaveAttribute('sandbox', /allow-scripts/);
    const plan = demoFiles(BUY_DAY).plan.map((/** @type {any} */ p) => `LSE:${p.ticker}`);
    expect(listed(await frame.getAttribute('src'))).toEqual([...plan, 'SP:SPX']);
    await expect(page.locator('[data-live="today"]')).toContainText('TradingView, may be delayed');
  });

  test('the Orders sheet shows the panel for this month\'s order funds alone, above the tickets', async ({ page, github }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    const files = demoFiles(BUY_DAY);
    for (const [name, path] of [['prices', 'data/prices.json'], ['status', 'data/status.json'], ['buys', 'data/buys.json']]) github.setFile(path, files[name]);
    await setUp(page);
    const orders = compute(files, files.buys, BUY_DAY).result.buy_plan;
    expect(orders.length).toBeGreaterThan(0);
    await page.getByRole('button', { name: 'See Orders' }).click();
    const frame = page.getByRole('dialog').locator('[data-live="orders"] iframe');
    await expect(frame).toHaveCount(1);
    expect(listed(await frame.getAttribute('src'))).toEqual(orders.map((o) => `LSE:${o.ticker}`));
    // the panel comes before the first ticket
    const order = await page.getByRole('dialog').evaluate((d) => {
      const panel = d.querySelector('[data-live="orders"]'), first = d.querySelector('.tickets');
      return panel && first ? panel.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING : 0;
    });
    expect(order).toBeTruthy();
  });

  test('the demo shows no panel and asks TradingView for nothing: its funds are made up', async ({ page, seen }) => {
    await page.goto('./?demo=1');
    await expect(page.locator('[data-view="today"]')).toBeVisible();
    await expect(page.locator('[data-live]')).toHaveCount(0);
    expect([...seen.hosts]).not.toContain('www.tradingview-widget.com');
  });
});
