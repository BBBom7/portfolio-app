// Live prices (B, 16 Dec 2026) from the owner's published Google Sheet. A stand-in answers for Google, so no request
// leaves the test. Made-up funds and prices.
import { test, expect, setUp, openOrders, unlock, demo, VALUE } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute, liveFigures } from '../app/js/model.js';
import { parseLive } from '../app/js/live.js';
import { feeParts } from '../app/js/figures.js';
import { usd, percent, weight } from '../app/js/format.js';

/** @typedef {import('@playwright/test').Page} Page */
const SHEET = 'https://docs.google.com/spreadsheets/d/e/2PACX-madeUpSheet_123/pub?gid=0&single=true&output=csv';
const BUY_DAY = '2027-02-02T09:00:00Z';
/** The last stored close of a demo fund. @param {Record<string, any>} files @param {string} t @returns {number} */
const close = (files, t) => files.prices.funds[t].at(-1)[2];
/**
 * The value Today shows once a sheet is read: the engine's live value, which is the closes' own when no row counts.
 * @param {Record<string, any>} files @param {string} text the sheet
 */
const liveValue = (files, text) => usd(liveFigures(files, files.buys, parseLive(text).prices).value, 0);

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
    await setUp(page, undefined, liveValue(demo, sheet(demo)));
    const block = page.locator('[data-live="today"]');
    await expect(block).toBeVisible();
    await expect(block.locator('h3')).toHaveText('Live prices');
    // the title sits at the card's top, with no blank band above it (H6, 17 Dec 2026)
    expect(await block.evaluate((el) => /** @type {HTMLElement} */ (el.querySelector('h3')).getBoundingClientRect().top - el.getBoundingClientRect().top)).toBeLessThanOrEqual(20);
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
    await setUp(page, undefined, liveValue(files, sheet(files, '2/2/2027')));
    const order = compute(files, files.buys, BUY_DAY).result.buy_plan[0];
    await expect(page.locator('[data-live="today"]')).toBeVisible();
    const ticket = (await openOrders(page)).locator(`[data-ticket="${order.ticker}"]`);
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
  // Live value (B, 17 Dec 2026, option C): the value, today's move and the gain overall follow the live prices that
  // traded after the last close, and the label over the headline says which prices they are. In the look of 18 Dec
  // 2026 the gain overall is the headline, and the value and the day's move are the two figures under it.
  /** An amount as the screen writes it. @param {number} n */
  const signed = (n) => `${n >= 0 ? '+' : '\u2212'}${usd(Math.abs(n))}`;

  test('with the sheet a cent above every close, the headline, the value, the day\'s move, the columns and the label are the engine\'s live value', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    const text = sheet(demo);
    await google(page, text);
    await setUp(page, undefined, liveValue(demo, text));
    const v = liveFigures(demo, demo.buys, parseLive(text).prices);
    expect(v.day).toBe('2027-02-10');
    const move = /** @type {NonNullable<typeof v.move>} */ (v.move);
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, live at 12:55');
    await expect(page.locator('[data-fact="gain"]')).toHaveText(signed(/** @type {number} */ (v.gain)));
    await expect(page.locator('[data-gain-pct]')).toHaveText(percent(v.gainPct));
    await expect(page.locator('[data-lead-line]')).toHaveText(`${percent(v.gainPct)} on ${usd(v.invested, 0)} put in since ${v.series.points[0].date.slice(8)} Nov 2026`);
    await expect(page.locator('[data-fact="value"]')).toHaveText(usd(v.value, 0));
    await expect(page.locator('[data-day-title]')).toHaveText('Today');
    await expect(page.locator('[data-fact="day-move"]')).toHaveText(signed(move.usd));
    // the amounts roll like the value (spec "Motion"): digits on strips, the plain words kept for screen readers
    await expect(page.locator('[data-day-amount] .roll-digit').first()).toBeAttached();
    await expect(page.locator('[data-hero] .lead-figure .roll-digit').first()).toBeAttached();
    // a cent a share is a move that rounds to 0.0%: said plainly, with no sign (18 Dec 2026)
    const pct = move.usd / move.fromValue * 100;
    await expect(page.locator('[data-day-pct]')).toHaveText(Math.abs(pct) < 0.05 ? '0.0%' : percent(pct));
    // the gain line ends on the live day, and says so to a screen reader
    await expect(page.locator('[data-gain-chart] svg.gain-line')).toHaveAttribute('aria-label', /to now, against the money put in$/);
    // the columns' switch names the live day, and each fund's column is its gain at its live price
    await expect(page.locator('[data-by-fund] [data-show]')).toHaveText(['Overall', 'Today']);
    const owned = v.funds.filter((x) => x.shares > 0 && x.gain != null);
    const best = [...owned].sort((a, b) => /** @type {number} */ (b.gain) - /** @type {number} */ (a.gain))[0];
    await expect(page.locator('[data-col]').first()).toHaveAttribute('data-col', best.ticker);
    // behind the day's move: each owned fund's part, adding up to the move
    await page.locator('[data-fact="move-day"]').click();
    const sheetDialog = page.getByRole('dialog');
    await expect(sheetDialog).toHaveAccessibleName('Move today');
    for (const f of v.funds.filter((x) => x.shares > 0)) await expect(sheetDialog.locator(`[data-rank="${f.ticker}"] .rank-sum small`)).toHaveText(Math.abs(f.move) < 0.005 ? usd(0) : signed(f.move));
    await expect(sheetDialog.locator('dd').last()).toHaveText(signed(move.usd));
    await sheetDialog.getByRole('button', { name: 'Close' }).click();
    // behind the headline: what the prices made and the fees took, then each owned fund's value and gain, best first (B, 22 Dec 2026)
    await page.locator('[data-fact="gain-overall"]').click();
    await expect(sheetDialog).toHaveAccessibleName('Gain overall');
    const fees = /** @type {NonNullable<ReturnType<typeof feeParts>>} */ (feeParts(v, demo.buys));
    await expect(sheetDialog.locator('dt')).toHaveText(['Price gain', `Fees on ${fees.orders} orders`, 'Gain overall']);
    await expect(sheetDialog.locator('dd')).toHaveText([signed(fees.before), signed(-fees.fees), `${signed(/** @type {number} */ (v.gain))} (${percent(v.gainPct)})`]);
    await expect(sheetDialog.locator('[data-rank]')).toHaveCount(owned.length);
    for (const f of owned) {
      const row = sheetDialog.locator(`[data-rank="${f.ticker}"]`);
      await expect(row.locator('.rank-name small')).toHaveText(`${usd(f.value, 0)} now`);
      await expect(row.locator('.rank-sum')).toHaveText(`${signed(/** @type {number} */ (f.gain))}${percent(f.gainPct)}`);
    }
  });

  test('before the open, a sheet dated the last close changes nothing: the closes, and the label says so', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    await google(page, sheet(demo, '2/9/2027'));
    await setUp(page);
    await expect(page.locator('[data-live="today"] .live-row').first()).toBeVisible();
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, at the 09 Feb close');
    await expect(page.locator('[data-day-title]')).toHaveText('On 09 Feb');
    await expect(page.locator('[data-by-fund] [data-show]')).toHaveText(['Overall', '09 Feb']);
    await expect(page.locator('[data-fact="value"]')).toHaveText(VALUE);
  });

  test('a sheet that fails after live figures were shown: the last good prices stay, with their time, the card says the read failed, and it is tried again in 15 seconds', async ({ page, github }) => {
    // Before 18 Dec 2026 the figures fell back to the closes (review M2). B saw the figures jump from the close to the
    // live ones and back, so the last good prices now stay: each shows its own time, and a price that traded before
    // the latest close does not count, so they never outlive the next close.
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    let fail = false;
    const text = sheet(demo);
    const asked = await google(page, () => (fail ? { status: 500, body: '' } : { status: 200, body: text }));
    await setUp(page, undefined, liveValue(demo, text));
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, live at 12:55');
    fail = true;
    await page.clock.fastForward(3 * 60 * 1000);
    await page.getByRole('link', { name: 'Info' }).click();
    await page.getByRole('link', { name: 'Today' }).click();
    await expect(page.locator('[data-live="today"] [data-live-error]')).toHaveText('Live prices could not be read just now.');
    await expect(page.locator('[data-live="today"] .live-row').first()).toBeVisible();
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, live at 12:55');
    await expect(page.locator('[data-fact="value"]')).toHaveText(liveValue(demo, text));
    // tried again 15 seconds on, not two minutes: the sheet answers, and the line under the rows goes
    const before = asked.length;
    fail = false;
    await page.clock.fastForward(16 * 1000);
    await expect.poll(() => asked.length).toBeGreaterThan(before);
    await expect(page.locator('[data-live="today"] [data-live-error]')).toHaveCount(0);
  });

  test('the last live prices read are shown at once on the next opening, before the sheet answers', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    const text = sheet(demo);
    await google(page, text);
    const words = await setUp(page, undefined, liveValue(demo, text));
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, live at 12:55');
    // the next opening: the sheet does not answer at all
    await page.context().unroute('https://docs.google.com/**');
    await page.context().route('https://docs.google.com/**', () => { /* never answers */ });
    await page.reload();
    await unlock(page, words);
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, live at 12:55');
    await expect(page.locator('[data-fact="value"]')).toHaveText(liveValue(demo, text));
    await expect(page.locator('[data-live="today"] .live-row').first()).toBeVisible();
  });

  test('without a sheet set, the last live prices kept are not used', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    const text = sheet(demo);
    await google(page, text);
    const words = await setUp(page, undefined, liveValue(demo, text));
    // the sheet is taken out of the settings on GitHub; the next opening reads the closes only
    github.setFile('data/prefs.json', { monthly_usd: null });
    await page.reload();
    await unlock(page, words);
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, at the 09 Feb close');
    await expect(page.locator('[data-fact="value"]')).toHaveText(VALUE);
  });

  test('an unreadable sheet falls back to the closes', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    await google(page, () => ({ status: 500, body: '' }));
    await setUp(page);
    await expect(page.locator('[data-live="today"]')).toContainText('Live prices could not be read just now.');
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, at the 09 Feb close');
    await expect(page.locator('[data-fact="value"]')).toHaveText(VALUE);
  });

  // 18 Dec 2026: the orders left Today, so the live card has one place in every day state. Before: beside the orders
  // on a buying day, under the value once the month was done (B, 16 and 17 Dec 2026).
  test('the live card sits under the gain and its columns, on a buying day and once the month is done, as a card with a fill and no outline', async ({ page, github }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    const files = demoFiles(BUY_DAY);
    for (const [name, path] of [['prices', 'data/prices.json'], ['status', 'data/status.json'], ['buys', 'data/buys.json']]) github.setFile(path, files[name]);
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    await google(page, sheet(files, '2/2/2027'));
    await setUp(page, undefined, liveValue(files, sheet(files, '2/2/2027')));
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, live at 12:55');
    const order = () => page.locator('[data-view="today"] > *').evaluateAll((els) => els.map((el) => (el.classList.contains('live-block') ? 'live' : el.classList[0])));
    expect(await order()).toEqual(['hero', 'by-fund', 'live', 'go-rows']);
    expect(await page.locator('[data-live="today"]').evaluate((el) => [getComputedStyle(el).borderTopWidth, getComputedStyle(el).backgroundColor])).toEqual(['0px', 'rgb(15, 19, 27)']);
    await (await openOrders(page)).getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('[data-fact="state"]')).toHaveText('Next buy on 01 Mar');
    expect(await order()).toEqual(['hero', 'by-fund', 'live', 'go-rows']);
  });

  test('the headline and the two figures under it fit a 375 px phone with five-digit amounts', async ({ page, github }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    // starting holdings carry no cost, so 40 shares a fund make the gain overall five digits; the sheet is up 2%
    github.setFile('data/holdings.json', demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 40 })));
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    const up = ['Ticker,Price,Currency,Updated', ...demo.plan.map((/** @type {any} */ p) => `${p.ticker},${(close(demo, p.ticker) * 1.02).toFixed(2)},USD,2/10/2027 8:55:00`)].join('\n');
    await google(page, up);
    await setUp(page, undefined, liveValue({ ...demo, holdings: demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 40 })) }, up));
    await expect(page.locator('[data-fact="gain"]')).toHaveText(/^\+\$\d{2},\d{3}\.\d{2}$/);
    for (const scheme of ['dark', 'light']) {
      await page.evaluate((s) => { if (s === 'light') document.documentElement.setAttribute('data-scheme', 'light'); }, scheme);
      const hero = /** @type {{ x: number, width: number }} */ (await page.locator('[data-hero]').boundingBox());
      // the headline is set smaller for a long figure, and stays on one line inside its block (the ink card, in light)
      const lead = await page.locator('[data-hero] .lead-figure').evaluate((el) => { const r = el.querySelector('.roll-digits')?.getBoundingClientRect() ?? el.getBoundingClientRect(); return { right: r.right, height: r.height, size: parseFloat(getComputedStyle(el).fontSize) }; });
      expect(lead.size).toBeLessThan(64);
      expect(lead.size).toBeGreaterThanOrEqual(40);
      expect(lead.height).toBeLessThan(lead.size * 1.6);   // one line: two would be twice the size or more
      expect(lead.right).toBeLessThanOrEqual(hero.x + hero.width - 20 + 0.5);
      // the value and the day's move each stay inside their half
      for (const el of await page.locator('.pair > div').all()) {
        const fit = await el.evaluate((d) => { const amount = /** @type {HTMLElement} */ (d.querySelector('.roll')); return { right: amount.getBoundingClientRect().right, edge: d.getBoundingClientRect().right }; });
        expect(fit.right).toBeLessThanOrEqual(fit.edge + 0.5);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${scheme}: wider than the screen`).toBeLessThanOrEqual(0);
    }
  });

  test('Portfolio\'s value, gain and fund cards follow the live prices; the weights stay on the closes (J1)', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, livePricesUrl: SHEET });
    const text = sheet(demo);
    await google(page, text);
    await setUp(page, undefined, liveValue(demo, text));
    const v = liveFigures(demo, demo.buys, parseLive(text).prices);
    const closes = compute(demo, demo.buys, '2027-02-10T09:00:00Z').result.positions;
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Portfolio' }).click();
    const view = page.locator('[data-view="portfolio"]');
    await expect(view.locator('[data-fact="value"]')).toHaveText(usd(v.value, 0));
    await expect(view.locator('[data-stamp]')).toHaveText('Portfolio value, live at 12:55');
    // draft G: the money put in under the value; its sheet holds the gain at the live prices
    await expect(view.locator('[data-fact="gain"]')).toContainText(`${usd(v.invested, 0)} put in since `);
    await view.locator('[data-fact="gain"]').click();
    await expect(page.getByRole('dialog').locator('.fact').filter({ hasText: /^Gain/ }).locator('dd')).toHaveText(`${signed(/** @type {number} */ (v.gain))} (${percent(v.gainPct)})`);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    for (const f of v.funds.filter((x) => x.shares > 0)) {
      const card = view.locator(`[data-holding="${f.ticker}"]`);
      await expect(card.locator('[data-value]')).toHaveText(usd(f.value));
      const p = /** @type {any} */ (closes.find((x) => x.ticker === f.ticker));
      await expect(card.locator('.fund-weight')).toHaveText(`${weight(p.weight)} of ${weight(p.target)}`);
    }
    // a fund's own page: the live price and when it traded, its value at that price, and the stored close it moved from
    const first = /** @type {any} */ (v.funds.find((x) => x.shares > 0));
    await view.locator(`[data-holding="${first.ticker}"] .fund-button`).click();
    const fund = page.locator(`[data-view="fund"][data-fund="${first.ticker}"]`);
    await expect(fund.locator('[data-fund-price]')).toHaveText(usd(first.price));
    await expect(fund.locator('[data-live-at]')).toHaveText('Live at 12:55');
    await expect(fund.locator('[data-fund-change]')).toContainText(/ today$/);
    await expect(fund.locator('[data-fact="fund-value"]')).toHaveText(usd(first.value));
    await expect(fund.locator('[data-fact="fund-previous"]')).toHaveText(usd(close(demo, first.ticker)));
    // the price line ends on the live price, and a finger on its end reads "Live at", not a close
    await fund.locator('[data-fact="fund-value"]').click();
    const facts = page.getByRole('dialog').locator('.fact');
    await expect(facts.filter({ has: page.locator('dt', { hasText: /^Price, live at 12:55$/ }) }).locator('dd')).toHaveText(usd(first.price));
    await expect(facts.filter({ has: page.locator('dt', { hasText: /^Value$/ }) }).locator('dd')).toHaveText(usd(first.value));
  });

});
