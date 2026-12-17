// The six screens as B uses them: every Phase 3 function reachable, every figure opening what is behind it,
// the month's orders marked filled from the sheet, and the deferred minors M2 and M8.
import { test, expect, app, setUp, unlock, setHidden, choosePassphrase, enterToken, addPurchase, demo, VALUE, NOW, TOKEN } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute, nextBuy, liveFigures } from '../app/js/model.js';
import { usd, weight, day as dayWords } from '../app/js/format.js';
import { moves, valueSeries } from '../engine/index.js';

/** @typedef {import('@playwright/test').Page} Page */

const BUY_DAY = '2027-02-02T09:00:00Z';
const fact = (/** @type {Page} */ page, /** @type {string} */ id) => page.locator(`[data-fact="${id}"]`);
const tab = (/** @type {Page} */ page, /** @type {string} */ name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const dialog = (/** @type {Page} */ page) => page.getByRole('dialog');

test.describe('the screen map', () => {
  test('five tabs open the five screens, and the addresses of the Phase 3 screens still land on their new homes', async ({ page }) => {
    await page.goto('./?demo=1');
    for (const [name, view] of [['Portfolio', 'portfolio'], ['Dips', 'dips'], ['Activity', 'activity'], ['Info', 'info'], ['Today', 'today']]) {
      await tab(page, name).click();
      await expect(page.locator(`[data-view="${view}"]`)).toBeVisible();
      await expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('.tabs [aria-current="page"]')).toHaveCount(1);
    }
    for (const [old, view] of [['holdings', 'portfolio'], ['purchases', 'activity'], ['status', 'info']]) {
      await page.evaluate((hash) => { location.hash = hash; }, old);
      await expect(page.locator(`[data-view="${view}"]`)).toBeVisible();
    }
    // adding and editing a purchase belong to Activity
    await page.evaluate(() => { location.hash = 'purchase/new'; });
    await expect(page.locator('[data-view="purchase"]')).toBeVisible();
    await expect(tab(page, 'Activity')).toHaveAttribute('aria-current', 'page');
  });

  test('every Phase 3 function is still within reach of the Info screen and the unlock screen', async ({ page }) => {
    const words = await setUp(page);
    await tab(page, 'Info').click();
    for (const name of ['Sync Now', 'Add to Home Screen', 'Replace Token', 'Lock', 'Open the Demo', 'Rules', 'Glossary']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
    for (const id of ['prices-as-of', 'last-job', 'last-sync', 'waiting', 'token-age', 'stale', 'held', 'review', 'rules-version', 'app-commit', 'monthly']) await expect(fact(page, id)).toBeVisible();
    await expect(page.getByText('General information, not financial advice.')).toBeVisible();
    await page.getByRole('button', { name: 'Lock' }).click();
    await expect(page.locator('[data-screen="unlock"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Over' })).toBeVisible();
    await unlock(page, words);
    await expect(fact(page, 'value')).toHaveText(VALUE);
  });
});

test.describe('lists, as a screen reader is given them', () => {
  // A list item is read as one only inside a list. A list drawn as one picture (the day-marks, the dip steps)
  // keeps its single label, and its items say they are not items (role "none"). Lighthouse's listitem check.
  for (const when of [BUY_DAY, NOW]) {
    test(`no list item stands outside a list, on any screen or the orders sheet (${when.slice(0, 10)})`, async ({ page }) => {
      await page.clock.setSystemTime(new Date(when));
      await page.goto('./?demo=1');
      /** @returns {Promise<string[]>} each list item that is read as one, but whose parent is not read as a list */
      const strays = () => page.evaluate(() => [...document.querySelectorAll('li:not([role])')].filter((li) => {
        const p = li.parentElement, role = p?.getAttribute('role');
        return !(p && ['UL', 'OL', 'MENU'].includes(p.tagName) && (role === null || role === 'list'));
      }).map((li) => `${li.parentElement?.className || li.parentElement?.tagName} > li`));
      let seen = 0;
      for (const name of ['Today', 'Portfolio', 'Dips', 'Activity', 'Info']) {
        await tab(page, name).click();
        await expect(page.locator(`[data-view="${name.toLowerCase()}"]`)).toBeVisible();
        seen += await page.locator('li').count();
        expect(await strays(), name).toEqual([]);
      }
      if (when === BUY_DAY) {
        await tab(page, 'Today').click();
        await page.getByRole('button', { name: 'See Orders' }).click();
        await expect(dialog(page)).toBeVisible();
        expect(await strays(), 'the orders sheet').toEqual([]);
        await dialog(page).getByRole('button', { name: 'Close' }).click();
        await expect(dialog(page)).toHaveCount(0);
      }
      expect(seen, 'the screens have lists to check').toBeGreaterThan(10);
      // the pictures still read as one picture, by their label
      await tab(page, 'Today').click();
      await expect(page.getByRole('img', { name: /^(January|February|March) 1 to 7\./ })).toBeVisible();
      await tab(page, 'Dips').click();
      await expect(page.getByRole('img', { name: /^Down [\d.]+% over / }).first()).toBeVisible();
    });
  }
});

