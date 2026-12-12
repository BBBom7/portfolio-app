// Each component by itself, on a page the test server adds (e2e/pages/components.html), under the app's own
// content security policy and with the demo's made-up funds. What the page should show is worked out here from
// the same engine and the same demo.
import { test, expect } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute } from '../app/js/model.js';
import { gauge, valueSeries } from '../app/js/chart.js';
import { usd } from '../app/js/format.js';
import { stepsLine } from '../app/js/views/gauge.js';
import { sizedAgain } from '../app/js/views/tickets.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */

const WHEN = '2027-02-02T09:00:00Z';   // a Tuesday inside the buying window
const files = demoFiles(WHEN);
const result = compute(files, files.buys, WHEN).result;
const orders = result.buy_plan;
const close = (/** @type {string} */ t) => /** @type {number} */ (files.prices.funds[t].at(-1)?.[2]);

/** @param {Page} page @param {string} [more] */
async function open(page, more = '') {
  await page.goto(`/components.html?now=${WHEN}${more}`);
  await expect(page.locator('html[data-ready]')).toBeAttached();
}

/** A token's color as the browser reads it. @param {Page} page @param {string} token */
const tokenColor = (page, token) => page.evaluate((name) => {
  const probe = document.createElement('span');
  document.body.append(probe);
  probe.style.color = getComputedStyle(document.documentElement).getPropertyValue(name);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}, token);

/** Where a part sits along its bar, as a share of the bar in percent. @param {Locator} bar @param {string} part @param {'right' | 'middle'} edge */
const along = (bar, part, edge) => bar.evaluate((el, [selector, which]) => {
  const whole = el.getBoundingClientRect();
  return [...el.querySelectorAll(selector)].map((p) => {
    const r = p.getBoundingClientRect();
    return Math.round(((which === 'right' ? r.right : (r.left + r.right) / 2) - whole.left) / whole.width * 1000) / 10;
  });
}, [part, edge]);

