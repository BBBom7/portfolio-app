// Phase 12c (B, 18 Dec 2026, draft G): the projection's own sheet, Portfolio's pinned value, the first buy, and Today's
// two faults of that evening. The demo's made-up funds.
import { test, expect, demo, NOW, choosePassphrase, enterToken, TOKEN } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute } from '../app/js/model.js';
import { usd } from '../app/js/format.js';
import { projection, projFacts } from '../engine/index.js';

/** @typedef {import('@playwright/test').Page} Page */
const BUY_DAY = '2027-02-02T09:00:00Z';
const tab = (/** @type {Page} */ page, /** @type {string} */ name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });

/** The demo as the page works it out at a moment. @param {string} at */
const resultAt = (at) => { const files = demoFiles(at); return compute(files, files.buys, at).result; };

/** @param {Page} page @param {string} [at] */
async function openSheet(page, at = NOW) {
  await page.clock.setSystemTime(new Date(at));
  await page.goto('./?demo=1#portfolio');
  await page.locator('[data-proj-card]').click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.locator('[data-proj-sheet]')).toBeVisible();
  // the sheet has risen: a finger is put where the picture is, not where it was on the way up
  await page.evaluate(() => Promise.all(document.getAnimations().map((x) => x.finished)));
  return sheet;
}

