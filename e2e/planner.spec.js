// The investment planner (B, 24 Dec 2026): a page of its own, opened from Portfolio. The demo's made-up funds, and the
// engine's own answers.
import { test, expect, NOW, setUp, app } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute } from '../app/js/model.js';
import { usd } from '../app/js/format.js';
import { planner } from '../engine/index.js';
import { openingChoice, openingFrom, inputOf, meaning, answerWords, monthAfter } from '../app/js/views/planner.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('../app/js/views/planner.js').PlannerChoice} PlannerChoice */
const BUY_DAY = '2027-02-02T09:00:00Z';
const resultAt = (/** @type {string} */ at) => { const files = demoFiles(at); return compute(files, files.buys, at).result; };
const own = openingFrom(resultAt(NOW));
/** The engine's answer for a choice. @param {Partial<PlannerChoice>} c */
const plan = (c) => { const i = inputOf({ ...openingChoice(), ...c }, own); return { p: planner(i), words: answerWords(planner(i), i, own) }; };

/** @param {Page} page @param {string} [at] */
async function open(page, at = NOW) {
  await page.clock.setSystemTime(new Date(at));
  await page.goto('./?demo=1#portfolio');
  await page.locator('[data-open-planner]').click();
  await expect(page.locator('[data-view="planner"]')).toBeVisible();
}
const answer = (/** @type {Page} */ page) => page.locator('[data-plan-answer]');
const tile = (/** @type {Page} */ page, /** @type {string} */ key) => page.locator(`[data-plan-field="${key}"]`);
const ask = (/** @type {Page} */ page, /** @type {string} */ find) => page.locator(`[data-plan-find="${find}"]`).click();
/** Types a figure into its tile. @param {Page} page @param {string} key @param {string} text @param {string} [end] */
async function type(page, key, text, end = 'Enter') {
  if (await tile(page, key).getAttribute('aria-pressed') !== 'true') await tile(page, key).click();
  await tile(page, key).click();
  const box = page.locator(`[data-plan-type="${key}"]`);
  await expect(box).toBeFocused();
  await box.fill(text);
  await page.keyboard.press(end);
}
/** Everything the page says about a choice is the engine's. @param {Page} page @param {Partial<PlannerChoice>} c */
async function expectPlan(page, c) {
  const { p, words } = plan(c);
  await expect(page.locator('[data-plan-label]')).toHaveText(words.label);
  await expect(answer(page)).toHaveText(words.lead.map(([n, unit]) => (unit ? `${n} ${unit}` : n)).join(' '));
  await expect(page.locator('[data-plan-line]')).toHaveText(words.line);
  await expect(page.locator('[data-plan-three] dt')).toHaveText(words.three.map((t) => t[0]));
  await expect(page.locator('[data-plan-three] dd')).toHaveText(words.three.map((t) => t[1]));
  await expect(page.locator('[data-plan-fact] dd')).toHaveText(meaning(p, own).map((r) => r[1]));
}