test.describe('the moves on Today', () => {
  const MINUS = '\u2212';
  /** An amount as a tile and a sheet write it. @param {number} n */
  const signed = (n) => `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`;
  /** @param {string} s */
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  /** A row of the open sheet, by its label. @param {Page} page @param {string} label */
  const row = (page, label) => dialog(page).locator('.fact', { has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd');
  /** Opens the sheet behind the value. @param {Page} page */
  const openValue = (page) => page.locator('.value-block .hero-button').click();
  /** @param {Page} page */
  const close = async (page) => { await dialog(page).getByRole('button', { name: 'Close' }).click(); await expect(dialog(page)).toHaveCount(0); };

  // At both moments the demo's last close is the day before, so the day's move is named by that close's date.
  for (const { when, last } of [{ when: NOW, last: '09 Feb' }, { when: BUY_DAY, last: '01 Feb' }]) {
    test(`the day's move and the month's are the value's change less what was paid in, as worked out from the data (${when.slice(0, 10)})`, async ({ page }) => {
      await page.clock.setSystemTime(new Date(when));
      await page.goto('./?demo=1');
      const files = demoFiles(when);
      const m = moves(valueSeries({ plan: files.plan, prices: files.prices, holdings: files.holdings ?? [], buys: files.buys }));
      // the demo has both figures, and neither is zero: the test reads real numbers
      expect(m.day && m.month).toBeTruthy();
      const day = /** @type {NonNullable<typeof m.day>} */ (m.day), month = /** @type {NonNullable<typeof m.month>} */ (m.month);
      expect(day.usd).not.toBe(0);
      expect(month.usd).not.toBe(0);
      // the day's move is the Today tile, named by its close (option C, 17 Dec 2026)
      const tile = fact(page, 'move-day');
      await expect(tile.locator('[data-tile-name]')).toHaveText(`On ${last}`);
      await expect(tile.locator('[data-tile-text]')).toHaveText(signed(day.usd));
      await expect(tile.locator('[data-tile-amount]')).toHaveClass(day.usd >= 0 ? /gain/ : /loss/);
      // behind it: the two values, what was paid in between, and the move, by the rule the weekly summary shares
      await tile.click();
      await expect(dialog(page)).toHaveAccessibleName(`Move on ${last}`);
      // every row, in order (review M5): each owned fund's part, the two values, what was paid in between, and the move
      const parts = liveFigures(files, files.buys, {}).funds.filter((f) => f.shares > 0);
      await expect(dialog(page).locator('dt')).toHaveText([...parts.map((f) => f.ticker), `Value on ${dayWords(day.to)}`, `Value on ${dayWords(day.from)}`, 'Paid in since then', 'Move']);
      await expect(dialog(page).locator('dd')).toHaveText([...parts.map((f) => signed(f.move)), usd(day.toValue), usd(day.fromValue), usd(day.paidIn), signed(day.usd)]);
      await expect(dialog(page).locator('a.rule-link')).toHaveText('Rule 12: Value moves');
      await close(page);
      // the month's move sits behind the value, one tap away (J2)
      await openValue(page);
      await expect(row(page, 'This month')).toHaveText(signed(month.usd));
      await close(page);
    });
  }

  test('a purchase made this month is taken out of "this month" as money paid in, not counted as a gain', async ({ page }) => {
    await page.clock.setSystemTime(new Date(NOW));
    await page.goto('./?demo=1');
    // bought on 08 Feb, a day with prices: inside this month, and the day before the last close
    const bought = { date: '2027-02-08', ticker: 'DEMB', shares: 4, price: 41.5, fee: Number(demo.settings.fee_per_order_usd) || 0 };
    await addPurchase(page, { fund: bought.ticker, shares: String(bought.shares), price: String(bought.price), date: bought.date });
    await tab(page, 'Today').click();
    const files = demoFiles(NOW);
    const m = moves(valueSeries({ plan: files.plan, prices: files.prices, holdings: files.holdings ?? [], buys: [...files.buys, bought] }));
    const day = /** @type {NonNullable<typeof m.day>} */ (m.day), month = /** @type {NonNullable<typeof m.month>} */ (m.month);
    expect(month.paidIn).toBeCloseTo(bought.shares * bought.price + bought.fee, 6);
    expect(day.paidIn).toBe(0);   // it landed on the close the day's move is told against, so it is in both of its values
    await expect(fact(page, 'move-day').locator('[data-tile-text]')).toHaveText(signed(day.usd));
    await openValue(page);
    await expect(row(page, 'This month')).toHaveText(signed(month.usd));
    await expect(row(page, 'Purchases this month')).toHaveText(usd(month.paidIn));
    await close(page);
  });

  // "Today" and "This month" are said only while they are true. The date is the one Today shows, Muscat's; the demo's
  // prices end at the last London close before the moment.
  for (const { moment, when, day, month } of [
    { moment: '2027-02-10T19:55:00Z', when: 'the evening its close arrives, before midnight in Muscat', day: 'today', month: 'this month' },
    { moment: '2027-02-10T20:05:00Z', when: 'the same close, after midnight in Muscat', day: 'on 10 Feb', month: 'this month' },
    { moment: '2027-02-13T05:00:00Z', when: 'a Saturday', day: 'on 12 Feb', month: 'this month' },
    { moment: '2027-01-02T05:00:00Z', when: 'the 2nd of January, before the year has a close', day: 'on 31 Dec', month: 'in December' },
    { moment: '2027-01-04T18:00:00Z', when: 'the evening of the year\'s first close', day: 'today', month: 'this month' },
  ]) {
    test(`on ${when}: "${cap(day)}" on the tile and "${cap(month)}" behind the value, and the sheets' titles say the same`, async ({ page }) => {
      await page.clock.setSystemTime(new Date(moment));
      await page.goto('./?demo=1');
      await expect(fact(page, 'move-day').locator('[data-tile-name]')).toHaveText(cap(day));
      await fact(page, 'move-day').click();
      await expect(dialog(page)).toHaveAccessibleName(`Move ${day}`);
      await close(page);
      await openValue(page);
      await expect(row(page, cap(month))).toHaveText(new RegExp(`^[+${MINUS}]\\$[\\d,.]+$`));
      await close(page);
    });
  }
});

test.describe('figures', () => {
  test('every figure on every screen opens a sheet with its inputs, the rule in a sentence, and a link to the rule', async ({ page }) => {
    // It opens and closes some thirty sheets: WebKit took 24 to 26 seconds before Today's three tiles joined the walk
    // (polish round, W3), and past the usual 30 with them. The time is raised; every check stays.
    test.setTimeout(60_000);
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    let opened = 0;
    for (const name of ['Today', 'Portfolio', 'Dips', 'Activity']) {
      await tab(page, name).click();
      await expect(page.locator(`[data-view="${name.toLowerCase()}"]`)).toBeVisible();
      const figures = page.locator('main').locator('.figure-button, .fund-button, .family-head, .family-tile, .chart-button');
      const count = await figures.count();
      expect(count, `${name} has no figure to open`).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        await figures.nth(i).click();
        const sheet = dialog(page);
        await expect(sheet).toBeVisible();
        expect(await sheet.locator('.fact').count(), `${name}, figure ${i + 1}: no inputs`).toBeGreaterThan(0);
        for (const value of await sheet.locator('.fact dd').allTextContents()) expect(value.trim(), `${name}, figure ${i + 1}: an input is empty`).not.toBe('');
        await expect(sheet.locator('.behind-rule')).not.toBeEmpty();
        const link = sheet.locator('a.rule-link');
        await expect(link).toHaveAttribute('href', /^RULES\.md#\d+-[a-z-]+$/);   // on the published site, the same page in the app's repository
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        await expect(link).toHaveText(/^Rule \d+: /);
        await page.keyboard.press('Escape');
        await expect(sheet).toHaveCount(0);
        opened += 1;
      }
    }
    expect(opened).toBeGreaterThan(20);
  });

  test('the portfolio value shows what makes it up, and the month\'s total shows its purchases', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    const files = demoFiles(BUY_DAY), result = compute(files, files.buys, BUY_DAY).result;
    await page.getByRole('button', { name: `Portfolio value, ${usd(result.summary[0].total, 0)}` }).click();
    const sheet = dialog(page);
    await expect(sheet).toHaveAccessibleName('Portfolio value');
    for (const p of result.positions.filter((x) => x.shares > 0)) await expect(sheet.locator('.fact', { hasText: `${p.ticker}:` }).locator('dd')).toHaveText(usd(p.value));
    await expect(sheet.locator('.fact', { hasText: 'Total' }).locator('dd')).toHaveText(usd(result.summary[0].total));
    // the sheet says which prices the value is at: the last close here, the live prices while they count (17 Dec 2026)
    await expect(sheet.locator('.fact', { has: page.locator('dt', { hasText: /^Prices$/ }) }).locator('dd')).toHaveText('Close on 01 Feb');
    await page.keyboard.press('Escape');

    await tab(page, 'Activity').click();
    const december = files.buys.filter((/** @type {any} */ b) => b.date.startsWith('2026-12'));
    const total = december.reduce((/** @type {number} */ sum, /** @type {any} */ b) => sum + b.shares * b.price + b.fee, 0);
    await expect(fact(page, 'month-2026-12')).toHaveText(usd(total));
    await fact(page, 'month-2026-12').click();
    await expect(dialog(page).locator('.fact')).toHaveCount(december.length + 1);
  });
});

test.describe('the month\'s orders', () => {
  test('an order marked filled on the sheet is a purchase at its limit price, sent to GitHub; Undo takes it back, and Edit opens it', async ({ page, github }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    const files = demoFiles(BUY_DAY);
    for (const [name, path] of [['prices', 'data/prices.json'], ['status', 'data/status.json'], ['buys', 'data/buys.json']]) github.setFile(path, files[name]);
    await setUp(page);
    const orders = compute(files, files.buys, BUY_DAY).result.buy_plan;
    await expect(fact(page, 'state')).toHaveText('Buy now');
    await expect(page.locator('[data-order]')).toHaveCount(orders.length);
    await page.getByRole('button', { name: 'See Orders' }).click();
    const sheet = dialog(page);
    await expect(sheet).toHaveAccessibleName('February orders');
    await expect(page.locator('.shell')).toHaveAttribute('inert', '');

    const first = orders[0], ticket = sheet.locator(`[data-ticket="${first.ticker}"]`);
    await ticket.locator('[data-fill]').click();
    await expect.poll(() => github.log.filter((r) => r.method === 'PUT').length).toBe(1);
    const stored = /** @type {any[]} */ (github.file('data/buys.json'));
    const mine = stored.find((b) => b.ticker === first.ticker && b.date === '2027-02-02');
    expect(mine).toMatchObject({ shares: first.shares, price: first.limit, how: 'filled', fee: files.settings.fee_per_order_usd });
    // the sheet is still open, the ticket has folded to one line, and the rest of the list stays put
    await expect(sheet).toBeVisible();
    await expect(ticket).toHaveClass(/is-filled/);
    await expect(ticket.locator('[data-done]')).toHaveText(`Filled: ${first.shares} ${first.shares === 1 ? 'share' : 'shares'} at ${first.limit.toFixed(2)}`);
    for (const o of orders.slice(1)) await expect(sheet.locator(`[data-ticket="${o.ticker}"] [data-copy="quantity"] [data-value]`)).toHaveText(String(o.shares));

    // Edit leaves the sheet for that purchase, for a fill at another price
    await ticket.getByRole('button', { name: /^Edit/ }).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('[data-view="purchase"]')).toBeVisible();
    await expect(page.getByLabel('Fund')).toHaveValue(first.ticker);
    expect(new URL(page.url()).hash).toBe(`#purchase/${mine.id}`);
    // back on Today the order is off the list; opened again, the sheet shows it filled, and Undo takes it back
    await tab(page, 'Today').click();
    await expect(page.locator('[data-order]')).toHaveCount(orders.length - 1);
    await page.getByRole('button', { name: 'See Orders' }).click();
    await expect(ticket.locator('[data-done]')).toHaveText(/^Filled: /);
    await ticket.getByRole('button', { name: /^Undo/ }).click();
    await expect.poll(() => (/** @type {any[]} */ (github.file('data/buys.json'))).some((b) => b.id === mine.id)).toBe(false);
    await expect(ticket.locator('.ticket-body')).toBeVisible();

    await sheet.getByRole('button', { name: 'All Filled' }).click();
    await expect.poll(() => (/** @type {any[]} */ (github.file('data/buys.json'))).filter((b) => b.date === '2027-02-02' && b.how === 'filled').length).toBe(orders.length);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(fact(page, 'state')).toHaveText('Buy on 01 Mar');
    await expect(page.locator('[data-order]')).toHaveCount(0);
    await tab(page, 'Activity').click();
    await expect(page.locator('[data-month="2027-02"] [data-purchase]')).toHaveCount(orders.length);
    // a row is the pill and the day, then the shares, the price and the fee; it opens the purchase
    const row = page.locator(`[data-month="2027-02"] [data-purchase]`).first();
    const ticker = (await row.locator('[data-pill]').textContent()) ?? '';
    expect(orders.map((o) => o.ticker)).toContain(ticker);
    await expect(row.locator('.purchase-top')).toHaveText(`${ticker}02 Feb`);
    await expect(row.locator('.purchase-detail')).toHaveText(/^\d+ shares? at \$[\d.,]+ · fee \$[\d.]+$/);
    // the year and how it was recorded are not on the row: the month's heading has the year
    await expect(row).not.toContainText(/2027|Filled|Manual/);
    await expect(page.locator('[data-month="2027-02"] h3')).toHaveText('February 2027');
    await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0);
    await row.getByRole('link').click();
    await expect(page.locator('[data-view="purchase"]')).toBeVisible();
    await expect(page.getByLabel('Fund')).toHaveValue(ticker);
    // the purchase itself keeps the whole date and how it was recorded
    await expect(page.getByLabel('Date')).toHaveValue('2027-02-02');
    await expect(page.getByLabel('Type')).toHaveValue('filled');
  });

  test('the sheet never outlives the screen under it: it is covered while the page is hidden, and gone after a lock', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    await page.getByRole('button', { name: 'See Orders' }).click();
    await expect(dialog(page)).toBeVisible();
    await setHidden(page, true);
    await expect(page.locator('[data-cover]')).toBeVisible();
    await expect(dialog(page)).toBeHidden();
    await setHidden(page, false);
    await expect(dialog(page)).toBeVisible();
    // leaving the screen closes it
    await page.evaluate(() => { location.hash = 'info'; });
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('.shell')).not.toHaveAttribute('inert', '');
  });

  test('a lock while the sheet is open leaves no figure on the unlock screen', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await setUp(page);
    await tab(page, 'Portfolio').click();
    await page.locator('[data-holding]').first().getByRole('button').click();
    await expect(dialog(page)).toBeVisible();
    await setHidden(page, true);
    await page.clock.fastForward('05:01');
    await setHidden(page, false);
    await expect(page.locator('[data-screen="unlock"]')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('[data-fact], [data-holding], .sheet-layer')).toHaveCount(0);
  });
});