test.describe('charts', () => {
  test('a dip gauge is three steps, each with where it starts; the steps the engine\'s level has reached are filled, never in brass or the color of a loss', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page);
    expect(result.dips.length).toBeGreaterThan(0);
    const pct = (/** @type {number} */ n) => `${Number(n.toFixed(1))}%`;
    const on = await tokenColor(page, '--step-on'), onText = await tokenColor(page, '--on-step-on');
    expect(on).toBe(await tokenColor(page, '--text'));
    for (const color of [await tokenColor(page, '--accent'), await tokenColor(page, '--loss')]) expect(on).not.toBe(color);
    for (const dip of result.dips) {
      const g = gauge(dip);
      // the whole gauge, as on Dips
      const whole = page.locator(`[data-steps-for="${dip.ticker}"]`), steps = whole.locator('.step');
      await expect(steps).toHaveCount(3);
      await expect(whole.locator('.steps')).toHaveAttribute('aria-label', `Down ${pct(dip.set_drop)} over ${g.period}. ${g.steps.map((s) => `${s.name} from ${pct(s.from)}, ${s.reached ? 'reached' : 'not reached'}`).join('. ')}.`);
      for (const [i, s] of g.steps.entries()) {
        const step = steps.nth(i);
        await expect(step.locator('strong')).toHaveText(s.name);
        await expect(step.locator('span')).toHaveText(`from ${pct(s.from)}`);
        expect(s.reached).toBe(i < dip.level);
        const drawn = await step.evaluate((el) => { const c = getComputedStyle(el); return { fill: c.backgroundColor, text: c.color, fits: el.scrollWidth <= el.clientWidth }; });
        expect(drawn.fill).toBe(s.reached ? on : await tokenColor(page, '--bg'));
        if (s.reached) expect(drawn.text).toBe(onText);
        expect(drawn.fits, `${s.name} does not fit its step at 375 points`).toBe(true);
      }
      await expect(whole.locator('.steps-line')).toHaveText(stepsLine(dip));
      // the card on Today: the level, the drop, and the same three steps, named
      const card = page.locator(`[data-case="dips"] [data-dip="${dip.ticker}"]`);
      await expect(card).toContainText(dip.level_name);
      await expect(card).toContainText(`−${pct(dip.set_drop)}`);
      await expect(card.locator('.step strong')).toHaveText(g.steps.map((s) => s.name));
      await expect(card.locator('.step span')).toHaveText(g.steps.map((s) => `from ${pct(s.from)}`));
      for (const fits of await card.locator('.step').evaluateAll((all) => all.map((el) => el.scrollWidth <= el.clientWidth))) expect(fits).toBe(true);
      expect(await card.locator('.step[data-reached="yes"]').count()).toBe(dip.level);
      expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    // the track gauge and its sentence are gone
    await expect(page.locator('.gauge, .gauge-fill, .gauge-tick, [data-scale]')).toHaveCount(0);
  });

  test('a target bar shows the weight, the target as a line across it, and the gap in dollars', async ({ page }) => {
    await open(page);
    const scale = Math.max(...result.positions.flatMap((p) => [p.weight, p.target])) * 1.1;
    for (const p of result.positions) {
      const row = page.locator(`[data-row="${p.ticker}"]`), bar = row.locator('.target-bar');
      const [fill] = await along(bar, '.bar-fill', 'right'), [mark] = await along(bar, '.bar-mark', 'middle');
      expect(Math.abs(fill - p.weight / scale * 100)).toBeLessThan(0.6);
      expect(Math.abs(mark - p.target / scale * 100)).toBeLessThan(0.6);
      const gap = /** @type {number} */ (p.gap_usd);
      await expect(row.locator('[data-gap]')).toHaveText(`${usd(Math.abs(gap), 0)} ${gap > 0 ? 'under' : 'over'} target`);
      await expect(bar).toHaveAttribute('aria-label', `${p.weight.toFixed(1)}% of the portfolio, against a target of ${p.target.toFixed(1)}.`.replace(/(\d)\.$/, '$1%.'));
    }
  });

  test('the value line carries one mark for each day with a purchase, and the projection is a band around a line', async ({ page }) => {
    await open(page);
    const series = valueSeries({ plan: files.plan, prices: files.prices, holdings: files.holdings ?? [], buys: files.buys });
    expect(series.purchases.length).toBeGreaterThan(1);
    const line = page.locator('[data-case="value-line"] svg');
    await expect(line).toHaveAttribute('role', 'img');
    await expect(line.locator('[data-purchase-dot]')).toHaveCount(series.purchases.length);
    expect(await line.locator('.chart-line').getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+(L[\d.]+ [\d.]+)+$/);
    // every mark sits on the line, inside the drawing
    const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await line.boundingBox());
    for (const dot of await line.locator('[data-purchase-dot]').all()) {
      const d = /** @type {{ x: number, y: number, width: number, height: number }} */ (await dot.boundingBox());
      expect(d.x + d.width / 2).toBeGreaterThanOrEqual(box.x - 1);
      expect(d.x + d.width / 2).toBeLessThanOrEqual(box.x + box.width + 1);
    }
    const band = page.locator('[data-case="projection"] svg');
    expect(await band.locator('.chart-band').getAttribute('d')).toMatch(/Z$/);
    await expect(band.locator('.chart-line')).toHaveCount(1);
    await expect(band.locator('.chart-put-in')).toHaveCount(1);
    // the value line carries a dashed line too: what was put in, which ends at the engine's "invested"
    await expect(line.locator('.chart-put-in')).toHaveCount(1);
    expect(Math.abs(/** @type {number} */ (series.points.at(-1)?.putIn) - result.summary[0].invested)).toBeLessThan(0.005);
    await expect(page.locator('[data-case="sparkline"] svg .chart-end')).toHaveCount(1);
    // the charts are drawn in the neutral colors
    expect(await line.locator('.chart-line').evaluate((el) => getComputedStyle(el).stroke)).toBe(await tokenColor(page, '--chart-line'));
  });
});