test.describe('the projection', () => {
  test('the card on Portfolio shows the engine\'s three outcomes and opens the sheet on the plan\'s amount, 20 years and no raise', async ({ page }) => {
    const result = resultAt(NOW), facts = result.proj_facts[0], base = Number(result.action[0].today_iso.slice(0, 4));
    await page.clock.setSystemTime(new Date(NOW));
    await page.goto('./?demo=1#portfolio');
    const card = page.locator('[data-proj-card]');
    await expect(card.locator('[data-outcome] b')).toHaveText([usd(facts.end_low, 0), usd(facts.end_mid, 0), usd(facts.end_high, 0)]);
    // each outcome says its return, so a raise of the monthly amount is never read as one (B, 18 Dec 2026)
    await expect(card.locator('[data-outcome] small')).toHaveText(['Low, 4%', 'Middle, 7%', 'High, 10%']);
    await expect(card.locator('.proj-note')).toHaveText(/^Steady returns of 4%, 7% and 10% a year\. /);
    await card.click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('heading', { name: '20-year projection' })).toBeVisible();
    await expect(sheet.locator('[data-proj-years="20"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.locator('[data-proj-step="0"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.locator('[data-proj-rate="7"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.locator('[data-proj-monthly]')).toHaveText(usd(facts.monthly, 0));
    await expect(sheet.locator('[data-proj-line]')).toContainText('Steady yearly returns of 4% (low), 7% (middle) and 10% (high).');
    // the headline: the middle outcome in the last year; low, high and put in under it
    const rows = projection(result.summary, result.action, { proj_years: 20, proj_monthly: facts.monthly, proj_step: 0 }), end = rows[20];
    await expect(sheet.locator('[data-proj-label]')).toHaveText(`Middle outcome in ${base + 20}`);
    await expect(sheet.locator('[data-proj-mid]')).toHaveText(usd(end.mid, 0));
    await expect(sheet.locator('[data-proj-range]')).toHaveText(`Low ${usd(end.low, 0)} · High ${usd(end.high, 0)} · Put in ${usd(end.put_in, 0)}`);
    // "What it means": the engine's own facts
    const f = projFacts(rows)[0];
    await expect(sheet.getByRole('heading', { name: `What it means by ${base + 20}` })).toBeVisible();
    await expect(sheet.locator('[data-proj-fact="growth"] dd')).toHaveText(`${usd(f.growth, 0)} (${Math.round(f.growth_share)}%)`);
    await expect(sheet.locator('[data-proj-fact="real"] dd')).toHaveText(usd(f.real, 0));
    await expect(sheet.locator('[data-proj-fact="income"] dd')).toHaveText(`${usd(f.income, 0)} a month`);
    await expect(sheet.locator('[data-proj-fact="crash"] dt')).toHaveText(`A 35% fall in ${base + f.crash_year}`);
    await expect(sheet.locator('[data-proj-fact="fees"] dd')).toHaveText(usd(f.fee_saved, 0));
    await expect(sheet.locator('[data-proj-fact="extra"] dd')).toHaveText(usd(f.extra100, 0));
    await expect(sheet.locator('[data-proj-fact]')).toHaveCount(10);
  });

  test('each option runs the engine again: the years, the monthly amount in $100 steps, and the yearly raise', async ({ page }) => {
    const result = resultAt(NOW), base = Number(result.action[0].today_iso.slice(0, 4)), monthly = result.proj_facts[0].monthly;
    const sheet = await openSheet(page);
    /** The headline the engine gives for a choice. @param {number} years @param {number} amount @param {number} step */
    const want = (years, amount, step) => projection(result.summary, result.action, { proj_years: years, proj_monthly: amount, proj_step: step })[years];
    await sheet.locator('[data-proj-years="30"]').click();
    await expect(sheet.getByRole('heading', { name: '30-year projection' })).toBeVisible();
    await expect(sheet.locator('[data-proj-label]')).toHaveText(`Middle outcome in ${base + 30}`);
    await expect(sheet.locator('[data-proj-mid]')).toHaveText(usd(want(30, monthly, 0).mid, 0));
    await sheet.locator('[data-proj-more]').click();
    await sheet.locator('[data-proj-more]').click();
    await expect(sheet.locator('[data-proj-monthly]')).toHaveText(usd(monthly + 200, 0));
    await expect(sheet.locator('[data-proj-mid]')).toHaveText(usd(want(30, monthly + 200, 0).mid, 0));
    await sheet.locator('[data-proj-step="5"]').click();
    await expect(sheet.locator('[data-proj-step="5"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.locator('[data-proj-mid]')).toHaveText(usd(want(30, monthly + 200, 5).mid, 0));
    await expect(sheet.locator('[data-proj-range]')).toContainText(`Put in ${usd(want(30, monthly + 200, 5).put_in, 0)}`);
    await sheet.locator('[data-proj-years="10"]').click();
    await sheet.locator('[data-proj-less]').click();
    await expect(sheet.locator('[data-proj-mid]')).toHaveText(usd(want(10, monthly + 100, 5).mid, 0));
    // the amount stops at $100 a month: the button that would go under it is off
    for (let i = 0; i < 200 && await sheet.locator('[data-proj-less]').isEnabled(); i++) await sheet.locator('[data-proj-less]').click();
    await expect(sheet.locator('[data-proj-monthly]')).toHaveText(usd(Math.max(100, (monthly + 100) % 100 || 100), 0));
    await expect(sheet.locator('[data-proj-less]')).toBeDisabled();
  });

  // B, 18 Dec 2026: "is it really only 3-5%? ... i expected more". The middle return can be 5%, 7% or 10% a year, the
  // low and high paths 3 points either side; every figure follows it, "What it means" included.
  test('the middle return runs the engine again at 5% or 10%, and every figure and the sentence follow it', async ({ page }) => {
    const result = resultAt(NOW), monthly = result.proj_facts[0].monthly;
    const sheet = await openSheet(page);
    for (const rate of [10, 5, 7]) {
      await sheet.locator(`[data-proj-rate="${rate}"]`).click();
      await expect(sheet.locator(`[data-proj-rate="${rate}"]`)).toHaveAttribute('aria-pressed', 'true');
      const rows = projection(result.summary, result.action, { proj_years: 20, proj_monthly: monthly, proj_step: 0, proj_rate: rate }), f = projFacts(rows, rate)[0];
      await expect(sheet.locator('[data-proj-mid]')).toHaveText(usd(rows[20].mid, 0));
      await expect(sheet.locator('[data-proj-range]')).toHaveText(`Low ${usd(rows[20].low, 0)} \u00b7 High ${usd(rows[20].high, 0)} \u00b7 Put in ${usd(rows[20].put_in, 0)}`);
      await expect(sheet.locator('[data-proj-line]')).toContainText(`Steady yearly returns of ${rate - 3}% (low), ${rate}% (middle) and ${rate + 3}% (high).`);
      await expect(sheet.locator('[data-proj-fact="growth"] dd')).toHaveText(`${usd(f.growth, 0)} (${Math.round(f.growth_share)}%)`);
      await expect(sheet.locator('[data-proj-fact="extra"] dd')).toHaveText(usd(f.extra100, 0));
      await expect(sheet.locator('[data-proj-fact="fees"] dd')).toHaveText(usd(f.fee_saved, 0));
    }
    // 10% a year ends higher than 7%, and 5% lower: the choice moves the outcome the way it says
    const at = (/** @type {number} */ rate) => projection(result.summary, result.action, { proj_years: 20, proj_monthly: monthly, proj_step: 0, proj_rate: rate })[20].mid;
    expect(at(10)).toBeGreaterThan(at(7));
    expect(at(5)).toBeLessThan(at(7));
  });

  test('a tap or a drag on the picture chooses a year, marked by a line and a dot; the headline follows it and stays when the finger lifts', async ({ page }) => {
    const result = resultAt(NOW), base = Number(result.action[0].today_iso.slice(0, 4)), monthly = result.proj_facts[0].monthly;
    const rows = projection(result.summary, result.action, { proj_years: 20, proj_monthly: monthly, proj_step: 0 });
    const sheet = await openSheet(page), plot = sheet.locator('[data-proj-plot]');
    await expect(plot.locator('.pr-hair')).toBeHidden();   // the last year, where the headline already is: no marker
    const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await plot.boundingBox());
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(sheet.locator('[data-proj-label]')).toHaveText(`Middle outcome after 10 years, in ${base + 10}`);
    await expect(sheet.locator('[data-proj-mid]')).toHaveText(usd(rows[10].mid, 0));
    await expect(sheet.locator('[data-proj-range]')).toHaveText(`Low ${usd(rows[10].low, 0)} · High ${usd(rows[10].high, 0)} · Put in ${usd(rows[10].put_in, 0)}`);
    await expect(plot.locator('.pr-hair')).toBeVisible();
    await expect(plot.locator('.pr-dot')).toBeVisible();
    // a drag to the left moves the year with it
    await page.mouse.move(box.x + box.width * 0.05, box.y + box.height / 2, { steps: 4 });
    await expect(sheet.locator('[data-proj-label]')).toHaveText(`Middle outcome after 1 year, in ${base + 1}`);
    await page.mouse.up();
    await expect(sheet.locator('[data-proj-label]')).toHaveText(`Middle outcome after 1 year, in ${base + 1}`);
    // the marker sits where the year is: a twentieth of the way along
    const hair = /** @type {{ x: number, width: number }} */ (await plot.locator('.pr-hair').boundingBox());
    expect(Math.abs(hair.x + hair.width / 2 - (box.x + box.width / 20))).toBeLessThan(2);
    // a change of the years starts the reading again at the last year
    await sheet.locator('[data-proj-years="10"]').click();
    await expect(sheet.locator('[data-proj-label]')).toHaveText(`Middle outcome in ${base + 10}`);
  });

  test('nothing chosen is kept: the sheet opens again on the plan\'s amount, 20 years and no raise, and nothing is stored', async ({ page }) => {
    const monthly = resultAt(NOW).proj_facts[0].monthly;
    let sheet = await openSheet(page);
    const stored = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()));
    await sheet.locator('[data-proj-years="30"]').click();
    await sheet.locator('[data-proj-more]').click();
    await sheet.locator('[data-proj-step="3"]').click();
    await sheet.locator('[data-proj-rate="10"]').click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()))).toBe(stored);
    await page.locator('[data-proj-card]').click();
    sheet = page.getByRole('dialog');
    await expect(sheet.locator('[data-proj-years="20"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.locator('[data-proj-step="0"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.locator('[data-proj-rate="7"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet.locator('[data-proj-monthly]')).toHaveText(usd(monthly, 0));
    // the card on Portfolio has not changed either
    await page.keyboard.press('Escape');
    await expect(page.locator('[data-proj-card] .proj-head b')).toHaveText('20-year projection');
  });

  test('on a buying day the sheet says it counts this month\'s amount, still to invest', async ({ page }) => {
    const action = resultAt(BUY_DAY).action[0];
    expect(action.state).not.toBe('done');
    const sheet = await openSheet(page, BUY_DAY);
    await expect(sheet.locator('.sheet-line')).toHaveText(`An illustration, not a forecast. Steady yearly returns of 4% (low), 7% (middle) and 10% (high). It counts this month’s ${usd(action.amount_usd, 0)}, still to invest.`);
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