test.describe('dips', () => {
  test('a dip shows its three steps, the line under them, the other period, the capped extra and its shares; "I Bought Some" starts a dip-bonus purchase for that fund', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    const files = demoFiles(BUY_DAY), dips = compute(files, files.buys, BUY_DAY).result.dips;
    expect(dips.length).toBeGreaterThan(0);
    await tab(page, 'Dips').click();
    await expect(fact(page, 'dips-state')).toHaveText(`${dips.length} dips open`);
    const d = dips[0], card = page.locator(`[data-dip="${d.ticker}"]`);
    await expect(card).toContainText(d.level_name);
    await expect(card.locator('.step strong')).toHaveText(['Good', 'Very good', 'Exceptional']);
    await expect(card.locator('.step-from')).toHaveText([/^from [\d.]+%$/, /^from [\d.]+%$/, /^from [\d.]+%$/]);
    expect(await card.locator('.step[data-reached="yes"]').count()).toBe(d.level);
    await expect(card.locator('[data-steps-line]')).toHaveText(d.level < 3 ? /^Down [\d.]+% over (?:a month|three months)\. Next level, (?:Very good|Exceptional), at [\d.]+%\.$/ : /^Down [\d.]+% over (?:a month|three months)\. The deepest level\.$/);
    // the sentence of marks and the track are gone
    await expect(card).not.toContainText('Marks:');
    await expect(card.locator('.gauge, [data-scale]')).toHaveCount(0);
    await expect(card.locator('[data-extra]')).toHaveText(`${usd(d.range_low, 0)} to ${usd(d.range_high, 0)}`);
    await card.getByRole('button', { name: 'I Bought Some' }).click();
    await expect(page.locator('[data-view="purchase"]')).toBeVisible();
    await expect(page.getByLabel('Fund')).toHaveValue(d.ticker);
    await expect(page.getByLabel('Type')).toHaveValue('bonus');
    // the fund is carried in the app, never in the address
    expect(page.url()).not.toContain(d.ticker);
    expect(new URL(page.url()).hash).toBe('#purchase/new');
  });

  test('M8: a dip whose alert the jobs hold back says so, with the reason', async ({ page, github }) => {
    const dips = compute(demo, demo.buys, NOW).result.dips;
    expect(dips.length).toBe(2);
    github.setFile('data/status.json', { ...demo.status, stale: [dips[0].ticker], held: [{ symbol: dips[1].ticker, date: '2027-02-09', close: 8.1, previousClose: 10.4 }] });
    await setUp(page);
    await tab(page, 'Dips').click();
    await expect(page.locator(`[data-dip="${dips[0].ticker}"] [data-held]`)).toHaveText('No alert is sent for this fund: its price is stale.');
    await expect(page.locator(`[data-dip="${dips[1].ticker}"] [data-held]`)).toHaveText('No alert is sent for this fund: a large move in its price waits for a second reading.');
    // a note in the neutral colors with an icon, never brass
    await expect(page.locator(`[data-dip="${dips[0].ticker}"] [data-held] svg`)).toHaveCount(1);
  });

  test('with no dip open, Dips says so and Today shows no dips block or dot', async ({ page, github }) => {
    // prices that have not fallen: every fund's series is flattened to its last close
    const flat = { ...demo.prices, funds: Object.fromEntries(Object.entries(demo.prices.funds).map(([t, rows]) => [t, /** @type {any[]} */ (rows).map((r) => [r[0], /** @type {any[]} */ (rows).at(-1)[2], /** @type {any[]} */ (rows).at(-1)[2], r[3]])])) };
    github.setFile('data/prices.json', flat);
    await setUp(page);
    await expect(page.locator('.dips-block')).toHaveCount(0);
    await expect(page.locator('.tab-dot')).toHaveCount(0);
    await tab(page, 'Dips').click();
    await expect(fact(page, 'dips-state')).toHaveText('No dip open');
    await expect(page.locator('[data-dip]')).toHaveCount(0);
  });
});

test.describe('the demo', () => {
  test('M2: opening the demo from the unlocked app takes the real figures off the screen before the demo is drawn', async ({ page, github }) => {
    // real figures that differ from the demo's own
    github.setFile('data/holdings.json', [{ ticker: 'DEMA', shares: 1000 }]);
    await page.goto('./');
    await choosePassphrase(page);
    await enterToken(page, TOKEN);
    await expect(app(page)).toBeVisible();
    await expect(fact(page, 'value')).not.toHaveText(VALUE);
    const real = await fact(page, 'value').textContent();
    expect(real).not.toBe(VALUE);
    await tab(page, 'Info').click();
    // every state the page passes through after the tap is recorded
    await page.evaluate((value) => {
      const seen = /** @type {string[]} */ ([]);
      Object.assign(window, { seen });
      const note = () => { const text = document.body.innerText; seen.push(`${text.includes(String(value)) ? 'real' : 'none'}:${document.querySelector('[data-demo]') ? 'demo' : 'plain'}`); };
      new MutationObserver(note).observe(document.getElementById('app') ?? document.body, { childList: true, subtree: true, characterData: true });
      document.addEventListener('click', note, true);
    }, real);
    await page.getByRole('button', { name: 'Open the Demo' }).click();
    await expect(page.locator('[data-demo]')).toBeVisible();
    await expect(fact(page, 'value')).toHaveText(VALUE);
    const seen = await page.evaluate(() => /** @type {any} */ (window).seen);
    // after the tap itself, the real value is never on screen again
    expect(seen.slice(1).filter((/** @type {string} */ s) => s.startsWith('real'))).toEqual([]);
  });
});

test.describe('no picture of a fund comes from another site', () => {
  test('nothing offers official logos, the badges file holds colors alone, and the page\'s policy refuses a picture from any other host', async ({ page, github, seen }) => {
    // a file as the app wrote it for a day: with a logo key and an issuer's domain. It no longer passes.
    github.setFile('data/badges.json', { funds: { ...demo.badges.funds, DEMA: { color: 'rose' } } });
    await setUp(page);
    for (const name of ['Portfolio', 'Activity', 'Dips', 'Today']) {
      await tab(page, name).click();
      await expect(page.locator('[data-pill]').first()).toBeVisible();
      await expect(page.locator('img, [data-badge], [data-logo]')).toHaveCount(0);
    }
    await tab(page, 'Portfolio').click();
    await expect(page.locator('[data-holding="DEMA"] [data-pill]')).toHaveAttribute('data-hue', 'rose');
    await tab(page, 'Info').click();
    await expect(page.getByRole('switch')).toHaveCount(0);
    await expect(page.locator('[data-view="info"]')).not.toContainText(/logo/i);

    // The policy is Phase 3's again: a picture is this site's own or nothing. The browser refuses the picture
    // before any request is made, so the request check of every test still sees no other host.
    const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(policy).toBe("default-src 'self'; connect-src 'self' https://api.github.com https://docs.google.com https://*.googleusercontent.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'");
    // A browser may count the refused picture as a request that failed. It is named here so that count is read
    // below, not waved through: it must never get an answer.
    seen.expected.push('pictures.example');
    const tried = /** @type {string[]} */ ([]), failed = /** @type {string[]} */ ([]);
    page.on('request', (r) => { if (r.url().includes('pictures.example')) tried.push(r.url()); });
    page.on('requestfailed', (r) => { if (r.url().includes('pictures.example')) failed.push(r.failure()?.errorText ?? ''); });
    const refused = await page.evaluate(() => new Promise((resolve) => {
      document.addEventListener('securitypolicyviolation', (e) => resolve({ directive: e.effectiveDirective, blocked: e.blockedURI }), { once: true });
      const probe = new Image();
      probe.src = 'https://pictures.example/issuer.png';
      setTimeout(() => resolve(null), 3000);
    }));
    expect(refused).toMatchObject({ directive: 'img-src' });
    expect(String(/** @type {any} */ (refused).blocked)).toContain('pictures.example');
    // Every test fails on a refusal by the policy. This test asked for exactly one, and takes that one off the
    // list; any other still fails it.
    await expect.poll(() => seen.problems.filter((p) => p.includes('pictures.example')).length).toBe(1);
    seen.problems.splice(seen.problems.findIndex((p) => p.includes('pictures.example')), 1);
    // refused before it left: every try failed, and nothing answered
    await expect.poll(() => failed.length).toBe(tried.length);
    expect(seen.answers.filter((a) => a.url.includes('pictures.example'))).toEqual([]);
  });

  test('a badges file that still names a logo key or an issuer\'s domain is refused, and every fund keeps a pill', async ({ page, github }) => {
    github.setFile('data/badges.json', { logos: { key: 'pk_' + 'screenstest0001' }, funds: { ...demo.badges.funds, DEMA: { color: 'blue', domain: 'issuer-a.example' } } });
    await setUp(page);
    await tab(page, 'Portfolio').click();
    // the file is set aside and said so; the pills fall back to the plain one, and nothing is asked of anyone
    await expect(page.locator('[data-holding="DEMA"] [data-pill]')).toHaveText('DEMA');
    await expect(page.locator('[data-holding="DEMA"] [data-pill]')).toHaveAttribute('data-hue', 'plain');
    await expect(page.locator('.notices')).toContainText('badges.json');
    await expect(page.locator('img')).toHaveCount(0);
  });
});