test.describe('rolling numbers', () => {
  /** The digit each strip has slid to, read from where the strip sits. @param {Page} page */
  const settled = (page) => page.locator('[data-hero] .roll-digit').evaluateAll((all) => all.map((d) => {
    const strip = /** @type {HTMLElement} */ (d.lastElementChild);
    const moved = new DOMMatrixReadOnly(getComputedStyle(strip).transform).m42;
    return Math.round(-moved / (strip.getBoundingClientRect().height / 10));
  }).join(''));

  test('a figure is there as plain text to be read out, and each digit slides to its new place when the figure changes', async ({ page }) => {
    await open(page);
    const first = usd(result.summary[0].total, 0), next = usd(result.summary[0].total + 174.85, 0);
    const hero = page.locator('[data-hero]');
    await expect(hero.locator('[data-fact="hero"]')).toHaveText(first);
    await expect(hero.locator('.roll-digits')).toHaveAttribute('aria-hidden', 'true');
    await expect(hero.locator('.roll-digit')).toHaveCount(first.replace(/\D/g, '').length);
    await expect.poll(() => settled(page)).toBe(first.replace(/\D/g, ''));
    // whole dollars: no dot and no cents, and every digit at the hero size
    expect(first).toMatch(/^\$[\d,]+$/);
    const sizes = await hero.locator('.roll-digit').evaluateAll((all) => [...new Set(all.map((d) => getComputedStyle(d).fontSize))]);
    expect(sizes).toEqual(['56px']);

    await page.locator('[data-next]').click();
    await expect(hero.locator('[data-fact="hero"]')).toHaveText(next);
    await expect.poll(() => settled(page)).toBe(next.replace(/\D/g, ''));
    // a figure of another length is built again, not squeezed into the old one
    await page.locator('[data-next]').click();
    await expect(hero.locator('[data-fact="hero"]')).toHaveText('$100');   // 99.50, to the nearest dollar
    await expect(hero.locator('.roll-digit')).toHaveCount(3);
  });

  test('with Reduce Motion on, nothing rolls and the sheet does not slide', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    expect(await page.locator('[data-hero] .roll-strip').first().evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
    await page.locator('[data-open="orders"]').click();
    const sheet = page.getByRole('dialog', { name: 'February orders' });
    expect(await sheet.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0s');
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
  });
});

test.describe('the tab bar', () => {
  test('five places, the current one marked and in brass, and a labelled dot where something waits', async ({ page }) => {
    await open(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link')).toHaveText(['Today', 'Portfolio', 'Dips', 'Activity', 'Info']);
    const today = nav.getByRole('link', { name: 'Today' });
    await expect(today).toHaveAttribute('aria-current', 'page');
    expect(await today.evaluate((el) => getComputedStyle(el).color)).toBe(await tokenColor(page, '--tab-current'));
    expect(await nav.getByRole('link', { name: 'Portfolio' }).evaluate((el) => getComputedStyle(el).color)).toBe(await tokenColor(page, '--text-2'));
    const dot = nav.getByRole('img', { name: `${result.dips.length} dips open` });
    await expect(dot).toBeVisible();
    expect(await dot.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenColor(page, '--text'));
    for (const link of await nav.getByRole('link').all()) expect((/** @type {{ height: number }} */ (await link.boundingBox())).height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('the bottom sheet', () => {
  const sheet = (/** @type {Page} */ page) => page.getByRole('dialog', { name: 'February orders' });
  const closed = (/** @type {Page} */ page) => page.evaluate(() => /** @type {any} */ (window).sheetClosed);
  /** Pulls the sheet's top down by `by` pixels in `steps` moves. @param {Page} page @param {number} by @param {number} steps @param {boolean} letGo */
  async function pull(page, by, steps, letGo) {
    const grip = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('.sheet-grip').boundingBox());
    const x = grip.x + grip.width / 2, y = grip.y + grip.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) await page.mouse.move(x, y + (by * i) / steps);
    if (letGo) await page.mouse.up();
  }

  test('it opens over the page, takes the focus, and closes by Escape, by its button and by a tap outside', async ({ page }) => {
    await open(page);
    const opener = page.locator('[data-open="orders"]');
    await opener.click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).toHaveAttribute('aria-modal', 'true');
    await expect(sheet(page)).toBeFocused();
    await expect(page.locator('#cases')).toHaveAttribute('inert', '');
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(page.locator('#cases')).not.toHaveAttribute('inert', '');
    expect(await closed(page)).toBe(1);

    await opener.click();
    await sheet(page).getByRole('button', { name: 'Close' }).click();
    await expect(sheet(page)).toHaveCount(0);

    await opener.click();
    await expect(sheet(page)).toBeVisible();
    await page.mouse.click(196, 20);   // above the sheet
    await expect(sheet(page)).toHaveCount(0);
    expect(await closed(page)).toBe(3);
  });

  test('pulled by its top it follows the finger: let go a little way down it goes back, far down it closes, and a flick closes it', async ({ page }) => {
    await open(page);
    await page.locator('[data-open="orders"]').click();
    await expect(sheet(page)).toBeVisible();
    await expect.poll(() => sheet(page).evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42)).toBe(0);
    const top = (/** @type {{ y: number }} */ (await sheet(page).boundingBox())).y;

    await pull(page, 60, 6, false);
    // held 60 pixels down: the sheet is 60 pixels down, with no slide in between
    expect(Math.round((/** @type {{ y: number }} */ (await sheet(page).boundingBox())).y - top)).toBe(60);
    await page.waitForTimeout(150);   // held still, so it is let go without a flick
    await page.mouse.up();
    await expect.poll(async () => Math.round((/** @type {{ y: number }} */ (await sheet(page).boundingBox())).y - top)).toBe(0);
    await expect(sheet(page)).toBeVisible();
    expect(await closed(page)).toBe(0);

    // far down and held still: it is the distance that closes it, not the speed
    await pull(page, 420, 12, false);
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect(sheet(page)).toHaveCount(0);
    expect(await closed(page)).toBe(1);

    // a short, quick flick closes it too
    await page.locator('[data-open="orders"]').click();
    await expect.poll(() => sheet(page).evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42)).toBe(0);
    await pull(page, 90, 3, true);
    await expect(sheet(page)).toHaveCount(0);
    expect(await closed(page)).toBe(2);
  });
});

test.describe('order tickets', () => {
  const ticket = (/** @type {Page} */ page, /** @type {string} */ t) => page.locator(`[data-ticket="${t}"]`);
  const value = (/** @type {Locator} */ el, /** @type {string} */ field) => el.locator(`[data-copy="${field}"] [data-value]`);
  const price = (/** @type {Locator} */ el) => el.getByRole('textbox');
  const moved = (/** @type {Locator} */ el) => el.locator('[data-moved]');
  const total = (/** @type {{ orders: number, spend: number, fees: number, left: number }} */ t) => `${t.orders} ${t.orders === 1 ? 'order' : 'orders'}, ${usd(t.spend + t.fees)} with fees. ${usd(t.left)} left over.`;
  /** What the engine sizes with these prices. @param {Record<string, number>} asks */
  const sized = (asks) => compute(files, files.buys, WHEN, asks).result;
  /** The sentence a ticket shows once its order has been sized again. @param {any} order @param {any} planned */
  const again = (order, planned) => { const s = sizedAgain(order, planned, true); return s ? `${s.lead}${s.order}${s.rest}` : ''; };

  /** @param {Page} page */
  async function seeOrders(page) {
    await open(page);
    // The page's clipboard is replaced by a list the test can read; nothing reaches the computer's own.
    await page.evaluate(() => {
      const copied = /** @type {string[]} */ ([]);
      Object.assign(window, { copied });
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (/** @type {string} */ text) => { copied.push(text); } } });
    });
    await page.locator('[data-open="orders"]').click();
    await expect(page.getByRole('dialog', { name: 'February orders' })).toBeVisible();
  }

  test('each order is a ticket that says what to type into IBKR, with the engine\'s own figures; the quantity and the limit price copy at a tap', async ({ page }) => {
    expect(orders.length).toBeGreaterThanOrEqual(2);
    await seeOrders(page);
    await expect(page.locator('[data-ticket]')).toHaveCount(orders.length);
    for (const o of orders) {
      const el = ticket(page, o.ticker);
      await expect(el.locator('.ticket-lead')).toHaveText('In IBKR, place a limit order to buy:');
      // two large fields, each with its own copy button, and nothing else on the ticket copies
      await expect(el.locator('.copy')).toHaveCount(2);
      await expect(el.locator('[data-copy="quantity"] .copy-key')).toHaveText('Quantity');
      await expect(el.locator('[data-copy="limit"] .copy-key')).toHaveText('Limit price');
      await expect(value(el, 'quantity')).toHaveText(String(o.shares));
      await expect(value(el, 'limit')).toHaveText(o.limit.toFixed(2));
      // the ticker, the exchange and the currency are for checking: shown, with no copy mark
      await expect(el.locator('[data-where]')).toHaveText(`${o.ticker} · LSEETF · USD`);
      await expect(el.locator('[data-where] svg, [data-where] button')).toHaveCount(0);
      await expect(el.locator('[data-cost]')).toHaveText(usd(o.cost));
      // the field for IBKR's price is not shown until it is asked for
      await expect(el.locator('[data-panel]')).toBeHidden();
      await expect(moved(el)).toHaveText('Price moved?');
      await expect(el.locator('[data-fill]')).toHaveText('Mark Filled');
      await expect(el.locator('.ticket-done')).toBeHidden();
    }
    await expect(page.locator('[data-fact="orders-total"]')).toHaveText(total(result.order_total[0]));

    const first = orders[0], el = ticket(page, first.ticker);
    for (const field of ['quantity', 'limit']) await el.locator(`[data-copy="${field}"]`).click();
    expect(await page.evaluate(() => /** @type {any} */ (window).copied)).toEqual([String(first.shares), first.limit.toFixed(2)]);
    await expect(page.getByRole('status')).toHaveText(`${first.ticker} limit price copied`);
    await expect(el.getByRole('button', { name: `Copy quantity, ${first.shares}` })).toBeVisible();
    await expect(el.getByRole('button', { name: `Copy limit price, ${first.limit.toFixed(2)}` })).toBeVisible();
    // a copy button is large enough for a thumb, and so are the two buttons under it
    for (const b of await el.locator('.copy, [data-moved], [data-fill]').all()) expect((/** @type {{ height: number }} */ (await b.boundingBox())).height).toBeGreaterThanOrEqual(44);
  });

  test('the word "ask" is nowhere on the sheet: not in what is shown, not in what a screen reader is told', async ({ page }) => {
    await seeOrders(page);
    const sheet = page.getByRole('dialog', { name: 'February orders' });
    await moved(ticket(page, orders[0].ticker)).click();
    await sheet.locator('summary').click();
    const words = await sheet.evaluate((el) => [el.textContent ?? '', ...[...el.querySelectorAll('*')].flatMap((n) => [n.getAttribute('aria-label'), n.getAttribute('placeholder'), n.getAttribute('title')])].filter(Boolean).join(' \n '));
    expect(words).toContain('IBKR\u2019s price now');
    expect(words).not.toMatch(/\bask\b/i);
  });

  test('"Price moved?" opens a field for IBKR\'s price; a price within 5% of the close sizes the order again by the engine, and "Use the planned price" puts the planned order back', async ({ page }) => {
    await seeOrders(page);
    const first = orders[0], el = ticket(page, first.ticker);
    const typed = (close(first.ticker) * 1.03).toFixed(2), want = sized({ [first.ticker]: Number(typed) });
    const order = /** @type {(typeof orders)[number]} */ (want.buy_plan.find((o) => o.ticker === first.ticker));
    await moved(el).click();
    await expect(el.locator('[data-panel]')).toBeVisible();
    await expect(el.locator('.price-now > span')).toHaveText('IBKR\u2019s price now');
    await expect(price(el)).toBeFocused();
    await expect(price(el)).toHaveAttribute('inputmode', 'decimal');
    await expect(price(el)).toHaveAttribute('placeholder', close(first.ticker).toFixed(2));
    await expect(moved(el)).toHaveText('Use the planned price');
    // opened and nothing typed: the order is still the planned one
    await expect(value(el, 'limit')).toHaveText(first.limit.toFixed(2));
    await expect(el.locator('[data-sized]')).toHaveText('');

    await page.keyboard.type(typed);
    await expect(price(el)).toBeFocused();
    await expect(price(el)).toHaveValue(typed);
    await expect(value(el, 'limit')).toHaveText(typed);
    await expect(value(el, 'quantity')).toHaveText(String(order.shares));
    await expect(el.locator('[data-cost]')).toHaveText(usd(order.cost));
    await expect(page.locator('[data-fact="orders-total"]')).toHaveText(total(want.order_total[0]));
    await expect(el.locator('.ticket-check')).toBeHidden();
    // one line says what changed, in the engine's figures
    expect(want.order_total[0].left).toBeGreaterThanOrEqual(0);
    await expect(el.locator('[data-sized]')).toHaveText(again(order, first));
    expect(again(order, first)).toMatch(/^Sized again: \d+ shares? at [\d.]+, \$[\d,.]+, in place of \d+ at [\d.]+\. The month\u2019s total stays within the budget\.$/);
    // the other tickets are the engine's too
    for (const o of want.buy_plan) await expect(value(ticket(page, o.ticker), 'quantity')).toHaveText(String(o.shares));

    await moved(el).click();
    await expect(el.locator('[data-panel]')).toBeHidden();
    await expect(moved(el)).toHaveText('Price moved?');
    await expect(moved(el)).toBeFocused();
    await expect(value(el, 'limit')).toHaveText(first.limit.toFixed(2));
    await expect(value(el, 'quantity')).toHaveText(String(first.shares));
    await expect(page.locator('[data-fact="orders-total"]')).toHaveText(total(result.order_total[0]));
    // asked for again, the field is empty
    await moved(el).click();
    await expect(price(el)).toHaveValue('');
    await expect(el.locator('[data-sized]')).toHaveText('');
  });

  test('a price more than 5% from the close is not used until it is confirmed, and Clear takes it back', async ({ page }) => {
    await seeOrders(page);
    const first = orders[0], el = ticket(page, first.ticker), last = close(first.ticker);
    const typed = (last * 1.07).toFixed(2), pct = (Math.round((Number(typed) / last - 1) * 10000) / 100).toFixed(1);
    await moved(el).click();
    await price(el).fill(typed);
    await expect(el.locator('[data-price-check]')).toHaveText(`${typed} is ${pct}% above the last close of ${last.toFixed(2)}. Use it?`);
    // nothing has been sized on it yet
    await expect(value(el, 'limit')).toHaveText(first.limit.toFixed(2));
    await expect(value(el, 'quantity')).toHaveText(String(first.shares));
    await expect(el.locator('[data-sized]')).toHaveText('');
    await expect(page.locator('[data-fact="orders-total"]')).toHaveText(total(result.order_total[0]));

    await el.getByRole('button', { name: 'Use This Price' }).click();
    const want = sized({ [first.ticker]: Number(typed) }), order = want.buy_plan.find((o) => o.ticker === first.ticker);
    await expect(el.locator('.ticket-check')).toBeHidden();
    await expect(value(el, 'limit')).toHaveText(typed);
    await expect(value(el, 'quantity')).toHaveText(String(order?.shares ?? 0));
    await expect(page.locator('[data-fact="orders-total"]')).toHaveText(total(want.order_total[0]));

    // a far price below the close asks too, and Clear takes it back
    const low = (last * 0.9).toFixed(2);
    await price(el).fill(low);
    await expect(el.locator('[data-price-check]')).toContainText('% below the last close');
    await el.getByRole('button', { name: 'Clear' }).click();
    await expect(price(el)).toHaveValue('');
    await expect(price(el)).toBeFocused();
    await expect(el.locator('.ticket-check')).toBeHidden();
    await expect(value(el, 'limit')).toHaveText(first.limit.toFixed(2));
    await expect(value(el, 'quantity')).toHaveText(String(first.shares));
  });

  test('what is not a price is said so and sizes nothing', async ({ page }) => {
    await seeOrders(page);
    const first = orders[0], el = ticket(page, first.ticker);
    await moved(el).click();
    await price(el).fill('12x');
    await expect(el.getByRole('alert')).toHaveText('Type a price, such as 135.40.');
    await expect(price(el)).toHaveAttribute('aria-invalid', 'true');
    await expect(value(el, 'limit')).toHaveText(first.limit.toFixed(2));
    await price(el).fill('');
    await expect(el.locator('.ticket-note')).toHaveText('');
    await expect(price(el)).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('"Mark Filled" records that order as sized and folds the ticket to one line; Edit opens the purchase, Undo takes it back, and All Filled marks what is left', async ({ page }) => {
    await seeOrders(page);
    const filled = () => page.evaluate(() => /** @type {any} */ (window).filled);
    const second = orders[1], el = ticket(page, second.ticker);
    await el.locator('[data-fill]').click();
    expect(await filled()).toEqual([{ ticker: second.ticker, shares: second.shares, limit: second.limit }]);
    await expect(el).toHaveClass(/is-filled/);
    // one line: a green check, what was filled, then Edit and Undo
    await expect(el.locator('.ticket-body')).toBeHidden();
    await expect(el.locator('[data-done]')).toHaveText(`Filled: ${second.shares} ${second.shares === 1 ? 'share' : 'shares'} at ${second.limit.toFixed(2)}`);
    expect(await el.locator('.done-check').evaluate((n) => getComputedStyle(n).backgroundColor)).toBe(await tokenColor(page, '--gain'));
    await expect(el.locator('.done-links button')).toHaveText(['Edit', 'Undo']);
    await expect(el.locator('[data-undo]')).toBeFocused();
    await expect(el.locator('[data-cost]')).toHaveText(usd(second.cost));
    // the list stays put: the other orders keep their shares
    for (const o of orders.filter((x) => x.ticker !== second.ticker)) await expect(value(ticket(page, o.ticker), 'quantity')).toHaveText(String(o.shares));

    await el.getByRole('button', { name: /^Edit/ }).click();
    expect(await page.evaluate(() => /** @type {any} */ (window).edited)).toEqual([second.ticker]);

    await el.getByRole('button', { name: /^Undo/ }).click();
    expect(await filled()).toEqual([]);
    await expect(el.locator('.ticket-body')).toBeVisible();
    await expect(el.locator('.ticket-done')).toBeHidden();
    await expect(el.locator('[data-fill]')).toBeFocused();
    await expect(value(el, 'quantity')).toHaveText(String(second.shares));

    // "Mark Filled" is a filled button, and not the brass one
    const fill2 = await tokenColor(page, '--fill-2');
    expect(await el.locator('[data-fill]').evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(fill2);
    expect(fill2).not.toBe(await tokenColor(page, '--accent'));

    const all = page.getByRole('button', { name: 'All Filled' });
    await all.click();
    expect((await filled()).map((/** @type {any} */ f) => f.ticker).sort()).toEqual(orders.map((o) => o.ticker).sort());
    for (const o of orders) await expect(ticket(page, o.ticker).locator('[data-done]')).toHaveText(/^Filled: /);
    await expect(all).toBeDisabled();
    // All Filled is the one brass action on the sheet
    expect(await all.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(await tokenColor(page, '--accent'));
    expect(await page.getByRole('dialog').locator('button').evaluateAll((list, brass) => list.filter((b) => getComputedStyle(b).backgroundColor === brass).length, await tokenColor(page, '--accent'))).toBe(1);
  });

  test('an order marked filled after its price moved is recorded at the limit price shown', async ({ page }) => {
    await seeOrders(page);
    const first = orders[0], el = ticket(page, first.ticker);
    const typed = (close(first.ticker) * 1.02).toFixed(2), order = sized({ [first.ticker]: Number(typed) }).buy_plan.find((o) => o.ticker === first.ticker);
    expect(order?.shares).toBeGreaterThan(0);
    await moved(el).click();
    await price(el).fill(typed);
    await expect(value(el, 'limit')).toHaveText(typed);
    await el.locator('[data-fill]').click();
    expect(await page.evaluate(() => /** @type {any} */ (window).filled)).toEqual([{ ticker: first.ticker, shares: order?.shares, limit: Number(typed) }]);
    await expect(el.locator('[data-done]')).toHaveText(`Filled: ${order?.shares} ${order?.shares === 1 ? 'share' : 'shares'} at ${typed}`);
  });

  test('the sheet\'s help is one step down, before the tickets, in plain words', async ({ page }) => {
    await seeOrders(page);
    const help = page.getByRole('dialog').locator('details');
    await expect(help.locator('dl')).toBeHidden();
    // it is found before the first ticket, not after the last
    expect(await help.evaluate((el) => Boolean(el.compareDocumentPosition(/** @type {Element} */ (document.querySelector('[data-ticket]'))) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    await help.locator('summary').click();
    await expect(help.locator('dt')).toHaveText(['Limit price', 'Mark Filled', 'Price moved?']);
    await expect(help.locator('dd')).toHaveText([
      'The highest price you will pay. You set it in IBKR.',
      'IBKR bought the shares. The purchase is recorded at the limit price shown.',
      'Optional. Only when IBKR\u2019s price is above the limit price and the order should still go in today.',
    ]);
  });
});

test.describe('components in the light color scheme', () => {
  test('the steps, the bars and the sheet take the light colors', async ({ page }) => {
    await open(page, '&scheme=light');
    const text = await tokenColor(page, '--text');
    expect(text).toBe('rgb(11, 14, 20)');
    // a reached step is ink with white lettering
    expect(await page.locator('.step[data-reached="yes"]').first().evaluate((el) => { const c = getComputedStyle(el); return [c.backgroundColor, c.color]; })).toEqual([text, 'rgb(255, 255, 255)']);
    expect(await page.locator('.bar-fill').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(text);
    await page.locator('[data-open="orders"]').click();
    const sheet = page.getByRole('dialog', { name: 'February orders' });
    expect(await sheet.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenColor(page, '--surface'));
  });
});

test.describe('ticker pills', () => {
  const draw = (/** @type {Locator} */ el) => el.evaluate((node) => {
    const s = getComputedStyle(node), box = node.getBoundingClientRect();
    return { fill: s.backgroundImage, text: s.color, height: box.height, round: parseFloat(s.borderTopLeftRadius) >= box.height / 2, weight: s.fontWeight, tracking: s.letterSpacing, size: s.fontSize, shadow: s.boxShadow };
  });

  test('each fund is its ticker in white, in a pill of its own color; a fund the data gives no color gets the plain pill', async ({ page }) => {
    await open(page);
    const sheet = page.locator('[data-case="pills"] .pill-sheet').first();
    const funds = /** @type {Record<string, { color: string }>} */ (files.badges.funds);
    for (const [ticker, b] of Object.entries(funds)) {
      const el = sheet.locator(`[data-pill="${ticker}"]`);
      await expect(el).toHaveText(ticker);
      await expect(el).toHaveAttribute('data-hue', b.color);
      // the ticker is text a screen reader reads, and nothing in a pill is a picture
      await expect(el).not.toHaveAttribute('aria-hidden');
      await expect(el.locator('img, svg')).toHaveCount(0);
      const drawn = await draw(el);
      expect(drawn.fill).toMatch(/^linear-gradient\(/);
      expect(drawn.text).toBe('rgb(255, 255, 255)');
      expect(drawn.height).toBe(30);
      expect(drawn.round).toBe(true);
      expect(drawn.weight).toBe('650');
      expect(parseFloat(drawn.tracking)).toBeCloseTo(0.02 * parseFloat(drawn.size), 2);
      // a line of light and a rim inside, one soft pixel of shadow under
      expect(drawn.shadow.match(/inset/g)).toHaveLength(2);
      expect(drawn.shadow.split(/,(?![^(]*\))/)).toHaveLength(3);
      // the fund's name follows the pill, in the quiet color
      const name = el.locator('xpath=following-sibling::*[1]');
      await expect(name).toHaveText(/** @type {string} */ (files.plan.find((/** @type {{ ticker: string }} */ p) => p.ticker === ticker)?.label));
      expect(await name.evaluate((n) => getComputedStyle(n).color)).toBe(await tokenColor(page, '--text-2'));
    }
    // no two demo funds share a color
    const fills = await sheet.locator('[data-pill]').evaluateAll((all) => all.map((n) => getComputedStyle(n).backgroundImage));
    expect(new Set(fills).size).toBe(fills.length);

    const plain = sheet.locator('[data-pill="NEWF"]');
    await expect(plain).toHaveAttribute('data-hue', 'plain');
    await expect(plain).toHaveText('NEWF');
    expect((await draw(plain)).fill).toMatch(/^linear-gradient\(/);
  });

  test('one pill for each fund wherever it is named: dip cards, target rows and order tickets', async ({ page }) => {
    await open(page);
    for (const dip of result.dips) await expect(page.locator(`[data-case="dips"] [data-dip="${dip.ticker}"] [data-pill]`)).toHaveText([dip.ticker]);
    for (const p of result.positions) {
      const row = page.locator(`[data-row="${p.ticker}"]`);
      await expect(row.locator('[data-pill]')).toHaveText([p.ticker]);
      // the pill is the fund's name in the row: the ticker is not written a second time
      expect(((await row.textContent()) ?? '').split(p.ticker).length - 1).toBe(1);
    }
    await page.locator('[data-open="orders"]').click();
    for (const o of orders) await expect(page.locator(`[data-ticket="${o.ticker}"] .ticket-head [data-pill]`)).toHaveText([o.ticker]);
    // nothing draws a glyph tile or asks for a logo any more
    await expect(page.locator('[data-badge], .badge, [data-glyph], [data-logo], img')).toHaveCount(0);
  });

  test('a pill is the same in the light color scheme and on Today\'s ink card', async ({ page }) => {
    await open(page);
    const read = () => page.locator('[data-case="pills"] .pill-sheet:not(.orders-card) [data-pill]:not([data-hue="plain"])').evaluateAll((all) => all.map((n) => { const s = getComputedStyle(n); return [s.backgroundImage, s.color, s.boxShadow].join(' | '); }));
    const onInk = () => page.locator('[data-case="pills"] [data-on="ink"] [data-pill]').evaluateAll((all) => all.map((n) => { const s = getComputedStyle(n); return [s.backgroundImage, s.color, s.boxShadow].join(' | '); }));
    const dark = await read();
    expect(dark.length).toBe(Object.keys(files.badges.funds).length);
    expect(await onInk()).toEqual(dark);
    await open(page, '&scheme=light');
    expect(await read()).toEqual(dark);
    expect(await onInk()).toEqual(dark);
    // in the light scheme that card is ink
    expect(await page.locator('[data-case="pills"] [data-on="ink"]').evaluate((n) => getComputedStyle(n).backgroundColor)).toBe('rgb(11, 14, 20)');
  });
});
