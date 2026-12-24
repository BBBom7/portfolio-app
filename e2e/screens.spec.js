// The six screens as B uses them: every Phase 3 function reachable, every figure opening what is behind it,
// the month's orders marked filled from the sheet, and the deferred minors M2 and M8.
import { test, expect, app, openOrders, setUp, unlock, setHidden, choosePassphrase, enterToken, addPurchase, demo, VALUE, NOW, TOKEN } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute, nextBuy, liveFigures } from '../app/js/model.js';
import { usd, percent, day as dayWords } from '../app/js/format.js';
import { columns } from '../app/js/chart.js';
import { priceNow } from '../app/js/prices.js';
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
      // the orders sheet, from the notice on Today: the day-marks read as one picture, by their label
      await tab(page, 'Today').click();
      const sheet = await openOrders(page);
      expect(await strays(), 'the orders sheet').toEqual([]);
      await expect(sheet.getByRole('img', { name: /^(January|February|March) 1 to 7\./ })).toBeVisible();
      await sheet.getByRole('button', { name: 'Close' }).click();
      await expect(dialog(page)).toHaveCount(0);
      if (when === BUY_DAY) {
        // and once the month is done, the next orders
        await (await openOrders(page)).getByRole('button', { name: 'All Filled' }).click();
        await page.getByRole('button', { name: 'Close' }).click();
        await expect(page.locator('[data-fact="state"]')).toHaveText(/^Next buy on /);
        const next = await openOrders(page);
        await expect(next.locator('[data-next-order]').first()).toBeVisible();
        expect(await strays(), 'the next orders').toEqual([]);
        await next.getByRole('button', { name: 'Close' }).click();
        await expect(dialog(page)).toHaveCount(0);
      }
      expect(seen, 'the screens have lists to check').toBeGreaterThan(10);
      await tab(page, 'Dips').click();
      await expect(page.getByRole('img', { name: /^Down [\d.]+% over / }).first()).toBeVisible();
    });
  }
});