test.describe('motion', () => {
  /** Counts the moves between screens the page asks the browser for. @param {Page} page */
  const countTransitions = (page) => page.addInitScript(() => {
    const real = document.startViewTransition?.bind(document);
    Object.assign(window, { transitions: 0, canTransition: Boolean(real) });
    if (real) document.startViewTransition = (/** @type {any} */ update) => { /** @type {any} */ (window).transitions += 1; return real(update); };
  });

  test('one screen gives way to the next at once, with no view transition, and the screen that arrives is whole', async ({ page }) => {
    await countTransitions(page);
    await page.goto('./?demo=1');
    await tab(page, 'Portfolio').click();
    await expect(page.locator('[data-view="portfolio"]')).toBeVisible();
    await tab(page, 'Dips').click();
    await expect(page.locator('[data-view="dips"]')).toBeVisible();
    expect(await page.evaluate(() => /** @type {any} */ (window).transitions)).toBe(0);
    await expect(page.locator('[data-view]')).toHaveCount(1);
    await expect(tab(page, 'Dips')).toHaveAttribute('aria-current', 'page');
  });

  test('with Reduce Motion on, screens change at once: no view transition, no slide, no roll', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await countTransitions(page);
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    await tab(page, 'Portfolio').click();
    await expect(page.locator('[data-view="portfolio"]')).toBeVisible();
    await tab(page, 'Today').click();
    await expect(page.locator('[data-view="today"]')).toBeVisible();
    expect(await page.evaluate(() => /** @type {any} */ (window).transitions)).toBe(0);
    expect(await page.locator('.roll-strip').first().evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
    expect(await page.locator('.mix-bar').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    await page.getByRole('button', { name: 'See Orders' }).click();
    expect(await dialog(page).evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
  });
});

test.describe('the buying session', () => {
  const caption = (/** @type {Page} */ page) => page.locator('.window-caption');

  test('on a buying day Today says when the session opens, that it is open and until when, and goes quiet when it closes', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2027-02-02T09:00:00Z'));   // a Tuesday morning in London, winter time
    await page.goto('./?demo=1');
    await expect(caption(page)).toHaveText('Opens today at 18:30, Muscat time.');
    await expect(caption(page).locator('.open-dot')).toHaveCount(0);

    await page.clock.fastForward('05:31:00');   // 14:31 in London: the timer has drawn Today again
    await expect(caption(page)).toHaveText('Open now until 20:15, Muscat time.');
    const dot = caption(page).locator('.open-dot');
    await expect(dot).toHaveCount(1);
    expect(await dot.evaluate((el) => { const p = document.createElement('span'); document.body.append(p); p.style.color = getComputedStyle(document.documentElement).getPropertyValue('--brand-dot'); const brass = getComputedStyle(p).color; p.remove(); return getComputedStyle(el).backgroundColor === brass; })).toBe(true);

    await page.clock.fastForward('01:45:00');   // 16:16 in London
    await expect(caption(page)).toHaveText('February. London is closed on the weekend.');
    await expect(caption(page)).not.toHaveAttribute('data-session');
  });

  test('the session is not mentioned once the month is done, or when today is not a buying day', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2027-02-02T15:00:00Z'));
    await page.goto('./?demo=1');
    await expect(caption(page)).toHaveText('Open now until 20:15, Muscat time.');
    await page.getByRole('button', { name: 'See Orders' }).click();
    await page.getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(fact(page, 'state')).toHaveText('Buy on 01 Mar');
    // the next buy's card says the day and the orders: the marks go without their caption (B, 16 Dec 2026)
    await expect(caption(page)).toHaveCount(0);

    // 10 Feb, a Wednesday with London open, but the window closed on the 7th: the late month shows no session
    await page.clock.setSystemTime(new Date('2027-02-10T15:00:00Z'));
    await page.goto('./?demo=1');
    await expect(fact(page, 'state')).toHaveText('Buy now');
    await expect(caption(page)).toHaveText('February. London is closed on the weekend.');
  });
});

test.describe('appearance', () => {
  const html = (/** @type {Page} */ page) => page.locator('html');
  const themeColor = (/** @type {Page} */ page) => page.locator('meta[name="theme-color"]');
  /** @param {Page} page @param {string} label */
  async function choose(page, label) {
    await tab(page, 'Info').click();
    await page.getByRole('button', { name: /^Appearance/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Appearance' });
    await expect(sheet.getByRole('radio')).toHaveText(['Dark', 'Light', 'Match iPhone']);
    await sheet.getByRole('radio', { name: label }).click();
    await expect(sheet).toHaveCount(0);
  }

  test('dark by default; Light is written to prefs.json beside the monthly amount, and the unlock screen opens light next time', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: 750 });
    const words = await setUp(page);
    await expect(html(page)).not.toHaveAttribute('data-scheme', 'light');
    await expect(themeColor(page)).toHaveAttribute('content', '#0A0D13');
    await tab(page, 'Info').click();
    await expect(page.getByRole('button', { name: /^Appearance/ })).toHaveText('AppearanceDark');

    await choose(page, 'Light');
    await expect(html(page)).toHaveAttribute('data-scheme', 'light');
    await expect(themeColor(page)).toHaveAttribute('content', '#EDEFF3');
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'light');
    await expect(page.getByRole('button', { name: /^Appearance/ })).toHaveText('AppearanceLight');
    await expect.poll(() => github.file('data/prefs.json')).toEqual({ monthly_usd: 750, appearance: 'light' });
    await expect(fact(page, 'monthly')).toHaveText('$750');   // the monthly amount is untouched
    // The file on GitHub has the choice, but the phone has not yet noted that it was sent. A reload now would
    // leave the choice marked as waiting, and the phone would rightly send it again at the next sync, over the
    // other device's choice below. The sync that sent it is still running until that note is made; the Sync Now
    // button is off for exactly as long.
    await expect(page.getByRole('button', { name: 'Sync Now' })).toBeEnabled();

    await page.reload();
    await expect(page.locator('[data-screen="unlock"]')).toBeVisible();
    await expect(html(page)).toHaveAttribute('data-scheme', 'light');   // before anything is unlocked
    await unlock(page, words);
    await expect(html(page)).toHaveAttribute('data-scheme', 'light');
    // set from another device, the phone follows at its next sync
    github.setFile('data/prefs.json', { monthly_usd: 750, appearance: 'dark' });
    await tab(page, 'Info').click();
    await page.getByRole('button', { name: 'Sync Now' }).click();
    await expect(html(page)).not.toHaveAttribute('data-scheme', 'light');
  });

  test('a settings write leaves every other key in prefs.json as it was, a key changed on another device meanwhile too', async ({ page, github }) => {
    // keys this version does not know stay as they are, nested values, nulls and cents included (push review F4)
    const before = { monthly_usd: 750.5, alerts: { dips: true, quiet: ['22:00', '07:00'] }, note: 'set on another device', limit: null };
    github.setFile('data/prefs.json', before);
    await setUp(page);
    await choose(page, 'Light');
    await expect.poll(() => github.file('data/prefs.json')).toEqual({ ...before, appearance: 'light' });
    await expect(page.getByRole('button', { name: 'Sync Now' })).toBeEnabled();   // the sync that sent it has fetched too
    // another device changes a key after this phone last read the file: the phone's write is refused once, it
    // reads the file again, and both changes stand
    github.setFile('data/prefs.json', { ...before, appearance: 'light', note: 'changed on another device' });
    await choose(page, 'Dark');
    await expect.poll(() => github.file('data/prefs.json')).toEqual({ ...before, note: 'changed on another device', appearance: 'dark' });
    expect(github.log.filter((r) => r.method === 'PUT' && r.path.endsWith('/data/prefs.json')).map((r) => r.status)).toEqual([200, 409, 200]);
  });

  test('"Match iPhone" follows the phone between light and dark, as it changes', async ({ page, github }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await setUp(page);
    await expect(html(page)).not.toHaveAttribute('data-scheme', 'light');   // dark is the default, whatever the phone is set to
    await choose(page, 'Match iPhone');
    await expect(html(page)).toHaveAttribute('data-scheme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(html(page)).not.toHaveAttribute('data-scheme', 'light');
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(html(page)).toHaveAttribute('data-scheme', 'light');
    await expect.poll(() => github.file('data/prefs.json').appearance).toBe('auto');
  });

  test('in the demo the choice works and stays on the phone: nothing is sent', async ({ page, github }) => {
    await page.goto('./?demo=1');
    await choose(page, 'Light');
    await expect(html(page)).toHaveAttribute('data-scheme', 'light');
    await page.reload();
    await expect(html(page)).toHaveAttribute('data-scheme', 'light');
    expect(github.log).toHaveLength(0);
  });
});

