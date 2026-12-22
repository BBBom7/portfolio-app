// Prices on screen (B, 16 Dec 2026): a price line on every fund card, a price chart on each fund's own page (18 Dec
// 2026: a full page, in place of the sheet), and an S&P 500 card. The demo's made-up prices; the live price comes from a stand-in for Google.
import { test, expect, setUp, demo, NOW } from './helpers.js';
import { usd, percent, dayShort, shares } from '../app/js/format.js';
import { rangeRows, purchaseMarks, seriesGaps as gaps } from '../app/js/prices.js';
import { fundRanges, yearRange } from '../app/js/figures.js';
import { liveFigures, compute, HOLIDAYS } from '../app/js/model.js';
import { parseLive } from '../app/js/live.js';

/** @typedef {import('@playwright/test').Page} Page */
const SHEET = 'https://docs.google.com/spreadsheets/d/e/2PACX-madeUpSheet_123/pub?gid=0&single=true&output=csv';
const funds = /** @type {Record<string, Array<[string, number, number, string]>>} */ (demo.prices.funds);

test.describe('prices on screen', () => {
  // a live price's time is shown on the phone's own clock (17 Dec 2026): read as a phone in Muscat would
  test.use({ timezoneId: 'Asia/Muscat' });

  // On each fund's card from draft G (18 Dec 2026) until the cards became two lines (B, 22 Dec 2026): its own page has them
  test('every fund\'s page shows its shares, the last close, and its change from the close before', async ({ page }) => {
    await page.goto('./?demo=1');
    const positions = compute(demo, demo.buys, NOW).result.positions;
    for (const p of demo.plan) {
      const rows = funds[p.ticker], last = rows.at(-1), prev = rows.at(-2), held = /** @type {any} */ (positions.find((x) => x.ticker === p.ticker)).shares;
      await page.evaluate((t) => { location.hash = `#fund/${t}`; }, p.ticker);
      const view = page.locator(`[data-view="fund"][data-fund="${p.ticker}"]`), change = (last[2] / prev[2] - 1) * 100;
      if (held > 0) await expect(view.locator('[data-fact="fund-shares"]')).toHaveText(shares(held));
      await expect(view.locator('[data-fund-price]')).toHaveText(usd(last[2]));
      await expect(view.locator('[data-fund-change]')).toContainText(`(${Math.abs(change) < 0.05 ? '0.0%' : percent(change)}) on ${dayShort(last[0])}`);
    }
  });

  test('a fund\'s card opens its own page, on its price chart: a chip for each range, its purchases marked, its average cost drawn', async ({ page }) => {
    await page.goto('./?demo=1#portfolio');
    const ticker = 'DEMA';
    await page.locator(`[data-holding="${ticker}"] .fund-button`).click();
    const view = page.locator(`[data-view="fund"][data-fund="${ticker}"]`);
    const chart = view.locator('[data-fund-chart]');
    await expect(chart.locator('svg path.price-stroke')).toHaveCount(1);
    const offered = fundRanges(funds[ticker], HOLIDAYS);
    await expect(chart.getByRole('button')).toHaveText(offered.map((r) => r.name));
    await expect(chart.getByRole('button', { name: '3M' })).toHaveAttribute('aria-pressed', 'true');
    const marks = (/** @type {number} */ days) => purchaseMarks(rangeRows(funds[ticker], days), demo.buys, ticker).length;
    await expect(chart.locator('[data-purchase-dot]')).toHaveCount(marks(92));
    await expect(chart.locator('[data-average-cost]')).toHaveCount(1);
    await chart.getByRole('button', { name: '1Y' }).click();
    await expect(chart.getByRole('button', { name: '1Y' })).toHaveAttribute('aria-pressed', 'true');
    await expect(chart.getByRole('button', { name: '3M' })).toHaveAttribute('aria-pressed', 'false');
    await expect(chart.locator('svg.price-line')).toHaveAttribute('aria-label', new RegExp(` on ${dayShort(rangeRows(funds[ticker], 366)[0][0])} to `));
    await chart.getByRole('button', { name: '1M' }).click();
    await expect(chart.locator('[data-purchase-dot]')).toHaveCount(marks(31));
    // the price, and the year's range under "Key figures"
    await expect(view.locator('[data-fund-price]')).toHaveText(usd(funds[ticker].at(-1)[2]));
    const year = /** @type {NonNullable<ReturnType<typeof yearRange>>} */ (yearRange(funds[ticker]));
    await expect(view.locator('[data-fact="fund-year"] [data-low]')).toHaveText(usd(year.low));
    await expect(view.locator('[data-fact="fund-year"] [data-high]')).toHaveText(usd(year.high));
  });

  test('a fund\'s page says the same one- and three-month change as Dips and the engine do (rule 9, 17 Dec 2026)', async ({ page }) => {
    await page.goto('./?demo=1#portfolio');
    const positions = compute(demo, demo.buys, NOW).result.positions;
    for (const p of demo.plan) {
      await page.evaluate((t) => { location.hash = `#fund/${t}`; }, p.ticker);
      const view = page.locator(`[data-view="fund"][data-fund="${p.ticker}"]`);
      await expect(view).toBeVisible();
      const position = /** @type {any} */ (positions.find((x) => x.ticker === p.ticker));
      // the engine's own one- and three-month change, as the fund's sheet and Dips showed them
      const shown = (/** @type {number} */ n) => (Math.abs(n) < 0.05 ? '0.0%' : percent(n));
      await expect(view.locator('[data-fact="perf-1M"] b')).toHaveText(shown(position.month));
      await expect(view.locator('[data-fact="perf-3M"] b')).toHaveText(shown(position.quarter));
    }
  });

  // Its sheet in the look of a fund's page (B, 18 Dec 2026): the same line, chips and plates, and the range's figures under it.
  test('the S&P 500 has a row on Portfolio, with how far it is below its record, and its own chart', async ({ page }) => {
    await page.goto('./?demo=1#portfolio');
    const card = page.locator('[data-market="spx"]');
    const series = demo.prices.spx.series, last = series.at(-1)[2];
    await expect(card).toContainText('S&P 500');
    await expect(card).toContainText(usd(last));
    await expect(card).toContainText(`${Math.abs((last / demo.prices.spx.record - 1) * 100).toFixed(1)}% below its record`);
    await card.getByRole('button').click();
    const sheet = page.getByRole('dialog'), chart = sheet.locator('[data-price-chart]');
    await expect(chart.locator('svg path.price-stroke')).toHaveCount(1);
    await expect(chart.locator('[data-plate="high"]')).toBeVisible();
    // a chip for each range the record is long enough for, as on a fund's page; each range's change is rule 9's, and the
    // line, the range's figures and the rows under them stand one under the other
    const offered = fundRanges(series, gaps(series));
    await expect(chart.getByRole('button')).toHaveText(offered.map((r) => r.name));
    await expect(chart.getByRole('button', { name: '3M', exact: true })).toHaveAttribute('aria-pressed', 'true');
    for (const r of offered) {
      await chart.getByRole('button', { name: r.name, exact: true }).click();
      await expect(chart.locator('[data-range-change]')).toHaveText(percent(r.change));
      await expect(chart.locator('.trio dt').first()).toHaveText(`${r.name} high`);
      const plot = /** @type {{ y: number, height: number }} */ (await chart.locator('.price-plot').boundingBox());
      const trio = /** @type {{ y: number, height: number }} */ (await chart.locator('.trio').boundingBox());
      const rows = /** @type {{ y: number }} */ (await sheet.locator('.fact').first().boundingBox());
      expect(trio.y, r.name).toBeGreaterThanOrEqual(plot.y + plot.height);
      expect(rows.y, r.name).toBeGreaterThanOrEqual(trio.y + trio.height);
    }
  });

  test('with live prices set, a fund\'s card is worth its shares at the live price, and its page shows that price and its move today', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    const first = demo.plan[0].ticker, close = funds[first].at(-1)[2];
    const body = `Ticker,Price,Currency,Updated\n${first},${(close * 1.01).toFixed(2)},USD,2/10/2027 8:55:00`;
    await page.context().route('https://docs.google.com/**', (route) => route.fulfill({
      status: 200, headers: { 'content-type': 'text/csv', 'access-control-allow-origin': '*' }, body,
    }));
    await page.context().route('https://*.googleusercontent.com/**', (route) => route.abort());
    // the live price counts once it is read, so the value is the live one (17 Dec 2026)
    await setUp(page, undefined, usd(liveFigures(demo, demo.buys, parseLive(body).prices).value, 0));
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Portfolio' }).click();
    // the card's value is at the live price; when it traded is in the value's label (B, 18 Dec 2026, draft G)
    const live = Number((close * 1.01).toFixed(2)), held = /** @type {any} */ (compute(demo, demo.buys, NOW).result.positions.find((x) => x.ticker === first)).shares;
    await expect(page.locator(`[data-holding="${first}"] [data-value]`)).toHaveText(usd(held * live));
    await expect(page.locator('[data-view="portfolio"] [data-stamp]')).toHaveText('Portfolio value, live at 12:55');   // 08:55 London on the phone's clock
    await page.locator(`[data-holding="${first}"] .fund-button`).click();
    await expect(page.locator('[data-fund-price]')).toHaveText(usd(live));
    await expect(page.locator('[data-fund-change]')).toContainText(`(${percent((live / close - 1) * 100)}) today`);
    void NOW;
  });
});