test.describe('the investment planner', () => {
  test('opens from the top of Portfolio on the portfolio\'s own figures, as a full page, and Back returns to the same place', async ({ page }) => {
    await page.clock.setSystemTime(new Date(NOW));
    await page.goto('./?demo=1#portfolio');
    await page.evaluate(() => scrollTo(0, 500));
    const pill = page.locator('[data-open-planner]');
    await expect(pill).toHaveAccessibleName('Planner');
    await pill.click();
    await expect(page.getByRole('heading', { name: 'Investment planner' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
    await expect(page.locator('[data-plan-find="value"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(tile(page, 'monthly').locator('b')).toHaveText(usd(own.monthly, 0));
    await expect(tile(page, 'start').locator('b')).toHaveText(usd(own.start, 0));
    await expect(page.locator('[data-plan-reset]')).toBeHidden();
    await expectPlan(page, {});
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.locator('[data-view="portfolio"]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(500);
  });

  test('each question is the engine\'s answer, and its tiles are the figures that go into it', async ({ page }) => {
    await open(page);
    for (const [find, keys] of /** @type {const} */ ([['monthly', ['goal', 'years', 'rate', 'step', 'start']], ['years', ['goal', 'monthly', 'rate', 'step', 'start']], ['value', ['monthly', 'years', 'rate', 'step', 'start']]])) {
      await ask(page, find);
      await expectPlan(page, { find });
      expect(await page.locator('[data-plan-field]').evaluateAll((all) => all.map((t) => t.getAttribute('data-plan-field')))).toEqual([...keys]);
      await expect(page.locator('.plan-goal')).toBeVisible({ visible: find !== 'value' });
      // the chosen tile is always one of those shown
      await expect(page.locator('.plan-tile[aria-pressed="true"]')).toHaveCount(1);
    }
    await ask(page, 'years');
    await expect(page.locator('.plan-means h3')).toHaveText(`What it means in ${monthAfter(own.today, plan({ find: 'years' }).p.months)}`);
  });

  test('a typed figure counts to the dollar, wherever the ruler\'s marks are; leaving it keeps it, Escape and nonsense do not', async ({ page }) => {
    await open(page);
    await type(page, 'monthly', '1234');
    await expect(tile(page, 'monthly').locator('b')).toHaveText('$1,234');
    await expectPlan(page, { monthly: 1234 });
    await type(page, 'rate', '6.5', 'Tab');
    await expectPlan(page, { monthly: 1234, rate: 6.5 });
    await type(page, 'years', '7', 'Escape');
    await type(page, 'years', 'seven');
    await expect(tile(page, 'years').locator('b')).toHaveText('20');
    // the ruler came to rest beside the typed figure and did not change it
    await tile(page, 'monthly').click();
    await page.waitForTimeout(300);
    await expect(tile(page, 'monthly').locator('b')).toHaveText('$1,234');
    await expectPlan(page, { monthly: 1234, rate: 6.5 });
  });

  test('the ruler turns the chosen figure: slid by hand or by the keyboard, and it says its value', async ({ page }) => {
    await open(page);
    const strip = page.locator('[data-plan-ruler]');
    await expect(strip).toHaveAttribute('aria-valuetext', usd(own.monthly, 0));
    await tile(page, 'years').click();
    await expect(strip).toHaveAttribute('aria-label', 'Years');
    await strip.press('ArrowRight');
    await strip.press('ArrowRight');
    await strip.press('ArrowLeft');
    await expect(strip).toHaveAttribute('aria-valuenow', '21');
    await expectPlan(page, { years: 21 });
    // slid nine marks on, it settles on 30 and the page follows
    await strip.evaluate((el) => { el.scrollLeft += 9 * 14; });
    await expect(tile(page, 'years').locator('b')).toHaveText('30');
    await expectPlan(page, { years: 30 });
    await strip.press('End');
    await expect(tile(page, 'years').locator('b')).toHaveText('50');
    await strip.press('ArrowRight');
    await expectPlan(page, { years: 50 });
    // the needle stands on the mark of the value
    const off = await page.evaluate(() => {
      const mid = (/** @type {Element | undefined | null} */ el) => { const b = /** @type {Element} */ (el).getBoundingClientRect(); return b.left + b.width / 2; };
      return mid(document.querySelector('.ruler-needle')) - mid([...document.querySelectorAll('.ruler-strip i')].at(-1));
    });
    expect(Math.abs(off)).toBeLessThan(1);
    // a figure typed past the ruler's end has no mark, so there is no needle to say otherwise
    await type(page, 'monthly', '50000');
    await expect(page.locator('.ruler-needle')).toBeHidden();
    await type(page, 'monthly', '1000');
    await expect(page.locator('.ruler-needle')).toBeVisible();
  });

  test('a finger on the picture reads a year, and lifting it brings the answer back', async ({ page }) => {
    await open(page);
    await ask(page, 'monthly');
    const { p, words } = plan({ find: 'monthly' }), row = p.rows[10], base = Number(own.today.slice(0, 4));
    const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('[data-plan-plot]').boundingBox());
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect(page.locator('[data-plan-label]')).toHaveText(`Value after 10 years, in ${base + 10}`);
    await expect(answer(page)).toHaveText(usd(row.mid, 0));
    await expect(page.locator('[data-plan-three] dd')).toHaveText([row.low, row.high, row.put_in].map((v) => usd(v, 0)));
    await expect(page.locator('.pr-hair')).toBeVisible();
    await page.mouse.up();
    await expect(answer(page)).toHaveText(words.lead[0][0]);
    await expect(page.locator('.pr-hair')).toBeHidden();
  });

  test('what is changed stays while the app is open; Reset puts it back; nothing is stored', async ({ page }) => {
    await open(page);
    const stored = await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()));
    await ask(page, 'monthly');
    await type(page, 'goal', '750000');
    await expect(page.locator('[data-plan-reset]')).toBeVisible();
    await page.getByRole('button', { name: 'Back' }).click();
    await page.locator('[data-proj-card]').click();
    await expectPlan(page, { find: 'monthly', goal: 750000 });
    await page.locator('[data-plan-reset]').click();
    await expectPlan(page, { find: 'monthly' });
    await expect(page.locator('[data-plan-reset]')).toBeHidden();
    expect(await page.evaluate(() => JSON.stringify(Object.entries(localStorage).sort()))).toBe(stored);
    await page.reload();
    await expect(page.locator('[data-plan-find="value"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('a note says what the return rests on, that a raise is not a return, and what the start counts', async ({ page }) => {
    await open(page, BUY_DAY);
    const note = page.locator('[data-plan-note]'), due = resultAt(BUY_DAY).action[0];
    expect(due.state).not.toBe('done');
    await expect(note).toBeHidden();
    await tile(page, 'rate').click();
    await expect(note).toContainText('S&P 500, 1928 to 2025: about 10% a year.');
    await tile(page, 'step').click();
    await expect(note).toContainText('Not a return.');
    await tile(page, 'start').click();
    await expect(note).toHaveText(`The portfolio’s value now and this month’s ${usd(due.amount_usd, 0)}, still to invest.`);
    await expect(page.locator('.plan-about')).toContainText('An illustration, not a forecast');
    await expect(page.locator('.plan-about a.rule-link')).toHaveAttribute('href', 'RULES.md#14-investment-planner');
  });

  test('a sync that ends while a figure is being typed leaves the page alone', async ({ page }) => {
    await setUp(page);
    await page.evaluate(() => { location.hash = '#planner'; });
    await tile(page, 'monthly').click();
    await page.locator('[data-plan-type="monthly"]').fill('77');
    await page.evaluate(() => { window.dispatchEvent(new Event('online')); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(800);
    await expect(page.locator('[data-plan-type="monthly"]')).toHaveValue('77');
    await expect(app(page)).toBeVisible();
  });

  test('nothing is wider than the narrowest phone, and no figure is cut off, at the largest amounts', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await open(page);
    await type(page, 'monthly', '100000');
    await type(page, 'years', '50');
    await type(page, 'rate', '15');
    await type(page, 'start', '100000000');
    for (const find of ['value', 'monthly', 'years']) {
      await ask(page, find);
      if (find !== 'value') await type(page, 'goal', '100000000');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), find).toBeLessThanOrEqual(0);
      const cut = await page.locator('[data-plan-answer], .plan-tile b, .plan-tile small, [data-plan-three] dd, .plan-pick button, .pr-facts dd').evaluateAll((all) => all.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline').map((el) => el.textContent));
      expect(cut, find).toEqual([]);
    }
  });
});