test.describe('the Info screen', () => {
  test('rows with a chevron open Rules, Glossary and the Home Screen steps; the only buttons are Sync Now, Lock and the demo', async ({ page }) => {
    // a test browser answers "blocked" to notifications by default; this phone has not been asked yet
    await page.addInitScript(() => Object.defineProperty(window, 'Notification', { value: { permission: 'default', requestPermission: async () => 'default' }, configurable: true }));
    await setUp(page);
    await tab(page, 'Info').click();
    const view = page.locator('[data-view="info"]');
    await expect(view.locator('.nav-row')).toHaveText(['AppearanceDark', 'Replace Token', 'Add to Home Screen', 'Turn On AlertsOff', 'Add Buying Window to Calendar', 'Rules', 'Glossary']);
    for (const row of await view.locator('.nav-row').all()) await expect(row.locator('svg')).toHaveCount(1);
    await expect(view.locator('button:not(.nav-row)')).toHaveText(['Sync Now', 'Lock', 'Open the Demo']);
    await view.getByRole('button', { name: 'Rules' }).click();
    await expect(page.getByRole('dialog', { name: 'Rules' }).locator('a.rule-link')).toHaveCount(11);
    await page.keyboard.press('Escape');
    await view.getByRole('button', { name: 'Glossary' }).click();
    await expect(page.getByRole('dialog', { name: 'Glossary' }).locator('dt').first()).toHaveText('Buying window');
    await page.keyboard.press('Escape');
    await view.getByRole('button', { name: 'Add to Home Screen' }).click();
    await expect(page.locator('.install')).toBeVisible();
  });
});