test.describe('the moves on Today', () => {
  const MINUS = '\u2212';
  /** An amount as the screen and a sheet write it. @param {number} n */
  const signed = (n) => `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`;
  /** @param {string} s */
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  /** A row of the open sheet, by its label. @param {Page} page @param {string} label */
  const row = (page, label) => dialog(page).locator('.fact', { has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd');
  /** Opens the sheet behind the value. @param {Page} page */
  const openValue = (page) => page.locator('[data-hero]').getByRole('button', { name: /^Portfolio value, / }).click();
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
      // the day's move is the second figure under the headline, named by its close (option C, 17 Dec 2026; the look of 18 Dec)
      const tile = fact(page, 'move-day');
      await expect(page.locator('[data-day-title]')).toHaveText(`On ${last}`);
      await expect(fact(page, 'day-move')).toHaveText(signed(day.usd));
      await expect(tile).toHaveClass(day.usd >= 0 ? /gain/ : /loss/);
      await expect(tile.locator('svg.arrow')).toHaveCount(1);   // the direction is never color alone
      // behind it: the two values, what was paid in between, and the move, by the rule the weekly summary shares
      await tile.click();
      await expect(dialog(page)).toHaveAccessibleName(`Move on ${last}`);
      // every row, in order (review M5): the two values, what was paid in between, and the move
      await expect(dialog(page).locator('dt')).toHaveText([`Value on ${dayWords(day.to)}`, `Value on ${dayWords(day.from)}`, 'Paid in since then', 'Move']);
      await expect(dialog(page).locator('dd')).toHaveText([usd(day.toValue), usd(day.fromValue), usd(day.paidIn), signed(day.usd)]);
      // then each owned fund's part, ranked by its price's move, as the columns are (B, 22 Dec 2026)
      const change = (/** @type {string} */ t) => { const [prev, now] = files.prices.funds[t].slice(-2); return now[2] / prev[2] - 1; };
      const parts = liveFigures(files, files.buys, {}).funds.filter((f) => f.shares > 0).sort((a, b) => change(b.ticker) - change(a.ticker));
      await expect(dialog(page).locator('.rank-name b')).toHaveText(parts.map((f) => f.ticker));
      await expect(dialog(page).locator('.rank-sum small')).toHaveText(parts.map((f) => signed(f.move)));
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
    await expect(fact(page, 'day-move')).toHaveText(signed(day.usd));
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
    test(`on ${when}: "${cap(day)}" over the day's move and "${cap(month)}" behind the value, and the sheets' titles say the same`, async ({ page }) => {
      await page.clock.setSystemTime(new Date(moment));
      await page.goto('./?demo=1');
      await expect(page.locator('[data-day-title]')).toHaveText(cap(day));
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
    // (polish round, W3), and past the usual 30 with them. The time is raised; every check stays. On Today (18 Dec
    // 2026) the figures are the headline, the value, the day's move, a range's move, and a column for each fund.
    test.setTimeout(60_000);
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    let opened = 0;
    // a column on Today and a fund's card on Portfolio open the fund's own page (18 Dec 2026), which is walked last
    for (const name of ['Today', 'Portfolio', 'Dips', 'Activity', 'Fund']) {
      if (name === 'Fund') await page.evaluate(() => { location.hash = '#fund/DEMA'; }); else await tab(page, name).click();
      await expect(page.locator(`[data-view="${name.toLowerCase()}"]`)).toBeVisible();
      if (name === 'Today') { await page.locator('[data-range="1W"]').click(); await expect(page.locator('[data-fact="move-range"]')).toBeVisible(); }
      // the projection's card opens the planner, a page of its own with its own tests (24 Dec 2026)
      // the fund's yearly cost opens the fund's details, where it is entered: that sheet has its own test
      const figures = page.locator('main').locator('.figure-button:not([data-fact="fund-cost"]), .family-head, [data-mix-open]');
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
    expect(opened).toBeGreaterThanOrEqual(30);   // one fewer than before the projection's card opened a page (24 Dec 2026)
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
    // Today carries the notice alone: the orders are on the sheet it opens (18 Dec 2026)
    await expect(fact(page, 'state')).toHaveText('Buying window open');
    await expect(page.locator('[data-view="today"]').locator('[data-order], [data-ticket]')).toHaveCount(0);
    const sheet = await openOrders(page);
    await expect(sheet).toHaveAccessibleName('February orders');
    await expect(sheet.locator('[data-ticket]')).toHaveCount(orders.length);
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
    // back on Today the window is still open: part of the month is left; opened again, the sheet shows the order filled, and Undo takes it back
    await tab(page, 'Today').click();
    await expect(fact(page, 'state')).toHaveText('Buying window open');
    await openOrders(page);
    await expect(sheet.locator('[data-orders-line]')).toHaveText(/^\$[\d,]+ left\. Limit prices come from the 01 Feb 2027 close\.$/);
    await expect(ticket.locator('[data-done]')).toHaveText(/^Filled: /);
    await expect(sheet.locator('[data-ticket]')).toHaveCount(orders.length);
    await ticket.getByRole('button', { name: /^Undo/ }).click();
    await expect.poll(() => (/** @type {any[]} */ (github.file('data/buys.json'))).some((b) => b.id === mine.id)).toBe(false);
    await expect(ticket.locator('.ticket-body')).toBeVisible();

    await sheet.getByRole('button', { name: 'All Filled' }).click();
    await expect.poll(() => (/** @type {any[]} */ (github.file('data/buys.json'))).filter((b) => b.date === '2027-02-02' && b.how === 'filled').length).toBe(orders.length);
    // nothing is left to fill: the brass button goes, and the notice behind the sheet already names the next buy
    await expect(sheet.locator('[data-all-filled]')).toBeHidden();
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(fact(page, 'state')).toHaveText('Next buy on 01 Mar');
    // the focus goes back to the notice, which was drawn again while the sheet was open
    await expect(page.locator('[data-open-orders]')).toBeFocused();
    await tab(page, 'Activity').click();
    await expect(page.locator('[data-month="2027-02"] [data-purchase]')).toHaveCount(orders.length);
    // a row is the fund's tile, its ticker and the day, then the shares, the price and the fee; it opens the purchase
    const row = page.locator(`[data-month="2027-02"] [data-purchase]`).first();
    const ticker = (await row.locator('[data-ticker]').textContent()) ?? '';
    await expect(row.locator('[data-tile]')).toHaveAttribute('data-tile', ticker);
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
    await expect(page.getByRole('switch', { name: /Dip bonus/ })).not.toBeChecked();
  });

  test('the sheet never outlives the screen under it: it is covered while the page is hidden, and gone after a lock', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    await openOrders(page);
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
    await page.locator('.family-head').first().click();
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
    await expect(page.getByRole('switch', { name: /Dip bonus/ })).toBeChecked();
    // the fund is carried in the app, never in the address
    expect(page.url()).not.toContain(d.ticker);
    expect(new URL(page.url()).hash).toBe('#purchase/new');
  });

  // Found by a fresh reader on 18 Dec 2026: the line under the headline had lost its styles with Today's decision header,
  // whose classes it shared, and sat in the text color against the first card.
  test('the line under Dips\' headline is quiet, and the first card stands off it', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    await tab(page, 'Dips').click();
    const line = page.locator('[data-view="dips"] .page-line');
    await expect(line).toHaveText('Extra cash is optional. One dip bonus a month.');
    expect(await line.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(142, 152, 169)');
    const under = /** @type {{ y: number, height: number }} */ (await line.boundingBox()), card = /** @type {{ y: number }} */ (await page.locator('[data-dip]').first().boundingBox());
    expect(card.y - (under.y + under.height)).toBeGreaterThanOrEqual(16);
    // and the headline stands off the name above it
    const head = /** @type {{ y: number }} */ (await page.locator('[data-fact="dips-state"]').boundingBox()), name = /** @type {{ y: number, height: number }} */ (await page.locator('.shell > header').boundingBox());
    expect(head.y - (name.y + name.height)).toBeGreaterThanOrEqual(12);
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

  test('with no dip open, Dips says so and Today shows no dips row or dot', async ({ page, github }) => {
    // prices that have not fallen: every fund's series is flattened to its last close
    const flat = { ...demo.prices, funds: Object.fromEntries(Object.entries(demo.prices.funds).map(([t, rows]) => [t, /** @type {any[]} */ (rows).map((r) => [r[0], /** @type {any[]} */ (rows).at(-1)[2], /** @type {any[]} */ (rows).at(-1)[2], r[3]])])) };
    github.setFile('data/prices.json', flat);
    await setUp(page);
    await expect(page.locator('[data-row="mix"]')).toBeVisible();   // the other row is there
    await expect(page.locator('[data-row="dips"]')).toHaveCount(0);
    await expect(page.locator('.tab-dot')).toHaveCount(0);
    await tab(page, 'Dips').click();
    await expect(fact(page, 'dips-state')).toHaveText('No dips open');   // draft G's words (18 Dec 2026)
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
  test('nothing offers official logos, a tile is its group\'s color, and the page\'s policy refuses a picture from any other host', async ({ page, seen }) => {
    await setUp(page);
    for (const name of ['Portfolio', 'Activity', 'Dips', 'Today']) {
      await tab(page, name).click();
      await expect(page.locator('[data-tile]').first()).toBeVisible();
      await expect(page.locator('img, [data-badge], [data-logo]')).toHaveCount(0);
    }
    await tab(page, 'Portfolio').click();
    await expect(page.locator('[data-holding="DEMA"] [data-tile]')).toHaveAttribute('data-group', 'core');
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

  // The colors file (18 Dec 2026) gave each fund a color of its own until B picked a color for each group (22 Dec 2026).
  test('the colors file a workspace still holds is not asked for, and every tile is its group\'s color', async ({ page, github }) => {
    github.setFile('data/badges.json', { funds: { DEMA: { color: 'rose' } } });
    await setUp(page);
    await tab(page, 'Portfolio').click();
    for (const [ticker, group, color] of [['DEMA', 'core', 'rgb(28, 117, 214)'], ['DEMC', 'growth', 'rgb(20, 129, 139)'], ['DEMF', 'theme', 'rgb(117, 87, 201)']]) {
      const el = page.locator(`[data-holding="${ticker}"] [data-tile]`);
      await expect(el).toHaveAttribute('data-group', group);
      expect(await el.evaluate((n) => getComputedStyle(n).backgroundColor)).toBe(color);
    }
    expect(github.log.filter((r) => r.path.includes('badges'))).toEqual([]);
    await expect(page.locator('.notices li')).toHaveCount(0);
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
    // the columns do not grow, the tab bar's lens does not slide, and nothing gives under a press
    await page.locator('[data-show="day"]').click();   // other columns, which would grow in
    await expect(page.locator('.cols[data-grow] .col-bar').first()).toBeAttached();
    expect(await page.locator('.cols .col-bar').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    for (const part of ['.tab-lens', '.tab', '.chip', '.pick button', '.row']) expect(await page.locator(part).first().evaluate((el) => getComputedStyle(el).transitionDuration), part).toBe('0s');
    expect(await (await openOrders(page)).evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
  });
});

test.describe('the buying session', () => {
  const caption = (/** @type {Page} */ page) => page.locator('.window-caption');

  // The session is said under the day-marks, which are on the orders sheet since 18 Dec 2026. The sheet stays open
  // through the day here, and its line follows the clock.
  test('on a buying day the orders sheet says when the session opens, that it is open and until when, and goes quiet when it closes', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2027-02-02T09:00:00Z'));   // a Tuesday morning in London, winter time
    await page.goto('./?demo=1');
    await expect(page.locator('[data-view="today"] .window-caption')).toHaveCount(0);   // not on Today
    await openOrders(page);
    await expect(caption(page)).toHaveText('Opens today at 18:30, Muscat time.');
    await expect(caption(page).locator('.open-dot')).toHaveCount(0);

    await page.clock.fastForward('05:31:00');   // 14:31 in London: the timer has drawn the marks again, under the open sheet's title
    await expect(caption(page)).toHaveText('Open now until 20:15, Muscat time.');
    await expect(dialog(page)).toBeVisible();   // the sheet was not closed to say so
    const dot = caption(page).locator('.open-dot');
    await expect(dot).toHaveCount(1);
    expect(await dot.evaluate((el) => { const p = document.createElement('span'); document.body.append(p); p.style.color = getComputedStyle(document.documentElement).getPropertyValue('--brand-dot'); const brass = getComputedStyle(p).color; p.remove(); return getComputedStyle(el).backgroundColor === brass; })).toBe(true);

    await page.clock.fastForward('01:45:00');   // 16:16 in London
    await expect(caption(page)).toHaveCount(0);   // nothing to say under the marks once the session is over
    await expect(page.locator('[data-window-key]')).toHaveText('Buying window, 01 to 07 Feb');
  });

  test('the session is not mentioned once the month is done, or when today is not a buying day', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2027-02-02T15:00:00Z'));
    await page.goto('./?demo=1');
    const sheet = await openOrders(page);
    await expect(caption(page)).toHaveText('Open now until 20:15, Muscat time.');
    await sheet.getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(fact(page, 'state')).toHaveText('Next buy on 01 Mar');
    // the next buy's sheet says the day and the orders: next month's marks carry no session (B, 16 Dec 2026)
    await openOrders(page);
    await expect(page.locator('[data-window]')).toHaveAttribute('data-window', '2027-03');
    await expect(caption(page)).toHaveCount(0);

    // 10 Feb, a Wednesday with London open, but the window closed on the 7th: the late month shows no session
    await page.clock.setSystemTime(new Date('2027-02-10T15:00:00Z'));
    await page.goto('./?demo=1');
    await expect(fact(page, 'state')).toHaveText('Buy now');
    await openOrders(page);
    await expect(page.locator('[data-window]')).toHaveAttribute('data-window', '2027-02');
    await expect(caption(page)).toHaveCount(0);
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
    await expect(themeColor(page)).toHaveAttribute('content', '#05070B');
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
    await expect(page.getByRole('dialog', { name: 'Rules' }).locator('a.rule-link')).toHaveCount(12);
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
  /** Ink as the light scheme letters in it; the ink card's own ground, the dark scheme's; the light scheme's brass, and the dark scheme's. */
  const INK = 'rgb(11, 14, 20)', CARD = 'rgb(5, 7, 11)', BRASS = 'rgb(231, 180, 91)', DARK_BRASS = 'rgb(239, 184, 79)';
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

  // Direction 8, "Ink hero card" (B, 12 Dec 2026), as draft G of 18 Dec 2026 carries it to Today: the overall gain and
  // its line are the one dark object on the light page.
  test('Today: the overall gain and its line are the one ink card on the light page, with the dark scheme\'s colors inside it; the notice, the columns and the rows are light', async ({ page }) => {
    await openToday(page, 'light');
    const hero = page.locator('[data-hero]');
    await expect(hero).toHaveClass(/ink-card/);
    const drawn = await style(hero);
    expect(drawn).toMatchObject({ background: CARD, color: 'rgb(245, 247, 250)', shadow: 'none' });
    expect(await hero.evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe('28px');
    // it reaches 12 points from each edge of the screen, and its line keeps to the card's own margins (B, 18 Dec 2026)
    const box = /** @type {{ x: number, width: number }} */ (await hero.boundingBox()), plot = /** @type {{ x: number, width: number }} */ (await hero.locator('.gain-plot').boundingBox());
    expect([box.x, box.width]).toEqual([12, 393 - 24]);
    expect([plot.x, plot.width]).toEqual([box.x + 20, box.width - 40]);
    // inside it: the dark scheme's own loss and gain, its quiet text, and its raised step under the chip in use
    expect((await style(hero.locator('.lead-figure'))).color).toBe('rgb(255, 92, 98)');   // the demo is a little under the money put in
    expect((await style(hero.locator('[data-fact="move-day"]'))).color).toBe('rgb(31, 219, 139)');
    expect((await style(hero.locator('.lead-label'))).color).toBe('rgb(142, 152, 169)');
    expect((await style(hero.getByRole('button', { name: /^Portfolio value, / }))).color).toBe('rgb(245, 247, 250)');
    await expect.poll(() => style(hero.locator('.chip[aria-pressed="true"]'))).toMatchObject({ background: 'rgb(26, 32, 44)', color: 'rgb(245, 247, 250)' });   // once its colors have settled
    expect(await hero.locator('.gain-stroke').evaluate((el) => getComputedStyle(el).stroke)).toBe('rgb(255, 92, 98)');   // the dark scheme's loss: the demo ends under the money put in
    // one ink object: the page, the notice, the columns' amounts and the rows are the light scheme's
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(237, 239, 243)');
    await expect(page.locator('[data-view="today"] .ink-card')).toHaveCount(1);
    expect(await style(page.locator('[data-open-orders]'))).toMatchObject({ background: 'rgba(255, 255, 255, 0.8)', color: INK });   // white glass
    expect((await style(page.locator('.col-amount.gain').first())).color).toBe('rgb(4, 120, 87)');
    expect((await style(page.locator('.col-amount.loss').first())).color).toBe('rgb(185, 28, 28)');
    expect(await style(page.locator('[data-row="mix"]'))).toMatchObject({ background: 'rgb(255, 255, 255)', color: INK });
    expect((await style(page.locator('[data-by-fund] h2'))).color).toBe(INK);
  });

  test('the name\'s brass is the logo\'s, and the one brass button, on the orders sheet, keeps its ink lettering on the white sheet', async ({ page }) => {
    await openToday(page, 'light');
    expect((await style(page.locator('.shell > header .wordmark span'))).color).toBe('rgb(201, 154, 62)');
    await expect(page.locator('[data-view="today"] .primary')).toHaveCount(0);   // no brass button on Today
    const sheet = await openOrders(page);
    expect((await style(sheet)).background).toBe('rgb(255, 255, 255)');
    expect(await style(sheet.getByRole('button', { name: 'All Filled' }))).toMatchObject({ background: BRASS, color: INK });
    // a ticket is the page's own grey on the white sheet, its fields and "Mark Filled" white on it
    const ticket = sheet.locator('[data-ticket]').first();
    expect((await style(ticket)).background).toBe('rgb(237, 239, 243)');
    expect((await style(ticket.locator('.copy').first())).background).toBe('rgb(255, 255, 255)');
    expect(await style(ticket.locator('[data-fill]'))).toMatchObject({ background: 'rgb(255, 255, 255)', color: INK });
  });

  test('the tab in use is ink, heavier, on a soft lens, with no brass dot; the other tabs are quiet; the bar is frosted white', async ({ page }) => {
    await openToday(page, 'light');
    const label = tab(page, 'Today').locator('span').first();
    expect((await style(tab(page, 'Today'))).color).toBe(INK);
    expect(await tab(page, 'Today').evaluate((el) => getComputedStyle(el).fontWeight)).toBe('600');
    expect(await label.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('none');
    expect((await style(tab(page, 'Portfolio'))).color).toBe('rgba(11, 14, 20, 0.72)');   // 72% of the ink
    expect((await style(page.locator('.tab-lens'))).background).toBe('rgba(11, 14, 20, 0.07)');
    expect((await style(page.locator('.tab-pill'))).background).toBe('rgba(255, 255, 255, 0.8)');
    expect((await style(page.locator('.tab-dot'))).background).toBe(INK);
    // the bar floats: clear of both sides and of the bottom edge, over the page
    const bar = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('.tab-pill').boundingBox());
    expect([bar.x, bar.width, bar.height]).toEqual([14, 393 - 28, 64]);
    expect(852 - (bar.y + bar.height)).toBe(16);
  });

  /** Marks the month's orders filled, so Today is a day with no buy due. @param {Page} page */
  async function doneForTheMonth(page) {
    await (await openOrders(page)).getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('[data-fact="state"]')).toHaveText('Next buy on 01 Mar');
  }

  test('once the month is done Today is the same screen with another notice: the ink card stays the overall gain, and the orders sheet is white with nothing in brass', async ({ page }) => {
    await openToday(page, 'light');
    const before = await page.locator('[data-view="today"] > *').evaluateAll((els) => els.map((el) => el.classList[0]));
    await doneForTheMonth(page);
    expect(await page.locator('[data-view="today"] > *').evaluateAll((els) => els.map((el) => el.classList[0]))).toEqual(before);
    expect((await style(page.locator('[data-hero]'))).background).toBe(CARD);
    const sheet = await openOrders(page);
    expect((await style(sheet)).background).toBe('rgb(255, 255, 255)');
    expect(await sheet.evaluate((el, brass) => [el, ...el.querySelectorAll('*')].filter((n) => { const c = getComputedStyle(n); return c.backgroundColor === brass || c.boxShadow.includes(brass) || c.boxShadow.includes('rgb(217, 165, 74)'); }).length, BRASS)).toBe(0);
    expect((await style(sheet.locator('[data-next-order]').first())).background).toBe('rgb(237, 239, 243)');
    expect((await style(sheet.locator('[data-next-order] .figure-button').first())).color).toBe(INK);
  });

  test('on the narrowest phone the name and the longest notice share one line, each whole, on a buying day and once the month is done', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openToday(page, 'light');
    await expect(page.locator('[data-fact="state"]')).toHaveText('Buying window open');
    const fits = async () => {
      const name = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('.shell > header .wordmark').boundingBox());
      const pill = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('[data-open-orders]').boundingBox());
      expect(name.x).toBe(20);
      expect(Math.round(pill.x + pill.width)).toBe(375 - 14);   // the bar's controls sit 14 points from the screen's edge
      expect(pill.x).toBeGreaterThanOrEqual(name.x + name.width + 8);
      expect(pill.height).toBe(44);
      // the name and the notice share one line: their middles are level
      expect(Math.abs((name.y + name.height / 2) - (pill.y + pill.height / 2))).toBeLessThanOrEqual(8);
      // the notice's words are on one line, and nothing is squeezed out of the row
      expect(await page.locator('[data-fact="state"]').evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size; })).toBe(1);
      expect(await page.locator('.shell > header').evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    };
    await fits();
    // "Demo data" is said small under the name, so it takes no room from the notice
    const mark = /** @type {{ y: number }} */ (await page.locator('[data-demo]').boundingBox()), name = /** @type {{ y: number, height: number }} */ (await page.locator('.shell > header .wordmark').boundingBox());
    expect(mark.y).toBeGreaterThanOrEqual(name.y + name.height - 2);
    await doneForTheMonth(page);
    await fits();
  });

  /** @param {Page} page @param {'light' | 'dark'} choice @param {string} screen */
  async function openScreen(page, choice, screen) {
    await openToday(page, choice);
    await tab(page, screen === 'portfolio' ? 'Portfolio' : 'Dips').click();
    await expect(page.locator(`[data-view="${screen}"]`)).toBeVisible();
  }

  test('Portfolio: the value, the money put in and the mix are the ink card, the page a step darker than its white cards (B\'s choice "bold")', async ({ page }) => {
    await openScreen(page, 'light', 'portfolio');
    const value = page.locator('.value-card');
    await expect(value).toHaveClass(/ink-card/);
    expect(await style(value)).toMatchObject({ background: CARD, color: 'rgb(245, 247, 250)' });
    // inside it, the dark scheme's quiet text for the money put in, and the families' colors in the two bars
    expect((await style(value.locator('[data-fact="gain"]'))).color).toBe('rgb(142, 152, 169)');
    expect((await style(value.locator('[data-mix="target"] i').first())).background).toBe('rgb(28, 117, 214)');
    // one ink object: the S&P 500 row and the projection card are white on the darker page
    await expect(page.locator('[data-view="portfolio"] .ink-card')).toHaveCount(1);
    expect((await style(page.locator('.market-row'))).background).toBe('rgb(255, 255, 255)');
    expect((await style(page.locator('[data-proj-card]'))).background).toBe('rgb(255, 255, 255)');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(237, 239, 243)');
    // a fund's bar is its family's color, with the target an ink line across it
    const row = page.locator('[data-view="portfolio"] [data-holding][data-family="core"]').first();
    expect((await style(row.locator('.bar-fill'))).background).toBe('rgb(28, 117, 214)');
    expect((await style(row.locator('.bar-mark'))).background).toBe(INK);
  });

  // Draft G (B, 18 Dec 2026, Q3): a family is a heading with a dot of its color over its funds' cards, in place of the
  // full color bands of 13 Dec 2026; the mix is two bars of the families' colors.
  test('Portfolio\'s families (draft G): each a heading with its dot, share, target and gap over one white card a fund, the largest first, each on two lines: its value and gain, a bar in its family\'s color, and its weight against its target', async ({ page }) => {
    await openScreen(page, 'light', 'portfolio');
    const files = demoFiles(BUY_DAY), result = compute(files, files.buys, BUY_DAY).result;
    /** @type {Record<string, string>} */
    const COLOR = { Core: 'rgb(28, 117, 214)', Growth: 'rgb(20, 129, 139)', Theme: 'rgb(117, 87, 201)' };
    const blocks = page.locator('[data-view="portfolio"] > section.family-block');
    await expect(blocks).toHaveCount(3);
    // the mix: "Now" and "Target", a part for each family as wide as its share, the families named under them
    const mix = page.locator('[data-mix-open]');
    await expect(mix.locator('.mix-line > span:first-child')).toHaveText(['Now', 'Target']);
    await expect(mix.locator('.mix-key > span')).toHaveText(/** @type {Array<{ label: string }>} */ (files.sleeves).map((s) => s.label));
    const widths = await mix.locator('[data-mix="target"] i').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().width));
    const targets = result.sleeves.map((s) => s.target), whole = widths.reduce((a, b) => a + b, 0);
    widths.forEach((w, i) => expect(Math.abs(w / whole - targets[i] / 100)).toBeLessThan(0.02));
    let above = -Infinity;
    for (const [i, { key, label }] of /** @type {Array<{ key: string, label: string }>} */ (files.sleeves).entries()) {
      const block = blocks.nth(i), funds = result.positions.filter((p) => p.sleeve === key).sort((a, b) => b.value - a.value), head = block.locator('.family-head');
      const s = result.sleeves[i];
      await expect(block).toHaveAttribute('aria-label', label);
      await expect(head.locator('.family-head-name')).toHaveText(label);
      await expect(head.locator('.family-share')).toHaveText(`${s.weight.toFixed(1)}%Target ${s.target.toFixed(1)}%`);
      // a heading on the page, not a band: no fill, its dot in its family's color
      expect((await style(head)).background).toBe('rgba(0, 0, 0, 0)');
      expect((await style(head.locator('.family-dot'))).background).toBe(COLOR[key]);
      // one family is set apart from the next by more than its funds are from each other
      const box = /** @type {{ y: number, height: number }} */ (await block.boundingBox());
      expect(box.y - above).toBeGreaterThanOrEqual(24);
      above = box.y + box.height;
      await expect(block.locator('[data-holding]')).toHaveCount(funds.length);
      for (const [n, p] of funds.entries()) {
        const card = block.locator('[data-holding]').nth(n);
        await expect(card).toHaveAttribute('data-holding', p.ticker);
        expect((await style(card)).background).toBe('rgb(255, 255, 255)');
        const outer = /** @type {{ height: number, width: number }} */ (await card.boundingBox()), button = /** @type {{ height: number, width: number }} */ (await card.locator('.fund-button').boundingBox());
        expect(Math.abs(button.height - outer.height)).toBeLessThanOrEqual(2);
        expect(Math.abs(button.width - outer.width)).toBeLessThanOrEqual(2);
        await expect(card.locator('[data-value]')).toHaveText(usd(p.value));
        // the gain, with its sign, never color alone
        const gain = card.locator('[data-gain]');
        await expect(gain).toHaveText(`${Number(p.gain) < 0 ? '\u2212' : '+'}${usd(Math.abs(Number(p.gain)))}`);
        expect((await style(gain)).color).toBe(Number(p.gain) < 0 ? 'rgb(185, 28, 28)' : 'rgb(4, 120, 87)');
        // one color for a group: its dot, its funds' tiles and their bars
        expect((await style(card.locator('.bar-fill'))).background).toBe(COLOR[key]);
        expect((await style(card.locator('[data-tile]'))).background).toBe(COLOR[key]);
        await expect(card.locator('.fund-weight')).toHaveText(`${p.weight.toFixed(1)}% of ${p.target.toFixed(1)}%`);
        // two lines
        expect(outer.height).toBeLessThanOrEqual(76);
      }
    }
    // a family's gap: under the target, where the monthly money goes, in the text color; over it, quiet
    const under = page.locator('.family-head [data-gap="under"]').first(), over = page.locator('.family-head [data-gap="over"]').first();
    await expect(under).toHaveText(/^\$[\d,]+ under target$/);
    await expect(over).toHaveText(/^\$[\d,]+ over target$/);
    expect((await style(under)).color).toBe(INK);
    expect((await style(over)).color).toBe('rgb(91, 100, 114)');
    // the bar on a card of two lines: 6 pixels, with the target line across it
    expect(await page.locator('[data-holding] .bar-fill').first().evaluate((el) => el.getBoundingClientRect().height)).toBe(6);
    expect(await page.locator('[data-holding] .bar-mark').first().evaluate((el) => el.getBoundingClientRect().height)).toBe(12);
    // the dark scheme: the fund cards dark, a gap under its target in the text color
    await page.evaluate(() => { document.documentElement.dataset.scheme = 'dark'; });
    expect((await style(page.locator('[data-holding]').first())).background).toBe('rgb(15, 19, 27)');
    expect((await style(page.locator('.family-head [data-gap="under"]').first())).color).toBe('rgb(245, 247, 250)');
  });

  test('once the month is done, the orders sheet shows the next buy (B, 16 Dec 2026): the engine\'s orders for next month\'s amount at today\'s prices, each opening its inputs, and no button', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    const files = demoFiles(BUY_DAY), now = compute(files, files.buys, BUY_DAY).result;
    await doneForTheMonth(page);
    // what the app records for "All Filled", and the engine's next buy on those holdings
    const action = now.action[0];
    const buys = [...files.buys, ...now.buy_plan.map((o, i) => ({ id: `filled${i}`, date: action.today_iso, ticker: o.ticker, shares: o.shares, price: o.limit, fee: action.fee_usd, how: 'filled' }))];
    const done = compute(files, buys, BUY_DAY).result.action[0];
    expect(done.state).toBe('done');
    const next = /** @type {NonNullable<ReturnType<typeof nextBuy>>} */ (nextBuy(files, buys, BUY_DAY, done.amount_usd));
    expect(next.orders.length).toBeGreaterThan(0);
    // none of it is on Today: the notice names the day, and the sheet holds the rest
    await expect(page.locator('[data-view="today"] [data-next-order]')).toHaveCount(0);
    const sheet = await openOrders(page);
    await expect(sheet).toHaveAccessibleName('March orders');
    await expect(sheet.locator('[data-orders-line]')).toHaveText(`Monday, 01 Mar 2027. At today’s prices, ${next.orders.length} ${next.orders.length === 1 ? 'order' : 'orders'} to the ${next.orders.length === 1 ? 'fund' : 'funds'} furthest under target.`);
    await expect(sheet.locator('[data-next-order]')).toHaveCount(next.orders.length);
    expect(await sheet.locator('[data-next-order]').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-next-order')))).toEqual(next.orders.map((o) => o.ticker));
    await expect(sheet.locator('[data-next-order] .order-sum .figure-button')).toHaveText(next.orders.map((o) => usd(o.cost)));
    await expect(sheet.locator('[data-next-order] .order-sum .quiet')).toHaveText(next.orders.map((o) => `${o.shares} × ${usd(o.limit)}`));
    await expect(sheet.locator('[data-fact="next-total"]')).toHaveText(usd(next.total.spend + next.total.fees));
    await expect(sheet.locator('[data-next-total]')).toHaveText(`Fees about ${usd(next.total.fees)}. Total ${usd(next.total.spend + next.total.fees)}.`);
    // nothing to act on until the window opens: no button but Close and the figures, nothing to copy, no brass action
    await expect(sheet.locator('button:not(.figure-button):not([aria-label="Close"])')).toHaveCount(0);
    await expect(sheet.locator('.primary, .copy, [data-fill], details')).toHaveCount(0);
    // each figure opens its inputs over the sheet, with the note that the orders can change; the orders sheet waits under it
    await sheet.locator('[data-fact="next-total"]').click();
    const total = page.getByRole('dialog', { name: 'Next buy total' });
    await expect(total).toContainText(usd(next.total.amount));
    await expect(total).toContainText('The orders can change until the window opens');
    await expect(page.locator('[data-sheet="orders"]')).toHaveAttribute('inert', '');
    await expect(page.locator('.shell')).toHaveAttribute('inert', '');
    await page.keyboard.press('Escape');   // closes the sheet on top, and only it
    await expect(total).toHaveCount(0);
    await expect(sheet).toBeVisible();
    await expect(page.locator('[data-sheet="orders"]')).not.toHaveAttribute('inert', '');
    await expect(page.locator('.shell')).toHaveAttribute('inert', '');   // the page is still under a sheet
    await sheet.locator('[data-next-order] .order-sum .figure-button').first().click();
    await expect(page.getByRole('dialog', { name: `${next.orders[0].ticker} order` })).toContainText('Limit');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: `${next.orders[0].ticker} order` })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('.shell')).not.toHaveAttribute('inert', '');
  });

  test('a day London is closed inside the window (B, 16 Dec 2026): the window is still open, and the orders sheet opens on the next session', async ({ page }) => {
    await page.clock.setSystemTime(new Date('2027-01-02T09:00:00Z'));   // Saturday, with New Year's Day closed before it
    await page.goto('./?demo=1');
    await expect(fact(page, 'state')).toHaveText('Buying window open');
    const sheet = await openOrders(page);
    await expect(sheet.locator('[data-orders-line]')).toHaveText('London is closed today. Next session Monday, 04 Jan 2027. Limit prices come from the 31 Dec 2026 close.');
    await expect(sheet.locator('[data-ticket]').first()).toBeVisible();
    // the next session is the marked day, in brass; no session line under the marks, as London is closed today
    await expect(sheet.locator('[data-kind="next"] .daymark')).toHaveText('4');
    await expect(sheet.locator('.window-caption')).toHaveCount(0);
  });

  test('Dips: on opening, the deepest dip alone is the ink card; each dip says its suggested extra and shares under its levels (draft G)', async ({ page }) => {
    await openScreen(page, 'light', 'dips');
    const files = demoFiles(BUY_DAY), dips = compute(files, files.buys, BUY_DAY).result.dips;
    expect(dips.length).toBeGreaterThan(1);
    const cards = page.locator('[data-dip]');
    await expect(cards).toHaveCount(dips.length);
    await expect(cards.first()).toHaveAttribute('data-dip', dips[0].ticker);
    expect(dips[0].level).toBe(Math.max(...dips.map((d) => d.level)));
    await expect(cards.first()).toHaveClass(/ink-card/);
    expect((await style(cards.first())).background).toBe(CARD);
    for (const card of (await cards.all()).slice(1)) {
      await expect(card).not.toHaveClass(/ink-card/);
      expect((await style(card)).background).toBe('rgb(255, 255, 255)');
    }
    for (const [i, d] of dips.entries()) {
      const panel = cards.nth(i).locator('.dip-extra');
      await expect(panel.locator('[data-extra]')).toHaveText(d.no_extra ? /^None: / : /^\$[\d,]+( to \$[\d,]+)?$/);
      if (!d.no_extra) await expect(panel.locator('.dip-shares')).toHaveText(/^\d+( to \d+)? shares at a \$[\d.,]+ limit$/);
      // draft G's order: the drop, the levels, the line under them, then the suggested extra
      const order = await cards.nth(i).evaluate((el) => ['.dip-drop', '.steps', '[data-steps-line]', '.dip-extra'].map((s) => [...el.querySelectorAll('*')].indexOf(/** @type {Element} */ (el.querySelector(s)))));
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
    await expect.poll(async () => (await style(cards.nth(1))).background).toBe(CARD);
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
    expect(await style(button(0))).toMatchObject({ background: GREY, color: 'rgb(5, 7, 11)' });
    expect(await style(button(1))).toMatchObject({ background: INK, color: 'rgb(255, 255, 255)' });
    // they trade places with the ink card
    await bringToLine(page, 1);
    await inkOn(page, 1);
    await expect.poll(async () => (await style(button(0))).background).toBe(INK);
    await expect.poll(async () => (await style(button(1))).background).toBe(GREY);
    // a full-width button, as tall as the app's other buttons
    const box = /** @type {{ width: number, height: number }} */ (await button(0).boundingBox()), card = /** @type {{ width: number }} */ (await page.locator('[data-dip]').first().boundingBox());
    expect(box.width).toBeGreaterThanOrEqual(card.width - 40);   // the card's 20-point margins (draft G)
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  test('the dark scheme has no ink card on Portfolio or Dips: the value sits on the page, as Today\'s headline does, and the deepest dip is a card like the others', async ({ page }) => {
    await openScreen(page, 'dark', 'portfolio');
    const plain = { background: 'rgb(15, 19, 27)', shadow: 'none' };
    expect(await style(page.locator('.value-card'))).toMatchObject({ background: 'rgba(0, 0, 0, 0)', shadow: 'none' });
    await tab(page, 'Dips').click();
    for (const card of await page.locator('[data-dip]').all()) expect(await style(card)).toMatchObject(plain);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(5, 7, 11)');
    // scrolling moves nothing that can be seen; "I Bought Some" is light grey with ink lettering on every card, as on the light scheme's ink card
    await bringToLine(page, 1);
    await inkOn(page, 1);
    await page.waitForTimeout(300);   // past the quarter second a change of colors would take
    for (const card of await page.locator('[data-dip]').all()) {
      expect(await style(card)).toMatchObject(plain);
      expect(await style(card.getByRole('button', { name: 'I Bought Some' }))).toMatchObject({ background: 'rgb(211, 215, 222)', color: 'rgb(5, 7, 11)' });
    }
  });

  test('the dark scheme has no ink card on Today: the overall gain and its line sit on the page, in both day states', async ({ page }) => {
    await openToday(page, 'dark');
    const hero = page.locator('[data-hero]');
    const before = await style(hero);
    expect(before).toMatchObject({ background: 'rgba(0, 0, 0, 0)', shadow: 'none' });
    // on the page, its line keeps to the page's margins, like everything under it (B, 18 Dec 2026)
    const plot = /** @type {{ x: number, width: number }} */ (await hero.locator('.gain-plot').boundingBox());
    expect([plot.x, plot.width]).toEqual([20, 353]);
    await doneForTheMonth(page);
    expect(await style(hero)).toEqual(before);
    expect((await style(hero.locator('.lead-figure'))).color).toBe('rgb(255, 92, 98)');
  });

  test('the dark scheme: brass is the name, the notice\'s dot and the sheet\'s one button and buying day; the tab in use is the text color on a lens', async ({ page }) => {
    await openToday(page, 'dark');
    expect((await style(page.locator('.shell > header .wordmark span'))).color).toBe(DARK_BRASS);
    expect((await style(tab(page, 'Today'))).color).toBe('rgb(245, 247, 250)');
    expect((await style(tab(page, 'Portfolio'))).color).toBe('rgba(245, 247, 250, 0.72)');
    expect((await style(page.locator('.tab-lens'))).background).toBe('rgba(255, 255, 255, 0.11)');
    expect(await style(page.locator('[data-open-orders]'))).toMatchObject({ background: 'rgba(14, 18, 26, 0.7)', color: 'rgb(245, 247, 250)' });   // dark glass
    // nothing on Today is brass but "OS" in the name and the dot before the notice's words
    const brass = await page.locator('.shell').evaluate((el, color) => [...el.querySelectorAll('*')].flatMap((n) => {
      const own = getComputedStyle(n), before = getComputedStyle(n, '::before');
      return [own.color === color || own.backgroundColor === color ? String(n.className || n.tagName) : '', before.content !== 'none' && before.backgroundColor === color ? `${n.className}::before` : ''].filter(Boolean);
    }), DARK_BRASS);
    expect(brass).toEqual(['glass bar-pill::before', 'SPAN']);   // the bar's notice, then the name on the page
    const sheet = await openOrders(page);
    expect((await style(sheet)).background).toBe('rgb(15, 19, 27)');
    expect(await style(sheet.locator('[data-kind="today"] .daymark'))).toMatchObject({ background: DARK_BRASS, color: 'rgb(5, 7, 11)' });
    expect(await style(sheet.getByRole('button', { name: 'All Filled' }))).toMatchObject({ background: DARK_BRASS, color: 'rgb(5, 7, 11)' });
    expect((await style(sheet.locator('[data-ticket]').first())).background).toBe('rgb(26, 32, 44)');
  });
});

// Today in the look of 18 Dec 2026 (draft G): what the money is doing, first.
test.describe('Today: the gain first', () => {
  const MINUS = '−';
  /** @param {number} n */
  const signed = (n) => `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`;
  /** The demo on the buying day, as the engine and the stored closes give it. */
  const files = demoFiles(BUY_DAY), result = compute(files, files.buys, BUY_DAY).result, v = liveFigures(files, files.buys, {});
  const owned = v.funds.filter((f) => f.shares > 0);
  /** @param {Page} page */
  async function open(page) {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    await expect(page.locator('[data-view="today"]')).toBeVisible();
  }

  test('top to bottom: the notice beside the name, the overall gain with its percent and the money put in, the value and the last close\'s move, the gain line, the columns, and the rows that open Dips and Portfolio', async ({ page }) => {
    await open(page);
    expect(await page.locator('[data-view="today"] > *').evaluateAll((els) => els.map((el) => el.classList[0]))).toEqual(['hero', 'by-fund', 'go-rows']);
    await expect(page.locator('.topbar [data-open-orders]')).toHaveText('Buying window open');
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, at the 01 Feb close');
    // the headline is the engine's gain overall, in its color, and opens what is behind it
    expect(v.gain).not.toBe(null);
    const gain = /** @type {number} */ (v.gain);
    await expect(fact(page, 'gain')).toHaveText(signed(gain));
    await expect(page.locator('[data-hero] .lead-figure')).toHaveClass(gain < 0 ? /loss/ : /gain/);
    expect(await page.locator('[data-hero] .lead-figure').evaluate((el) => getComputedStyle(el).fontSize)).toBe('64px');
    await expect(page.locator('[data-lead-line]')).toHaveText(`${percent(v.gainPct)} on ${usd(v.invested, 0)} put in since ${dayWords(v.series.points[0].date)}`);
    await expect(page.getByRole('button', { name: `Overall: ${signed(gain)}, ${percent(v.gainPct)}` })).toBeVisible();
    // then two figures: the value, and the move on the last close
    await expect(page.locator('.pair dt')).toHaveText(['Portfolio value', 'On 01 Feb']);
    await expect(fact(page, 'value')).toHaveText(usd(v.value, 0));
    await expect(fact(page, 'day-move')).toHaveText(signed(/** @type {NonNullable<typeof v.move>} */ (v.move).usd));
    // the line, with a chip for each range and the whole record shown first
    await expect(page.locator('[data-gain-chart] svg.gain-line')).toHaveAttribute('data-drawn', 'All');
    await expect(page.locator('[data-gain-chart] .chip[aria-pressed="true"]')).toHaveText('All');
    // one heading on the screen under the name, in sentence case
    await expect(page.locator('[data-view="today"]').getByRole('heading')).toHaveText(['Gain by fund']);
    // and one line under it says what the columns measure
    await expect(page.locator('[data-cols-line]')).toHaveText('Since first bought');
    // the rows: the open dips by their tickers, and the family furthest under its target, as Portfolio gives it
    await expect(page.locator('[data-row="dips"] b')).toHaveText(`${result.dips.length} dips open`);
    await expect(page.locator('[data-row="dips"] small')).toHaveText(result.dips.map((d) => d.ticker).join(' and '));
    // the dips row shows its funds' tiles, and the mix row a small bar of the groups, each as wide as its share
    expect(await page.locator('[data-row="dips"] [data-tile]').evaluateAll((all) => all.map((n) => n.getAttribute('data-tile')))).toEqual(result.dips.map((d) => d.ticker));
    const parts = await page.locator('[data-row="mix"] [data-mix-mini] i').evaluateAll((all) => all.map((n) => ({ family: n.getAttribute('data-family'), width: n.getBoundingClientRect().width, color: getComputedStyle(n).backgroundColor })));
    expect(parts.map((x) => x.family)).toEqual(['core', 'growth', 'theme']);
    expect(new Set(parts.map((x) => x.color)).size).toBe(3);
    const drawnWidth = parts.reduce((sum, x) => sum + x.width, 0);
    for (const [i, s] of result.sleeves.entries()) expect(Math.abs(parts[i].width / drawnWidth * 100 - s.weight)).toBeLessThan(1.5);
    const total = result.summary[0].total, gaps = result.sleeves.map((s) => ({ name: s.sleeve, gap: (s.target - s.weight) / 100 * total })).sort((a, b) => b.gap - a.gap);
    await expect(page.locator('[data-row="mix"] b')).toHaveText('Portfolio mix');
    await expect(page.locator('[data-row="mix"] small')).toHaveText(`${gaps[0].name} ${usd(gaps[0].gap, 0)} under target`);
    // what left Today (18 Dec 2026): the day-marks, the order list, the mix tiles, the dip cards and the "See" buttons
    await expect(page.locator('[data-view="today"]').locator('.daymarks, [data-order], [data-ticket], .family-tile, .mix-bar, [data-dip], .primary, .result-tile')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'See Orders' })).toHaveCount(0);
    // the rows open their screens
    await page.locator('[data-row="dips"]').click();
    await expect(page.locator('[data-view="dips"]')).toBeVisible();
    await tab(page, 'Today').click();
    await page.locator('[data-row="mix"]').click();
    await expect(page.locator('[data-view="portfolio"]')).toBeVisible();
  });

  test('Gain by fund: one column a fund on one line, best first, up for a gain and down for a loss, to one scale, every amount on one line over them and the ticker under each', async ({ page }) => {
    await open(page);
    const want = columns(owned.map((f) => ({ ticker: f.ticker, amount: /** @type {number} */ (f.gain) })), { room: 80 });
    const cols = page.locator('[data-col]');
    await expect(cols).toHaveCount(owned.length);
    expect(await cols.evaluateAll((all) => all.map((li) => li.getAttribute('data-col')))).toEqual(want.cols.map((c) => c.ticker));
    // whole dollars once the largest is $100 or more (cents under that, so small columns add up to the headline)
    expect(Math.max(want.top, want.deep)).toBeGreaterThanOrEqual(100);
    await expect(page.locator('[data-col-amount]')).toHaveText(want.cols.map((c) => `${c.amount < 0 ? MINUS : '+'}${usd(Math.abs(c.amount), 0)}`));
    // under each column its fund's tile, and under the tile its ticker
    await expect(page.locator('[data-col] [data-ticker]')).toHaveText(want.cols.map((c) => c.ticker));
    expect(await page.locator('[data-col] [data-tile]').evaluateAll((all) => all.map((n) => [n.getAttribute('data-tile'), n.getBoundingClientRect().width].join(' ')))).toEqual(want.cols.map((c) => `${c.ticker} 36`));
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));   // the columns have grown in
    const drawn = await cols.evaluateAll((all) => all.map((li) => {
      const bar = /** @type {Element} */ (li.querySelector('.col-bar')).getBoundingClientRect(), amount = /** @type {Element} */ (li.querySelector('.col-amount')), pill = /** @type {Element} */ (li.querySelector('[data-ticker]')).getBoundingClientRect(), tile = /** @type {Element} */ (li.querySelector('[data-tile]')).getBoundingClientRect();
      return { height: bar.height, top: bar.top, bottom: bar.bottom, up: Boolean(li.querySelector('.col-up .col-bar')), tone: amount.classList.contains('loss') ? 'loss' : amount.classList.contains('gain') ? 'gain' : '', amountTop: amount.getBoundingClientRect().top, pillTop: pill.top, tileBottom: tile.bottom, left: li.getBoundingClientRect().left };
    }));
    for (const [i, c] of want.cols.entries()) {
      expect(drawn[i].up).toBe(c.way === 'up');
      expect(drawn[i].tone).toBe(c.amount < 0 ? 'loss' : 'gain');
      expect(Math.abs(drawn[i].height - Math.max(4, c.height))).toBeLessThan(0.6);   // a sliver still shows as 4 points
      // every amount sits over every column (B, 18 Dec 2026: at a column's end they sat at six heights)
      expect(drawn[i].amountTop).toBeLessThan(Math.min(...drawn.map((d) => d.top)));
    }
    expect(new Set(drawn.map((d) => Math.round(d.amountTop))).size).toBe(1);
    // every column stands on one line: gains end on it and losses start from it; the tickers share one line under them all
    const line = drawn.find((d) => d.up)?.bottom ?? 0;
    for (const d of drawn) expect(Math.abs((d.up ? d.bottom : d.top) - line)).toBeLessThan(0.6);
    expect(new Set(drawn.map((d) => Math.round(d.pillTop))).size).toBe(1);
    for (const d of drawn) expect(d.tileBottom).toBeLessThanOrEqual(d.pillTop);   // the tile, then the ticker
    for (const [i, d] of drawn.entries()) if (i > 0) expect(d.left).toBeGreaterThan(drawn[i - 1].left);   // one line, left to right
    // six funds fit the screen: nothing to scroll
    expect(await page.locator('[data-cols]').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test('the switch over the columns shows each fund\'s move on the last close in percent, best first', async ({ page }) => {
    await open(page);
    const pick = page.getByRole('group', { name: 'Gain shown' });
    await expect(pick.getByRole('button')).toHaveText(['Overall', '01 Feb']);
    await expect(pick.getByRole('button', { name: 'Overall' })).toHaveAttribute('aria-pressed', 'true');
    await pick.getByRole('button', { name: '01 Feb' }).click();
    await expect(pick.getByRole('button', { name: '01 Feb' })).toHaveAttribute('aria-pressed', 'true');
    await expect(pick.getByRole('button', { name: 'Overall' })).toHaveAttribute('aria-pressed', 'false');
    // the same figure as each fund's price line on Portfolio: the last close against the close before
    const moves = owned.map((f) => ({ ticker: f.ticker, amount: /** @type {number} */ (priceNow({ rows: files.prices.funds[f.ticker], live: null, after: files.prices.asOf })?.change) }));
    const want = columns(moves);
    expect(await page.locator('[data-col]').evaluateAll((all) => all.map((li) => li.getAttribute('data-col')))).toEqual(want.cols.map((c) => c.ticker));
    await expect(page.locator('[data-col-amount]')).toHaveText(want.cols.map((c) => (Math.abs(c.amount) < 0.05 ? '0.0%' : percent(c.amount))));
    await expect(page.locator('[data-cols]')).toHaveAttribute('data-shown', 'day');
    // back again: the same columns as before
    await pick.getByRole('button', { name: 'Overall' }).click();
    await expect(page.locator('[data-cols]')).toHaveAttribute('data-shown', 'overall');
    await expect(page.locator('[data-col-amount]').first()).toHaveText(/^[+−]\$/);
  });

  test('a fund that did not move is said plainly: "0.0%", in the text color, with a sliver of a column; and so is a day\'s move of nothing', async ({ page, github }) => {
    // every fund's last close is made equal to the close before it
    const flat = { ...demo.prices, funds: Object.fromEntries(Object.entries(demo.prices.funds).map(([t, rows]) => { const list = /** @type {any[]} */ (rows), prev = list.at(-2); return [t, [...list.slice(0, -1), [list.at(-1)[0], prev[2], prev[2], 'demo']]]; })) };
    github.setFile('data/prices.json', flat);
    await setUp(page, undefined, usd(compute({ ...demo, prices: flat }, demo.buys, NOW).result.summary[0].total, 0));
    await page.getByRole('group', { name: 'Gain shown' }).getByRole('button').nth(1).click();
    const amounts = page.locator('[data-col-amount]');
    await expect(amounts).toHaveText(demo.plan.map(() => '0.0%'));
    expect(await amounts.evaluateAll((all) => all.map((el) => [el.classList.contains('gain') || el.classList.contains('loss'), getComputedStyle(el).color].join(' ')))).toEqual(demo.plan.map(() => 'false rgb(245, 247, 250)'));
    // and the day's move under the headline: no arrow, no color, no sign
    await expect(fact(page, 'day-move')).toHaveText('$0.00');
    await expect(page.locator('[data-day-pct]')).toHaveText('0.0%');
    await expect(fact(page, 'move-day').locator('svg.arrow')).toHaveCount(0);
    await expect(fact(page, 'move-day')).not.toHaveClass(/gain|loss/);
  });

  test('a column opens its fund\'s own page, the same page its card on Portfolio opens; Back returns to Today where it was left', async ({ page }) => {
    await open(page);
    const first = page.locator('[data-col]').first(), ticker = /** @type {string} */ (await first.getAttribute('data-col'));
    const p = /** @type {any} */ (result.positions.find((x) => x.ticker === ticker));
    await expect(first.getByRole('button')).toHaveAccessibleName(new RegExp(`^${p.label}, [+${MINUS}]\\$[\\d,]+$`));
    // Today is scrolled a little before the column is tapped
    await page.evaluate(() => scrollTo(0, 100));
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(100);
    await first.getByRole('button').click();
    const fund = page.locator(`[data-view="fund"][data-fund="${ticker}"]`);
    await expect(fund).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);   // a full page, not a sheet
    expect(await page.evaluate(() => scrollY)).toBe(0);      // which opens at its top
    await expect(fund.locator('.ident [data-ticker]')).toHaveText(ticker);
    await expect(fund.locator('[data-fund-chart]')).toBeVisible();
    // Back: Today again, where it was left
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.locator('[data-view="today"]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(100);
    // the fund's card on Portfolio opens the same page, and Back returns to Portfolio where it was left
    await tab(page, 'Portfolio').click();
    const card = page.locator(`[data-holding="${ticker}"] .fund-button`);
    await card.scrollIntoViewIfNeeded();
    const left = await page.evaluate(() => scrollY);
    await card.click();
    await expect(fund).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.locator('[data-view="portfolio"]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(left);
    // a change of screen by a tab still starts at the top
    await tab(page, 'Today').click();
    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('with more funds than fit, the strip scrolls sideways, best fund first, and the page itself does not', async ({ page }) => {
    await page.setViewportSize({ width: 300, height: 700 });   // six columns of 56 points do not fit 260
    await open(page);
    const strip = page.locator('[data-cols]');
    const room = await strip.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, overflow: getComputedStyle(el).overflowX }));
    expect(room.overflow).toBe('auto');
    expect(room.scroll).toBeGreaterThan(room.client);
    const best = [...owned].sort((a, b) => /** @type {number} */ (b.gain) - /** @type {number} */ (a.gain))[0].ticker;
    const first = page.locator('[data-col]').first();
    await expect(first).toHaveAttribute('data-col', best);
    expect((/** @type {{ x: number }} */ (await first.boundingBox())).x).toBeGreaterThanOrEqual(20);   // the best fund is on screen before any scrolling
    // each column keeps its width, so the amounts stay readable
    for (const w of await page.locator('[data-col]').evaluateAll((all) => all.map((li) => li.getBoundingClientRect().width))) expect(w).toBeGreaterThanOrEqual(56);
    await strip.evaluate((el) => { el.scrollLeft = el.scrollWidth; });
    await expect(page.locator('[data-col]').last()).toBeInViewport();
    // only the strip scrolled sideways
    expect(await page.evaluate(() => [document.documentElement.scrollLeft, document.body.scrollLeft])).toEqual([0, 0]);
  });

  test('the columns grow in when they are new or have changed, not each time Today is drawn again; the choices made on Today are kept while the app is open', async ({ page }) => {
    await open(page);
    const strip = page.locator('[data-cols]');
    await expect(strip).toHaveAttribute('data-grow', '');
    expect(await page.locator('.col-bar').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('col-grow');
    await tab(page, 'Portfolio').click();
    await tab(page, 'Today').click();
    await expect(strip).not.toHaveAttribute('data-grow');
    // the other gain is other columns: they grow
    await page.locator('[data-show="day"]').click();
    await expect(strip).toHaveAttribute('data-grow', '');
    await page.locator('[data-range="1M"]').click();
    await expect(page.locator('[data-fact="move-range"]')).toBeVisible();
    await tab(page, 'Dips').click();
    await tab(page, 'Today').click();
    await expect(page.locator('[data-show="day"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-range="1M"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('svg.gain-line')).toHaveAttribute('data-drawn', '1M');
    await expect(strip).not.toHaveAttribute('data-grow');
  });

  // The draft's own claim, for a 393 x 852 phone. On the narrowest phone (375 x 812) the tickers end under the bar's
  // top edge in the draft too, by a few points: there the amounts and the columns are what the first screen holds.
  test('the first screen of a 393 x 852 phone holds the headline, the line and the whole strip of columns with its tickers, above the tab bar, with an iPhone\'s status bar allowed for', async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 - 59 });   // the installed app's top inset is 59 points
    await open(page);
    const bar = /** @type {{ y: number }} */ (await page.locator('.tab-pill').boundingBox());
    const tickers = await page.locator('[data-col] [data-ticker]').evaluateAll((all) => Math.max(...all.map((el) => el.getBoundingClientRect().bottom)));
    expect(tickers).toBeLessThan(bar.y - 8);   // the bar sits 8 points higher on the phone, clear of its home bar
  });

  test('on the narrowest phone, 375 x 812, the first screen holds every column and its amount above the tab bar', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 - 59 });
    await open(page);
    const bar = /** @type {{ y: number }} */ (await page.locator('.tab-pill').boundingBox());
    const amounts = await page.locator('[data-col-amount]').evaluateAll((all) => Math.max(...all.map((el) => el.getBoundingClientRect().bottom)));
    expect(amounts).toBeLessThan(bar.y - 8);
    // six funds still share the width: no amount runs into its neighbor
    const boxes = await page.locator('[data-col-amount]').evaluateAll((all) => all.map((el) => { const r = el.getBoundingClientRect(); return [r.left, r.right]; }));
    for (let i = 1; i < boxes.length; i++) expect(boxes[i][0]).toBeGreaterThanOrEqual(boxes[i - 1][1]);
  });
});

