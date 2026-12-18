// Prices on screen (B, 16 Dec 2026): a price line on every fund card, a price chart on each fund's own page (18 Dec
// 2026: a full page, in place of the sheet), and an S&P 500 card. The demo's made-up prices; the live price comes from a stand-in for Google.
import { test, expect, setUp, demo, NOW } from './helpers.js';
import { usd, percent, dayShort } from '../app/js/format.js';
import { rangeRows, purchaseMarks } from '../app/js/prices.js';
import { fundRanges, yearRange } from '../app/js/figures.js';
import { liveFigures, compute, HOLIDAYS } from '../app/js/model.js';
import { parseLive } from '../app/js/live.js';

/** @typedef {import('@playwright/test').Page} Page */
const SHEET = 'https://docs.google.com/spreadsheets/d/e/2PACX-madeUpSheet_123/pub?gid=0&single=true&output=csv';
const funds = /** @type {Record<string, Array<[string, number, number, string]>>} */ (demo.prices.funds);

test.describe('prices on screen', () => {
  // a live price's time is shown on the phone's own clock (17 Dec 2026): read as a phone in Muscat would
  test.use({ timezoneId: 'Asia/Muscat' });

  test('every fund card on Portfolio shows its last close and its change from the close before', async ({ page }) => {
    await page.goto('./?demo=1#portfolio');
    for (const p of demo.plan) {
      const rows = funds[p.ticker], last = rows.at(-1), prev = rows.at(-2);
      const want = `${usd(last[2])} · ${percent((last[2] / prev[2] - 1) * 100)} on ${dayShort(last[0])}`;
      await expect(page.locator(`[data-holding="${p.ticker}"] [data-price]`)).toHaveText(want);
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

  test('the S&P 500 has a card on Portfolio, with how far it is below its record, and its own chart', async ({ page }) => {
    await page.goto('./?demo=1#portfolio');
    const card = page.locator('[data-market="spx"]');
    const series = demo.prices.spx.series, last = series.at(-1)[2];
    await expect(card).toContainText('S&P 500');
    await expect(card).toContainText(usd(last));
    await expect(card).toContainText(`${Math.abs((last / demo.prices.spx.record - 1) * 100).toFixed(1)}% below its record`);
    await card.getByRole('button').click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.locator('[data-price-chart] svg path.chart-line')).toHaveCount(1);
    // each range: the line keeps its own shape, and the dates, the range's figures and the rows under them stand one
    // under the other (B, 18 Dec 2026: a rule for a fund's page had stretched the line over them)
    for (const range of ['1M', '3M', '1Y']) {
      await sheet.getByRole('button', { name: range, exact: true }).click();
      const line = /** @type {{ y: number, width: number, height: number }} */ (await sheet.locator('[data-price-chart] svg').boundingBox());
      expect(Math.abs(line.height - (line.width * 150) / 353), range).toBeLessThan(1);
      const span = /** @type {{ y: number, height: number }} */ (await sheet.locator('.chart-span').boundingBox());
      const trio = /** @type {{ y: number, height: number }} */ (await sheet.locator('.trio').boundingBox());
      const rows = /** @type {{ y: number }} */ (await sheet.locator('.fact').first().boundingBox());
      expect(span.y, range).toBeGreaterThanOrEqual(line.y + line.height);
      expect(trio.y, range).toBeGreaterThanOrEqual(span.y + span.height);
      expect(rows.y, range).toBeGreaterThanOrEqual(trio.y + trio.height);
    }
    // the year's span crosses a year, so both dates carry theirs
    await expect(sheet.locator('.chart-span span').first()).toHaveText(/^\d\d [A-Z][a-z]{2} \d{4}$/);
    await expect(sheet.locator('.chart-span span').last()).toHaveText(/^\d\d [A-Z][a-z]{2} \d{4}$/);
  });

  test('with live prices set, a fund card shows the live price and the time it traded', async ({ page, github }) => {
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
    await expect(page.locator(`[data-holding="${first}"] [data-price]`)).toHaveText(`Live ${usd(Number((close * 1.01).toFixed(2)))} · ${percent((Number((close * 1.01).toFixed(2)) / close - 1) * 100)} today · 12:55`);   // 08:55 London on the phone's clock
    void NOW;
  });
});