// The light color scheme as B chose it on 12 Dec 2026: direction 8, "Ink hero card".
test.describe('the light color scheme', () => {
  const INK = 'rgb(11, 14, 20)', BRASS = 'rgb(231, 180, 91)';
  /** @param {Page} page @param {'light' | 'dark'} choice */
  async function openToday(page, choice) {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.addInitScript((c) => localStorage.setItem('capitalos-appearance', c), choice);
    await page.goto('./?demo=1');
    await expect(page.locator('[data-view="today"]')).toBeVisible();
  }
  const style = (/** @type {import('@playwright/test').Locator} */ el, /** @type {string} */ pseudo = '') => el.evaluate((node, p) => {
    const s = getComputedStyle(node, p || null);
    return { color: s.color, background: s.backgroundColor, border: s.borderTopColor, shadow: s.boxShadow, width: s.width };
  }, pseudo);

  test('the decision card is ink on the light page, with light text, a brass button with ink lettering, and a soft shadow', async ({ page }) => {
    await openToday(page, 'light');
    const card = page.locator('.orders-card');
    const drawn = await style(card);
    expect(drawn.background).toBe(INK);
    expect(drawn.color).toBe('rgb(242, 244, 248)');
    expect(drawn.shadow).not.toBe('none');
    expect((await style(card.locator('.quiet').first())).color).toBe('rgb(154, 163, 178)');
    const button = card.getByRole('button', { name: 'See Orders' });
    expect(await style(button)).toMatchObject({ background: BRASS, color: INK });
    // the page itself stays light
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(237, 239, 243)');
  });

  test('the buying day is ink with a brass number, sessions to come are outlined in ink, and the name\'s brass is the logo\'s', async ({ page }) => {
    await openToday(page, 'light');
    expect(await style(page.locator('.daymarks [data-kind="today"] .daymark'))).toMatchObject({ background: INK, color: BRASS });
    expect((await style(page.locator('.daymarks [data-kind="open"] .daymark').first())).border).toBe(INK);
    expect((await style(page.locator('.wordmark span'))).color).toBe('rgb(201, 154, 62)');
  });

  test('the current tab is ink with a small brass dot before its label; other tabs are quiet', async ({ page }) => {
    await openToday(page, 'light');
    const label = tab(page, 'Today').locator('span').first();
    expect((await style(tab(page, 'Today'))).color).toBe(INK);
    expect(await style(label, '::before')).toMatchObject({ background: 'rgb(217, 165, 74)', width: '6px' });
    expect((await style(tab(page, 'Portfolio'))).color).toBe('rgb(91, 100, 114)');
    expect((await style(tab(page, 'Portfolio').locator('span').first(), '::before')).width).not.toBe('6px');
  });

  /** Marks the month's orders filled, so Today is a day with no buy due. @param {Page} page */
  async function doneForTheMonth(page) {
    await page.getByRole('button', { name: 'See Orders' }).click();
    await page.getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('[data-fact="state"]')).toHaveText('Buy on 01 Mar');
  }

  test('on a day with no buy due the decision header is the ink card, with the window drawn in brass as the dark scheme draws it (B\'s choice B)', async ({ page }) => {
    await openToday(page, 'light');
    // a buying day: the orders card is the ink card, and the header sits on the page
    expect((await style(page.locator('header.decision'))).background).toBe('rgba(0, 0, 0, 0)');
    await doneForTheMonth(page);
    const header = page.locator('header.decision');
    await expect(header).toHaveClass(/ink-card/);
    const drawn = await style(header);
    expect(drawn).toMatchObject({ background: INK, color: 'rgb(242, 244, 248)' });
    expect(drawn.shadow).not.toBe('none');
    expect((await style(header.locator('[data-fact="state"]'))).color).toBe('rgb(242, 244, 248)');
    expect((await style(header.locator('.decision-detail'))).color).toBe('rgb(154, 163, 178)');
    expect((await style(header.locator('.decision-date'))).color).toBe('rgb(154, 163, 178)');
    // next month's window: the next buying day brass with an ink number, sessions to come outlined in brass
    expect(await style(header.locator('.daymarks [data-kind="next"] .daymark'))).toMatchObject({ background: BRASS, color: 'rgb(10, 13, 19)' });
    expect((await style(header.locator('.daymarks [data-kind="open"] .daymark').first())).border).toBe(BRASS);
    expect((await style(header.locator('.orders-foot .quiet').first())).color).toBe('rgb(154, 163, 178)');
    // one ink object: there are no orders today, and the rest of the page stays light
    await expect(page.locator('.orders-card')).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(237, 239, 243)');
    expect((await style(page.locator('.value-block .figure-button').first())).color).toBe(INK);
    // the card sits inside the page's margins, as the orders card does
    const box = /** @type {{ x: number, width: number }} */ (await header.boundingBox());
    const viewport = /** @type {{ width: number }} */ (page.viewportSize());
    expect(box.x).toBeGreaterThan(0);
    expect(box.x + box.width).toBeLessThan(viewport.width);
  });

  test('on the narrowest phone, on a Wednesday, the date and the prices\' date each stay on one line inside the ink card', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.clock.setSystemTime(new Date(NOW));   // Wednesday, the longest day name
    await page.addInitScript(() => localStorage.setItem('capitalos-appearance', 'light'));
    await page.goto('./?demo=1');
    await doneForTheMonth(page);
    const header = page.locator('header.decision.ink-card');
    await expect(header.locator('.decision-date')).toHaveText('Wednesday, 10 Feb 2027');
    await expect(header.locator('[data-fact="state"]')).toHaveText('Buy on 01 Mar');
    for (const part of [header.locator('.decision-date'), header.locator('.decision-meta .t-caption'), header.locator('[data-fact="state"]')]) {
      // the lines the text itself takes: one box per line, with the boxes of one line merged by their top
      const lines = await part.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; });
      expect(lines, await part.innerText()).toBe(1);
    }
    expect(await header.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });

  /** @param {Page} page @param {'light' | 'dark'} choice @param {string} screen */
  async function openScreen(page, choice, screen) {
    await openToday(page, choice);
    await tab(page, screen === 'portfolio' ? 'Portfolio' : 'Dips').click();
    await expect(page.locator(`[data-view="${screen}"]`)).toBeVisible();
  }

  test('Portfolio: the value and its line are the ink card, the page a step darker than its white cards (B\'s choice "bold")', async ({ page }) => {
    await openScreen(page, 'light', 'portfolio');
    const value = page.locator('.value-card');
    await expect(value).toHaveClass(/ink-card/);
    const drawn = await style(value);
    expect(drawn).toMatchObject({ background: INK, color: 'rgb(242, 244, 248)' });
    expect(drawn.shadow).not.toBe('none');
    // inside it, the dark scheme's own gain or loss, and its chart line
    const move = value.locator('[data-fact="gain"]');
    expect((await style(move)).color).toBe(/gain/.test(String(await move.getAttribute('class'))) ? 'rgb(52, 211, 153)' : 'rgb(248, 113, 113)');
    expect(await value.locator('.chart-line').first().evaluate((el) => getComputedStyle(el).stroke)).toBe('rgb(201, 206, 216)');
    // one ink object: the S&P 500 card (16 Dec 2026) and the projection are white cards on the darker page
    const cards = page.locator('[data-view="portfolio"] > section.card');
    expect(await cards.count()).toBe(3);
    await expect(cards.nth(1)).toHaveAttribute('data-market', 'spx');
    for (const i of [1, 2]) expect((await style(cards.nth(i))).background).toBe('rgb(255, 255, 255)');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(237, 239, 243)');
    // a fund's bar is its family's color, with the target an ink line across it
    const row = page.locator('[data-view="portfolio"] [data-holding][data-family="core"]').first();
    expect((await style(row.locator('.bar-fill'))).background).toBe('rgb(28, 117, 214)');
    expect((await style(row.locator('.bar-mark'))).background).toBe(INK);
  });

  test('Portfolio\'s families (B, 13 Dec 2026): each sleeve a band in its own color at the head of its funds; each fund a white card with its value, its gain, its weight and gap, and a bar in its family\'s color', async ({ page }) => {
    await openScreen(page, 'light', 'portfolio');
    const files = demoFiles(BUY_DAY), result = compute(files, files.buys, BUY_DAY).result;
    /** @type {Record<string, string>} */
    const DEEP = { Core: 'rgb(0, 87, 172)', Growth: 'rgb(3, 100, 79)', Theme: 'rgb(90, 56, 168)' };
    /** @type {Record<string, string>} */
    const COLOR = { Core: 'rgb(28, 117, 214)', Growth: 'rgb(2, 133, 106)', Theme: 'rgb(117, 87, 201)' };
    const blocks = page.locator('[data-view="portfolio"] > section.family-block');
    await expect(blocks).toHaveCount(3);
    let above = -Infinity, alone = 0;
    for (const [i, { key, label }] of /** @type {Array<{ key: string, label: string }>} */ (files.sleeves).entries()) {
      const block = blocks.nth(i), funds = result.positions.filter((p) => p.sleeve === key), band = block.locator('.family-head');
      await expect(block).toHaveAttribute('aria-label', label);
      await expect(band.locator('.family-head-name')).toHaveText(label);
      expect(await style(band)).toMatchObject({ background: DEEP[key], color: 'rgb(255, 255, 255)' });
      // every band its name, gap, weight and target; the one fund of a family is its head alone, without the family's name
      await expect(band.locator('.family-head-figures, .target-bar, .family-gap')).toHaveCount(3);
      if (funds.length === 1) {
        alone += 1;
        await expect(block.locator('[data-holding] .fund-alloc, [data-holding] .target-bar')).toHaveCount(0);
        if (funds[0].label?.toLowerCase() === label.toLowerCase()) await expect(block.locator('[data-holding] .fund-label')).toHaveCount(0);
      }
      // one family is set apart from the next by more than its funds are from each other
      const box = /** @type {{ y: number, height: number }} */ (await block.boundingBox());
      expect(box.y - above).toBeGreaterThanOrEqual(24);
      above = box.y + box.height;
      // its funds, in plan order, each a white card, the whole card the button
      await expect(block.locator('[data-holding]')).toHaveCount(funds.length);
      for (const [n, p] of funds.entries()) {
        const card = block.locator('[data-holding]').nth(n);
        await expect(card).toHaveAttribute('data-holding', p.ticker);
        expect((await style(card)).background).toBe('rgb(255, 255, 255)');
        const outer = /** @type {{ height: number, width: number }} */ (await card.boundingBox()), button = /** @type {{ height: number, width: number }} */ (await card.locator('.fund-button').boundingBox());
        expect(Math.abs(button.height - outer.height)).toBeLessThanOrEqual(2);
        expect(Math.abs(button.width - outer.width)).toBeLessThanOrEqual(2);
        await expect(card.locator('[data-value]')).toHaveText(usd(p.value));
        await expect(card.locator('.fund-shares')).toHaveText(`${p.shares} shares`);
        const gain = card.locator('[data-gain]');
        expect((await style(gain)).color).toBe(/** @type {number} */ (p.gain) >= 0 ? 'rgb(4, 120, 87)' : 'rgb(185, 28, 28)');
        await expect(gain.locator('svg')).toHaveCount(1);   // with its arrow and sign, never color alone
        if (funds.length > 1) expect((await style(card.locator('.bar-fill'))).background).toBe(COLOR[key]);
      }
    }
    expect(alone).toBeGreaterThan(0);
    // the gap: under the target, where the monthly money goes, in the family's ink on its tint; over it, a quiet chip
    const under = page.locator('[data-holding][data-family="core"] [data-gap="under"]').first(), over = page.locator('[data-holding] [data-gap="over"]').first();
    await expect(under).toHaveText(/^\$[\d,]+ under target$/);
    await expect(over).toHaveText(/^\$[\d,]+ over target$/);
    expect(await style(under)).toMatchObject({ color: DEEP.Core, background: 'rgba(28, 117, 214, 0.12)' });
    expect(await style(over)).toMatchObject({ color: 'rgb(91, 100, 114)', background: 'rgba(11, 14, 20, 0.06)' });
    // a bar the eye can read at arm's length: 10 pixels, with the target line across it
    expect(await page.locator('[data-holding] .bar-fill').first().evaluate((el) => el.getBoundingClientRect().height)).toBe(10);
    expect(await page.locator('[data-holding] .bar-mark').first().evaluate((el) => el.getBoundingClientRect().height)).toBe(18);
    // the dark scheme: the same bands, the fund cards dark, a gap under its target lettered in a light shade of its family
    await page.evaluate(() => { document.documentElement.dataset.scheme = 'dark'; });
    expect((await style(page.locator('.family-head').first())).background).toBe(DEEP.Core);
    expect((await style(page.locator('[data-holding]').first())).background).toBe('rgb(17, 21, 29)');
    expect((await style(page.locator('[data-holding][data-family="core"] [data-gap="under"]').first())).color).toBe('rgb(140, 192, 245)');
  });

  test('Today\'s mix (B, 13 Dec 2026): the mix now and at target as two bars split by family, over a tile for each family with its weight, target and gap; a tile opens its family\'s funds', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openToday(page, 'light');
    const files = demoFiles(BUY_DAY), result = compute(files, files.buys, BUY_DAY).result, total = result.summary[0].total;
    const sleeves = /** @type {Array<{ key: string, label: string }>} */ (files.sleeves);
    /** @type {Record<string, string>} */
    const DEEP = { Core: 'rgb(0, 87, 172)', Growth: 'rgb(3, 100, 79)', Theme: 'rgb(90, 56, 168)' };
    /** @type {Record<string, string>} */
    const COLOR = { Core: 'rgb(28, 117, 214)', Growth: 'rgb(2, 133, 106)', Theme: 'rgb(117, 87, 201)' };
    const block = page.locator('[data-view="today"] > section.mix-block');
    await expect(block.getByRole('heading', { name: 'Portfolio mix' })).toBeVisible();
    await expect(block.getByRole('link', { name: 'See Portfolio' })).toHaveAttribute('href', '#portfolio');
    // on a buying day: after the value, above the dips' one-line link (a done month puts the dips first: below)
    expect(await page.locator('[data-view="today"] > section').evaluateAll((els) => els.map((el) => el.className))).toEqual(['orders-card card', 'value-block', 'mix-block', 'dips-block'].map((c) => expect.stringContaining(c.split(' ')[0])));
    // each bar split by family in its color, each part as wide as its share
    for (const [field, mix] of /** @type {const} */ ([['weight', 'weight'], ['target', 'target']])) {
      const parts = block.locator(`.mix-bar[data-mix="${mix}"] .mix-part`), shown = result.sleeves.filter((s) => s[field] > 0);
      await expect(parts).toHaveCount(shown.length);
      const widths = await parts.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width)), drawn = widths.reduce((a, b) => a + b, 0);
      for (const [i, s] of shown.entries()) {
        const key = sleeves[result.sleeves.indexOf(s)].key;
        expect((await style(parts.nth(i))).background).toBe(COLOR[key]);
        expect(Math.abs(widths[i] / drawn - s[field] / 100)).toBeLessThan(0.01);
      }
    }
    await expect(block.locator('.mix')).toHaveAttribute('aria-label', /^Now: .+\. Target: .+\.$/);
    // a tile for each family, its weight on one line with the others', whatever the length of its name
    const tiles = block.locator('.family-tile');
    await expect(tiles).toHaveCount(3);
    const tops = await tiles.locator('.family-weight').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    let under = 0;
    for (const [i, s] of result.sleeves.entries()) {
      const tile = tiles.nth(i), key = sleeves[i].key, gap = (s.target - s.weight) / 100 * total;
      await expect(tile.locator('.family-name')).toHaveText(s.sleeve);
      await expect(tile.locator('.family-weight')).toHaveText(weight(s.weight));
      await expect(tile.locator('.family-target')).toHaveText(`Target ${weight(s.target)}`);
      expect((await style(tile)).background).toBe(COLOR[key].replace('rgb(', 'rgba(').replace(')', ', 0.12)'));
      expect((await style(tile.locator('.family-swatch'))).background).toBe(COLOR[key]);
      const amount = tile.locator('.gap-amount');
      if (Math.abs(gap) < 0.5) { await expect(tile.locator('.family-gap')).toHaveText('On target'); continue; }
      await expect(amount).toHaveText(usd(Math.abs(gap), 0));
      await expect(tile.locator('.gap-side')).toHaveText(gap > 0 ? 'under target' : 'over target');
      // under its target, where the monthly money goes, the amount is a chip in the family's deep shade; over it, plain
      if (gap > 0) { under += 1; expect(await style(amount)).toMatchObject({ background: DEEP[key], color: 'rgb(255, 255, 255)' }); }
      else expect(await style(amount)).toMatchObject({ background: 'rgba(0, 0, 0, 0)', color: INK });
      // nothing runs past the tile's edge on the narrow phone
      const right = await tile.evaluate((t) => Math.max(...[...t.querySelectorAll('*')].map((el) => el.getBoundingClientRect().right)) - t.getBoundingClientRect().right);
      expect(right).toBeLessThanOrEqual(0);
    }
    expect(under).toBeGreaterThan(0);
    // every amount and its words on the same lines across the tiles, chip or not
    for (const part of ['.gap-amount', '.gap-side']) {
      const lines = await tiles.locator(part).evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2)));
      expect(new Set(lines).size, part).toBe(1);
    }
    // a tile opens its family: its figures, then each of its funds
    await tiles.nth(0).click();
    const sheet = dialog(page), core = result.positions.filter((p) => p.sleeve === sleeves[0].key);
    await expect(sheet.getByRole('heading', { name: sleeves[0].label })).toBeVisible();
    // the family's money is named at its close, beside fund cards at the live prices (17 Dec 2026, review I1)
    await expect(sheet.locator('.fact dt')).toHaveText(['Value at the 01 Feb close', 'Weight', 'Target', 'Gap', ...core.map((p) => (p.label ? `${p.ticker} ${p.label}` : p.ticker))]);
    await page.keyboard.press('Escape');
    // the dark scheme: the same chip, the tile a tint of its family on the dark card
    await page.evaluate(() => { document.documentElement.dataset.scheme = 'dark'; });
    expect((await style(block.locator('.mix-card'))).background).toBe('rgb(17, 21, 29)');
    const chip = block.locator('[data-gap="under"] .gap-amount').first(), chipKey = sleeves[await tiles.evaluateAll((els) => els.findIndex((el) => el.querySelector('[data-gap="under"]')))].key;
    expect(await style(chip)).toMatchObject({ background: COLOR[chipKey], color: 'rgb(255, 255, 255)' });   // brighter than the deep shade, to stand out on the dark tile
    expect((await style(tiles.nth(0))).color).toBe(await page.evaluate(() => getComputedStyle(document.body).color));
  });

  test('Today\'s mix: its bars grow in when the mix is new, not each time Today is drawn again', async ({ page }) => {
    await openToday(page, 'light');
    await expect(page.locator('.mix[data-grow]')).toHaveCount(1);
    expect(await page.locator('.mix-bar').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('mix-wipe');
    await tab(page, 'Portfolio').click();
    await tab(page, 'Today').click();
    await expect(page.locator('.mix')).toHaveCount(1);
    await expect(page.locator('.mix[data-grow]')).toHaveCount(0);
  });

  test('once the month is done, the card shows the next buy (B, 16 Dec 2026): the engine\'s orders for next month\'s amount at today\'s prices, each opening its inputs, and no button', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    const files = demoFiles(BUY_DAY), now = compute(files, files.buys, BUY_DAY).result;
    await page.getByRole('button', { name: 'See Orders' }).click();
    await page.getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    // what the app records for "All Filled", and the engine's next buy on those holdings
    const action = now.action[0];
    const buys = [...files.buys, ...now.buy_plan.map((o, i) => ({ id: `filled${i}`, date: action.today_iso, ticker: o.ticker, shares: o.shares, price: o.limit, fee: action.fee_usd, how: 'filled' }))];
    const done = compute(files, buys, BUY_DAY).result.action[0];
    expect(done.state).toBe('done');
    const next = /** @type {NonNullable<ReturnType<typeof nextBuy>>} */ (nextBuy(files, buys, BUY_DAY, done.amount_usd));
    expect(next.orders.length).toBeGreaterThan(0);
    const header = page.locator('header.decision');
    await expect(header.locator('[data-fact="state"]')).toHaveText('Buy on 01 Mar');
    await expect(header.locator('.decision-detail')).toHaveText(`Monday, 01 Mar 2027. At today\u2019s prices, ${next.orders.length} ${next.orders.length === 1 ? 'order' : 'orders'} to the ${next.orders.length === 1 ? 'fund' : 'funds'} furthest under target.`);
    await expect(header.locator('[data-next-order]')).toHaveCount(next.orders.length);
    expect(await header.locator('[data-next-order]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-next-order')))).toEqual(next.orders.map((o) => o.ticker));
    await expect(header.locator('[data-next-order] .order-sum .figure-button')).toHaveText(next.orders.map((o) => usd(o.cost)));
    await expect(header.locator('[data-fact="next-total"]')).toHaveText(usd(next.total.spend + next.total.fees));
    await expect(header.locator('.orders-foot .quiet').first()).toHaveText(`Fees about ${usd(next.total.fees)}`);
    // nothing to act on until the window opens: no button but the figures, and no brass action
    await expect(header.locator('button:not(.figure-button)')).toHaveCount(0);
    await expect(page.locator('.orders-card')).toHaveCount(0);
    // each figure opens its inputs, with the note that the orders can change
    await header.locator('[data-fact="next-total"]').click();
    const sheet = page.getByRole('dialog', { name: 'Next buy total' });
    await expect(sheet).toContainText(usd(next.total.amount));
    await expect(sheet).toContainText('The orders can change until the window opens');
    await sheet.getByRole('button', { name: 'Close' }).click();
    await header.locator('[data-next-order] .order-sum .figure-button').first().click();
    await expect(page.getByRole('dialog', { name: `${next.orders[0].ticker} order` })).toContainText('Limit');
  });

  test('a day London is closed inside the window (B, 16 Dec 2026): "Buy now" stays, and the line under it names the next session', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2027-01-02T09:00:00Z'));   // Saturday, with New Year's Day closed before it
    await page.goto('./?demo=1');
    await expect(fact(page, 'state')).toHaveText('Buy now');
    await expect(page.locator('.decision-detail')).toHaveText('London is closed today. Next session Monday, 04 Jan 2027.');
    await expect(page.locator('.orders-card')).toBeVisible();
  });

  for (const [width, height] of [[390, 844], [375, 812]]) {
    test(`Today's mix on a done month (B, 13 Dec 2026): the open dips come first, still on the first screen, and the mix last, at ${width} px`, async ({ page }) => {
      // 375 px added on 16 Dec 2026, when the next buy made the card above the dips taller: the narrowest phone too
      await page.setViewportSize({ width, height });
      await openToday(page, 'light');
      await doneForTheMonth(page);
      const today = page.locator('[data-view="today"]');
      expect(await today.locator(':scope > section').evaluateAll((els) => els.map((el) => el.className))).toEqual(['value-block', 'dips-block', 'mix-block']);
      await expect(today.locator('.dips-block .dip-card').first()).toBeVisible();
      // the dips' heading and the top of their first card show before any scrolling, above the tab bar
      const bar = /** @type {{ y: number }} */ (await page.getByRole('navigation', { name: 'Main' }).boundingBox());
      const card = /** @type {{ y: number }} */ (await today.locator('.dip-card').first().boundingBox());
      expect(card.y).toBeLessThan(bar.y);
    });
  }

  test('Dips: on opening, the deepest dip alone is the ink card; each dip says its suggested extra and shares in a panel under the drop', async ({ page }) => {
    await openScreen(page, 'light', 'dips');
    const files = demoFiles(BUY_DAY), dips = compute(files, files.buys, BUY_DAY).result.dips;
    expect(dips.length).toBeGreaterThan(1);
    const cards = page.locator('[data-dip]');
    await expect(cards).toHaveCount(dips.length);
    await expect(cards.first()).toHaveAttribute('data-dip', dips[0].ticker);
    expect(dips[0].level).toBe(Math.max(...dips.map((d) => d.level)));
    await expect(cards.first()).toHaveClass(/ink-card/);
    expect((await style(cards.first())).background).toBe(INK);
    for (const card of (await cards.all()).slice(1)) {
      await expect(card).not.toHaveClass(/ink-card/);
      expect((await style(card)).background).toBe('rgb(255, 255, 255)');
    }
    for (const [i, d] of dips.entries()) {
      const panel = cards.nth(i).locator('.dip-extra');
      await expect(panel.locator('[data-extra]')).toHaveText(d.no_extra ? /^None: / : /^\$[\d,]+( to \$[\d,]+)?$/);
      if (!d.no_extra) await expect(panel.locator('.dip-shares')).toHaveText(/^\d+( to \d+)? shares at a \$[\d.,]+ limit$/);
      // the panel comes after the drop and before the levels
      const order = await cards.nth(i).evaluate((el) => ['.dip-drop', '.dip-extra', '.steps'].map((s) => [...el.querySelectorAll('*')].indexOf(/** @type {Element} */ (el.querySelector(s)))));
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }
    // on a white card the current level is solid ink and a reached one a light tint; on the ink card, the dark scheme's levels
    const white = cards.nth(1);
    expect(await style(white.locator('.step[data-current="yes"]'))).toMatchObject({ background: INK, color: 'rgb(255, 255, 255)' });
    expect((await style(cards.first().locator('.step[data-current="yes"]'))).background).toBe('rgb(42, 49, 64)');
  });

  /** @param {Page} page @param {number} i  scrolls the page so that the dip's card covers the line 40% down the screen */
  const bringToLine = (page, i) => page.locator('[data-dip]').nth(i).evaluate((el) => scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.3));
  /** @param {Page} page @param {number} i */
  const inkOn = async (page, i) => {
    const cards = page.locator('[data-dip]');
    for (let n = 0; n < await cards.count(); n++) await expect(cards.nth(n)).toHaveClass(n === i ? /ink-card/ : /^(?!.*ink-card)/);
  };

  test('Dips (B, 13 Dec 2026): the ink card follows the reader, from the deepest dip at the top to the dip in view, and back', async ({ page }) => {
    await openScreen(page, 'light', 'dips');
    const cards = page.locator('[data-dip]');
    expect(await cards.count()).toBeGreaterThan(1);
    await inkOn(page, 0);
    await bringToLine(page, 1);
    await inkOn(page, 1);
    await expect.poll(async () => (await style(cards.nth(1))).background).toBe(INK);
    await expect.poll(async () => (await style(cards.first())).background).toBe('rgb(255, 255, 255)');
    // the foot of the page: the last dip, however short it is
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await inkOn(page, (await cards.count()) - 1);
    await page.evaluate(() => scrollTo(0, 0));
    await inkOn(page, 0);
    // a new screen starts again from the top: the deepest dip
    await bringToLine(page, 1);
    await inkOn(page, 1);
    await tab(page, 'Portfolio').click();
    await tab(page, 'Dips').click();
    await inkOn(page, 0);
    // its colors change over a quarter second, and at once under Reduce Motion
    expect(await cards.first().evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0\.24s/);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await cards.first().evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s/);
  });

  test('Dips (B, 13 Dec 2026): "I Bought Some" is filled, ink with white lettering on a white card and light grey with ink lettering on the ink card', async ({ page }) => {
    await openScreen(page, 'light', 'dips');
    const button = (/** @type {number} */ i) => page.locator('[data-dip]').nth(i).getByRole('button', { name: 'I Bought Some' });
    const GREY = 'rgb(211, 215, 222)';
    expect(await style(button(0))).toMatchObject({ background: GREY, color: 'rgb(10, 13, 19)' });
    expect(await style(button(1))).toMatchObject({ background: INK, color: 'rgb(255, 255, 255)' });
    // they trade places with the ink card
    await bringToLine(page, 1);
    await inkOn(page, 1);
    await expect.poll(async () => (await style(button(0))).background).toBe(INK);
    await expect.poll(async () => (await style(button(1))).background).toBe(GREY);
    // a full-width button, as tall as the app's other buttons
    const box = /** @type {{ width: number, height: number }} */ (await button(0).boundingBox()), card = /** @type {{ width: number }} */ (await page.locator('[data-dip]').first().boundingBox());
    expect(box.width).toBeGreaterThan(card.width - 40);
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  test('the dark scheme has no ink card on Portfolio or Dips: the value and the deepest dip are cards like the others', async ({ page }) => {
    await openScreen(page, 'dark', 'portfolio');
    const plain = { background: 'rgb(17, 21, 29)', shadow: 'none' };
    expect(await style(page.locator('.value-card'))).toMatchObject(plain);
    await tab(page, 'Dips').click();
    for (const card of await page.locator('[data-dip]').all()) expect(await style(card)).toMatchObject(plain);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(10, 13, 19)');
    // scrolling moves nothing that can be seen; "I Bought Some" is light grey with ink lettering on every card, as on the light scheme's ink card
    await bringToLine(page, 1);
    await inkOn(page, 1);
    await page.waitForTimeout(300);   // past the quarter second a change of colors would take
    for (const card of await page.locator('[data-dip]').all()) {
      expect(await style(card)).toMatchObject(plain);
      expect(await style(card.getByRole('button', { name: 'I Bought Some' }))).toMatchObject({ background: 'rgb(211, 215, 222)', color: 'rgb(10, 13, 19)' });
    }
  });

  test('the dark scheme\'s header is the same on a day with no buy due: on the page, not a card', async ({ page }) => {
    await openToday(page, 'dark');
    const before = await style(page.locator('header.decision'));
    await doneForTheMonth(page);
    const after = await style(page.locator('header.decision'));
    expect(after).toEqual(before);
    expect(after).toMatchObject({ background: 'rgba(0, 0, 0, 0)', shadow: 'none' });
    expect(await style(page.locator('.daymarks [data-kind="next"] .daymark'))).toMatchObject({ background: BRASS, color: 'rgb(10, 13, 19)' });
  });

  test('the dark scheme is as it was: a plain card with no shadow, a brass current tab with no dot, a brass buying day', async ({ page }) => {
    await openToday(page, 'dark');
    const card = await style(page.locator('.orders-card'));
    expect(card).toMatchObject({ background: 'rgb(17, 21, 29)', color: 'rgb(242, 244, 248)', shadow: 'none' });
    expect((await style(tab(page, 'Today'))).color).toBe(BRASS);
    expect((await style(tab(page, 'Today').locator('span').first(), '::before')).width).toBe('0px');
    expect(await style(page.locator('.daymarks [data-kind="today"] .daymark'))).toMatchObject({ background: BRASS, color: 'rgb(10, 13, 19)' });
    expect((await style(page.locator('.wordmark span'))).color).toBe(BRASS);
    expect(await style(page.getByRole('button', { name: 'See Orders' }))).toMatchObject({ background: BRASS, color: 'rgb(10, 13, 19)' });
  });
});

