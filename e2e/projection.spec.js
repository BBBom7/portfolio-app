// Phase 12c (B, 18 Dec 2026, draft G): the projection's card, Portfolio's pinned value, the first buy, and Today's
// two faults of that evening. The demo's made-up funds.
import { test, expect, demo, NOW, choosePassphrase, enterToken, TOKEN } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute } from '../app/js/model.js';
import { usd } from '../app/js/format.js';

/** @typedef {import('@playwright/test').Page} Page */
const BUY_DAY = '2027-02-02T09:00:00Z';
const tab = (/** @type {Page} */ page, /** @type {string} */ name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });

/** The demo as the page works it out at a moment. @param {string} at */
const resultAt = (at) => { const files = demoFiles(at); return compute(files, files.buys, at).result; };

test.describe('the projection card', () => {
  test('shows the engine\'s three outcomes, each with its return, and opens the planner', async ({ page }) => {
    const facts = resultAt(NOW).proj_facts[0];
    await page.clock.setSystemTime(new Date(NOW));
    await page.goto('./?demo=1#portfolio');
    const card = page.locator('[data-proj-card]');
    await expect(card.locator('.proj-head b')).toHaveText('20-year projection');
    await expect(card.locator('[data-outcome] b')).toHaveText([usd(facts.end_low, 0), usd(facts.end_mid, 0), usd(facts.end_high, 0)]);
    // each outcome says its return, so a raise of the monthly amount is never read as one (B, 18 Dec 2026)
    await expect(card.locator('[data-outcome] small')).toHaveText(['Low, 4%', 'Middle, 7%', 'High, 10%']);
    await expect(card.locator('.proj-note')).toHaveText(/^Steady returns of 4%, 7% and 10% a year\. /);
    await card.click();
    await expect(page.locator('[data-view="planner"]')).toBeVisible();
    // the planner opens on the same outcome
    await expect(page.locator('[data-plan-answer]')).toHaveText(usd(facts.end_mid, 0));
  });
});

test.describe('Portfolio in the look of draft G', () => {
  test('once the value has passed out of sight it is pinned in the bar over "Portfolio value", and opens what the value opens', async ({ page }) => {
    await page.clock.setSystemTime(new Date(NOW));
    await page.goto('./?demo=1#portfolio');
    const pin = page.locator('.topbar [data-pin="value"]');
    await expect(page.locator('.topbar')).not.toHaveAttribute('data-pinned', '');
    await page.evaluate(() => scrollTo(0, 400));
    await expect(page.locator('.topbar')).toHaveAttribute('data-pinned', '');
    const shown = await page.locator('[data-view="portfolio"] .value-figure .roll-text').innerText();
    await expect(pin.locator('[data-pin-figure]')).toHaveText(shown);
    await expect(pin.locator('small')).toHaveText('Portfolio value');
    await pin.click();
    await expect(page.getByRole('dialog', { name: 'Portfolio value' })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.evaluate(() => scrollTo(0, 0));
    await expect(page.locator('.topbar')).not.toHaveAttribute('data-pinned', '');
  });

  test('the mix opens the families\' shares now and their targets; a family\'s heading opens its funds', async ({ page }) => {
    const result = resultAt(NOW);
    await page.clock.setSystemTime(new Date(NOW));
    await page.goto('./?demo=1#portfolio');
    await page.locator('[data-mix-open]').click();
    const facts = page.getByRole('dialog', { name: 'Portfolio mix' }).locator('.fact dd');
    await expect(facts).toHaveText(result.sleeves.map((s) => new RegExp(`^${s.weight.toFixed(1)}% now, target ${s.target.toFixed(1)}%`)));
    await page.keyboard.press('Escape');
    await page.locator('.family-head').first().click();
    await expect(page.getByRole('dialog', { name: result.sleeves[0].sleeve })).toBeVisible();
  });
});

test.describe('brass keeps one meaning', () => {
  test('Sync Now on Info and Add Purchase on Activity are quiet buttons, never brass', async ({ page }) => {
    const { setUp } = await import('./helpers.js');
    await setUp(page);
    const brass = (/** @type {import('@playwright/test').Locator} */ el) => el.evaluate((n) => getComputedStyle(n).backgroundColor);
    await tab(page, 'Info').click();
    const sync = page.locator('[data-sync]');
    await expect(sync).toHaveText('Sync Now');
    expect(await brass(sync)).not.toBe('rgb(239, 184, 79)');
    expect(await brass(sync)).toBe(await page.locator('.row-group').first().evaluate((n) => getComputedStyle(n).backgroundColor));
    await tab(page, 'Activity').click();
    const add = page.getByRole('link', { name: 'Add Purchase' });
    expect(await brass(add)).not.toBe('rgb(239, 184, 79)');
    // beside the title, not under it
    const title = /** @type {{ y: number, height: number }} */ (await page.locator('[data-view="activity"] .screen-title').boundingBox()), box = /** @type {{ y: number }} */ (await add.boundingBox());
    expect(box.y).toBeLessThan(title.y + title.height);
  });
});

test.describe('Today, 18 Dec 2026', () => {
  for (const scheme of /** @type {const} */ (['dark', 'light'])) {
    test(`the day's percent stays beside its figure at 375 and 393 wide (${scheme})`, async ({ page }) => {
      await page.clock.setSystemTime(new Date(NOW));
      await page.addInitScript((s) => { new MutationObserver((_, o) => { if (document.documentElement) { document.documentElement.dataset.scheme = s; o.disconnect(); } }).observe(document, { childList: true }); try { localStorage.setItem('capitalos-appearance', s); } catch { /* none */ } }, scheme);
      for (const width of [375, 393]) {
        await page.setViewportSize({ width, height: 852 });
        await page.goto('./?demo=1');
        const amount = page.locator('[data-day-amount]'), pct = page.locator('[data-day-pct]');
        await expect(pct).not.toBeEmpty();
        // the shape of the move that wrapped on B's phone (a three-digit amount with cents, a one-digit percent), and a
        // portfolio value of five digits beside it
        await page.locator('[data-fact="move-day"]').evaluate((el) => {
          const roll = /** @type {HTMLElement} */ (el.querySelector('[data-day-amount]')), small = /** @type {HTMLElement} */ (el.querySelector('[data-day-pct]'));
          roll.textContent = '+$879.80'; small.textContent = '+4.4%';
          const value = /** @type {HTMLElement} */ (document.querySelector('[data-view="today"] .value-figure')); value.textContent = '$12,496';
        });
        const a = /** @type {{ y: number, height: number }} */ (await amount.boundingBox()), p = /** @type {{ y: number, height: number }} */ (await pct.boundingBox());
        expect(p.y, `${width} wide`).toBeLessThan(a.y + a.height);   // on the figure's line, not under it
      }
    });
  }

  test('with nothing bought, "See Orders" is brass while the buying window is open', async ({ page, github }) => {
    github.setFile('data/holdings.json', demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })));
    github.setFile('data/buys.json', []);
    await page.clock.setSystemTime(new Date(BUY_DAY));
    await page.goto('./');
    await choosePassphrase(page);
    await enterToken(page, TOKEN);
    const button = page.locator('[data-first-buy] [data-row="orders"]');
    await expect(button).toHaveClass(/primary/);
    await button.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});