test.describe('the polish round of 12 Dec 2026', () => {
  test('one tile and one written ticker for each fund named, on every screen: Today, the orders, Portfolio, Dips and Activity', async ({ page }) => {
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./?demo=1');
    const files = demoFiles(BUY_DAY), result = compute(files, files.buys, BUY_DAY).result;
    const label = (/** @type {string} */ t) => /** @type {string} */ (files.plan.find((/** @type {any} */ p) => p.ticker === t)?.label);
    /** A fund as it is named inside a part of the screen: its tile, and its ticker written once. @param {import('@playwright/test').Locator} part @param {string} ticker */
    const named = async (part, ticker) => {
      await expect(part.locator('[data-tile]')).toHaveCount(1);
      await expect(part.locator('[data-tile]')).toHaveAttribute('data-tile', ticker);
      await expect(part.locator('[data-ticker]')).toHaveText([ticker]);
    };
    // Today: a column for each fund owned, its tile and ticker under it
    for (const p of result.positions.filter((x) => x.shares > 0)) await named(page.locator(`[data-col="${p.ticker}"]`), p.ticker);
    // the orders: each ticket is the tile and the ticker, then the fund's name
    await openOrders(page);
    for (const o of result.buy_plan) {
      const ticket = dialog(page).locator(`[data-ticket="${o.ticker}"]`);
      await named(ticket.locator('.ticket-head'), o.ticker);
      await expect(ticket.locator('.fund-label')).toHaveText(label(o.ticker));
    }
    await page.keyboard.press('Escape');
    await tab(page, 'Portfolio').click();
    for (const p of result.positions) await named(page.locator(`[data-holding="${p.ticker}"]`), p.ticker);
    await tab(page, 'Dips').click();
    for (const d of result.dips) await named(page.locator(`[data-dip="${d.ticker}"]`), d.ticker);
    await tab(page, 'Activity').click();
    const rows = page.locator('[data-purchase]');
    await expect(rows).toHaveCount(files.buys.length);
    for (const row of await rows.all()) await named(row, /** @type {string} */ (await row.locator('[data-ticker]').textContent()));
    // once the month is done, the next orders on the sheet carry their tiles too
    await tab(page, 'Today').click();
    await (await openOrders(page)).getByRole('button', { name: 'All Filled' }).click();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.locator('[data-fact="state"]')).toHaveText(/^Next buy on /);
    for (const row of await (await openOrders(page)).locator('[data-next-order]').all()) await named(row, /** @type {string} */ (await row.getAttribute('data-next-order')));
    // no picture of a fund is fetched from anywhere, and the pill is gone
    await expect(page.locator('img, [data-badge], [data-pill], .ticker-pill')).toHaveCount(0);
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
      const figure = page.getByRole('button', { name: `Portfolio value, ${whole}` });
      // (each digit in its cell is followed by a zero-width space, which keeps WebKit's digits tabular: roll.js)
      await expect(figure.locator('.roll-digits')).toHaveText(new RegExp(`^${whole.replace(/\d/g, '[\\d\u200b]+').replace('$', '\\$')}$`));
      expect(await figure.locator('.roll-digit').count()).toBe(whole.replace(/\D/g, '').length);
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
      // a name on the left, its value on the right, and no line between rows (draft G, 18 Dec 2026)
      const lines = await el.locator('.fact').evaluateAll((all) => all.map((n) => [parseFloat(getComputedStyle(n).borderTopWidth), parseFloat(getComputedStyle(n).borderBottomWidth)]));
      for (const l of lines) expect(l).toEqual([0, 0]);
    }
    await expect(fact(page, 'monthly')).toHaveText(usd(demo.settings.monthly_usd, 0));
    // nothing on Info is left as a bare list outside a card
    await expect(page.locator('[data-view="info"] > dl.facts')).toHaveCount(0);
    expect(await page.locator('[data-view="info"]').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });

  test('the gain is said "overall" (on Today since draft G, 18 Dec 2026), and the glossary names IBKR\'s price, never the ask', async ({ page }) => {
    await page.goto('./?demo=1');
    await expect(page.locator('[data-stamp]')).toHaveText(/^Overall, /);
    await tab(page, 'Portfolio').click();
    await expect(fact(page, 'gain')).toHaveText(/^\$[\d,]+ put in since \d\d [A-Z][a-z]{2} \d{4}$/);
    await expect(page.locator('[data-view="portfolio"]')).not.toContainText('since purchase');
    await tab(page, 'Info').click();
    await page.locator('[data-row="glossary"]').click();
    await expect(dialog(page)).toContainText('IBKR\u2019s price now');
    await expect(dialog(page)).not.toContainText(/\bask\b/i);
  });
});