test.describe('the polish round of 12 Dec 2026', () => {
  test('one pill for each fund named, on every screen: Today, the orders, Portfolio, Dips and Activity', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    const files = demoFiles(BUY_DAY), result = compute(files, files.buys, BUY_DAY).result;
    const label = (/** @type {string} */ t) => /** @type {string} */ (files.plan.find((/** @type {any} */ p) => p.ticker === t)?.label);
    // Today: each order row is the pill, then the fund's name
    for (const o of result.buy_plan) {
      const row = page.locator(`[data-order="${o.ticker}"]`);
      await expect(row.locator('[data-pill]')).toHaveText([o.ticker]);
      await expect(row.locator('.fund-label')).toHaveText(label(o.ticker));
    }
    await page.getByRole('button', { name: 'See Orders' }).click();
    for (const o of result.buy_plan) await expect(dialog(page).locator(`[data-ticket="${o.ticker}"] [data-pill]`)).toHaveText([o.ticker]);
    await page.keyboard.press('Escape');
    await tab(page, 'Portfolio').click();
    for (const p of result.positions) await expect(page.locator(`[data-holding="${p.ticker}"] [data-pill]`)).toHaveText([p.ticker]);
    await tab(page, 'Dips').click();
    for (const d of result.dips) await expect(page.locator(`[data-dip="${d.ticker}"] [data-pill]`)).toHaveText([d.ticker]);
    await tab(page, 'Activity').click();
    const rows = page.locator('[data-purchase]');
    await expect(rows).toHaveCount(files.buys.length);
    for (const row of await rows.all()) await expect(row.locator('[data-pill]')).toHaveCount(1);
    // once the month is done, Today shows the dips as small cards, each with its pill
    await tab(page, 'Today').click();
    await page.getByRole('button', { name: 'See Orders' }).click();
    await page.getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('.dip-card').first()).toBeVisible();
    for (const card of await page.locator('.dip-card').all()) { await expect(card.locator('[data-pill]')).toHaveCount(1); await expect(card.locator('.step')).toHaveCount(3); }
    // a pill of one fund is the same color wherever it is
    await expect(page.locator('img, [data-badge]')).toHaveCount(0);
  });

  test('the portfolio value is shown in whole dollars on Today and on Portfolio; the sheet behind it has the cents', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    const files = demoFiles(BUY_DAY), total = compute(files, files.buys, BUY_DAY).result.summary[0].total;
    expect(usd(total)).toMatch(/\.\d\d$/);
    expect(Math.round(total)).not.toBe(total);            // the demo's value has cents to drop
    const whole = usd(total, 0);
    expect(whole).toBe(`$${Math.round(total).toLocaleString('en-US')}`);
    for (const name of ['Today', 'Portfolio']) {
      await tab(page, name).click();
      await expect(fact(page, 'value')).toHaveText(whole);
      // the rolling digits show the same figure: no dot, no cents
      await expect(page.locator('.hero-button .roll-digits')).toHaveText(new RegExp(`^${whole.replace(/\d/g, '\\d+').replace('$', '\\$')}$`));
      expect(await page.locator('.hero-button .roll-digit').count()).toBe(whole.replace(/\D/g, '').length);
      await page.getByRole('button', { name: `Portfolio value, ${whole}` }).click();
      await expect(dialog(page).locator('.fact', { hasText: 'Total' }).locator('dd')).toHaveText(usd(total));
      await page.keyboard.press('Escape');
      await expect(dialog(page)).toHaveCount(0);
    }
  });
});

test.describe('the second polish round of 12 Dec 2026', () => {
  test('Info groups Monthly amount, Data status and Versions in cards like its other rows', async ({ page }) => {
    await setUp(page);
    await tab(page, 'Info').click();
    const card = (/** @type {import('@playwright/test').Locator} */ el) => el.evaluate((n) => { const c = getComputedStyle(n); return [c.backgroundColor, c.borderTopLeftRadius, c.borderTopWidth].join(' '); });
    const rows = await card(page.locator('.row-group').first());
    for (const [group, ids] of /** @type {Array<[string, string[]]>} */ ([['monthly', ['monthly', 'token-age']], ['data-status', ['prices-as-of', 'last-job', 'last-sync', 'waiting', 'stale', 'held', 'review']], ['versions', ['rules-version', 'app-commit']]])) {
      const el = page.locator(`[data-group="${group}"]`);
      expect(await card(el), group).toBe(rows);
      for (const id of ids) await expect(el.locator(`[data-fact="${id}"]`)).toBeVisible();
      // a name on the left, its value on the right, a line between rows and none under the last
      const lines = await el.locator('.fact').evaluateAll((all) => all.map((n) => [parseFloat(getComputedStyle(n).borderTopWidth), parseFloat(getComputedStyle(n).borderBottomWidth)]));
      expect(lines[0]).toEqual([0, 0]);
      for (const l of lines.slice(1)) expect(l).toEqual([1, 0]);
    }
    await expect(fact(page, 'monthly')).toHaveText(usd(demo.settings.monthly_usd, 0));
    // nothing on Info is left as a bare list outside a card
    await expect(page.locator('[data-view="info"] > dl.facts')).toHaveCount(0);
    expect(await page.locator('[data-view="info"]').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test('Portfolio says the gain "overall", and the glossary names IBKR\'s price, never the ask', async ({ page }) => {
    await page.goto('./?demo=1');
    await tab(page, 'Portfolio').click();
    await expect(fact(page, 'gain')).toHaveText(/ overall$/);
    await expect(page.locator('[data-view="portfolio"]')).not.toContainText('since purchase');
    await tab(page, 'Info').click();
    await page.locator('[data-row="glossary"]').click();
    await expect(dialog(page)).toContainText('IBKR\u2019s price now');
    await expect(dialog(page)).not.toContainText(/\bask\b/i);
  });
});
