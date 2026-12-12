// Each component by itself, on a page the test server adds (e2e/pages/components.html), under the app's own
// content security policy and with the demo's made-up funds. What the page should show is worked out here from
// the same engine and the same demo.
import { readFileSync } from 'node:fs';
import { test, expect } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute } from '../app/js/model.js';
import { gauge, valueSeries } from '../app/js/chart.js';
import { usd } from '../app/js/format.js';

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
  test('a dip gauge shows the drop that set the level as a bar, with a cut at each threshold, in the text color', async ({ page }) => {
    await open(page);
    expect(result.dips.length).toBeGreaterThan(0);
    for (const dip of result.dips) {
      const g = gauge(dip), card = page.locator(`[data-dip="${dip.ticker}"]`), bar = card.locator('.gauge');
      await expect(card).toContainText(dip.level_name);
      await expect(card).toContainText(`−${Number(dip.set_drop.toFixed(1))}%`);
      await expect(bar).toHaveAttribute('aria-label', new RegExp(`^Down ${Number(dip.set_drop.toFixed(1))}% over ${g.period}\\. Good from ${g.thresholds[0]}%, very good from ${g.thresholds[1]}%, exceptional from ${g.thresholds[2]}%\\.$`));
      const [fill] = await along(bar, '.gauge-fill', 'right');
      expect(Math.abs(fill - g.fill)).toBeLessThan(0.6);
      const ticks = await along(bar, '.gauge-tick', 'middle');
      expect(ticks).toHaveLength(3);
      ticks.forEach((at, i) => expect(Math.abs(at - g.ticks[i])).toBeLessThan(0.6));
      // never brass, never the color of a loss
      expect(await bar.locator('.gauge-fill').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenColor(page, '--text'));
    }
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
    const first = usd(result.summary[0].total), next = usd(result.summary[0].total + 174.85);
    const hero = page.locator('[data-hero]');
    await expect(hero.locator('[data-fact="hero"]')).toHaveText(first);
    await expect(hero.locator('.roll-digits')).toHaveAttribute('aria-hidden', 'true');
    await expect(hero.locator('.roll-digit')).toHaveCount(first.replace(/\D/g, '').length);
    await expect.poll(() => settled(page)).toBe(first.replace(/\D/g, ''));
    // the cents are set smaller
    const sizes = await hero.evaluate((el) => [parseFloat(getComputedStyle(el).fontSize), parseFloat(getComputedStyle(/** @type {Element} */ (el.querySelector('.roll-digit.roll-cents'))).fontSize)]);
    expect(sizes).toEqual([56, 28]);

    await page.locator('[data-next]').click();
    await expect(hero.locator('[data-fact="hero"]')).toHaveText(next);
    await expect.poll(() => settled(page)).toBe(next.replace(/\D/g, ''));
    // a figure of another length is built again, not squeezed into the old one
    await page.locator('[data-next]').click();
    await expect(hero.locator('[data-fact="hero"]')).toHaveText('$99.50');
    await expect(hero.locator('.roll-digit')).toHaveCount(4);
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
  const ask = (/** @type {Locator} */ el) => el.getByRole('textbox');
  const total = (/** @type {{ orders: number, spend: number, fees: number, left: number }} */ t) => `${t.orders} ${t.orders === 1 ? 'order' : 'orders'}, ${usd(t.spend + t.fees)} with fees. ${usd(t.left)} left over.`;
  /** What the engine sizes with these asks. @param {Record<string, number>} asks */
  const sized = (asks) => compute(files, files.buys, WHEN, asks).result;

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

  test('each order is a ticket with the engine\'s own figures; the ticker, the quantity and the limit copy at a tap', async ({ page }) => {
    expect(orders.length).toBeGreaterThanOrEqual(2);
    await seeOrders(page);
    await expect(page.locator('[data-ticket]')).toHaveCount(orders.length);
    for (const o of orders) {
      const el = ticket(page, o.ticker);
      // the exchange and the currency are the same on every ticket: shown, with no copy mark
      await expect(el.locator('[data-field="exchange"]')).toHaveText('ExchangeLSEETF');
      await expect(el.locator('[data-field="currency"]')).toHaveText('CurrencyUSD');
      await expect(el.locator('[data-field] svg, [data-field] button')).toHaveCount(0);
      await expect(el.locator('.copy')).toHaveCount(3);
      await expect(value(el, 'quantity')).toHaveText(String(o.shares));
      await expect(value(el, 'limit')).toHaveText(o.limit.toFixed(2));
      await expect(el.locator('[data-cost]')).toHaveText(usd(o.cost));
      await expect(ask(el)).toHaveAttribute('inputmode', 'decimal');
      await expect(ask(el)).toHaveAttribute('placeholder', close(o.ticker).toFixed(2));
    }
    await expect(page.locator('[data-fact="orders-total"]')).toHaveText(total(result.order_total[0]));

    const first = orders[0], el = ticket(page, first.ticker);
    for (const field of ['ticker', 'quantity', 'limit']) await el.locator(`[data-copy="${field}"]`).click();
    expect(await page.evaluate(() => /** @type {any} */ (window).copied)).toEqual([first.ticker, String(first.shares), first.limit.toFixed(2)]);
    await expect(page.getByRole('status')).toHaveText(`${first.ticker} limit copied`);
    await expect(el.getByRole('button', { name: `Copy quantity, ${first.shares}` })).toBeVisible();
    // a copy button is large enough for a thumb
    for (const b of await el.locator('.copy').all()) expect((/** @type {{ height: number }} */ (await b.boundingBox())).height).toBeGreaterThanOrEqual(44);
  });

  test('a live ask within 5% of the close sizes the order again by the engine, while the field keeps the focus', async ({ page }) => {
    await seeOrders(page);
    const first = orders[0], el = ticket(page, first.ticker);
    const typed = (close(first.ticker) * 1.03).toFixed(2), want = sized({ [first.ticker]: Number(typed) });
    const order = /** @type {(typeof orders)[number]} */ (want.buy_plan.find((o) => o.ticker === first.ticker));
    await ask(el).click();
    await page.keyboard.type(typed);
    await expect(ask(el)).toBeFocused();
    await expect(ask(el)).toHaveValue(typed);
    await expect(value(el, 'limit')).toHaveText(typed);
    await expect(value(el, 'quantity')).toHaveText(String(order.shares));
    await expect(el.locator('[data-cost]')).toHaveText(usd(order.cost));
    await expect(page.locator('[data-fact="orders-total"]')).toHaveText(total(want.order_total[0]));
    await expect(el.locator('.ticket-check')).toBeHidden();
    // the other tickets are the engine's too
    for (const o of want.buy_plan) await expect(value(ticket(page, o.ticker), 'quantity')).toHaveText(String(o.shares));

    // emptied, the order is the close's again
    await ask(el).fill('');
    await expect(value(el, 'limit')).toHaveText(first.limit.toFixed(2));
    await expect(value(el, 'quantity')).toHaveText(String(first.shares));
  });

  test('an ask more than 5% from the close is not used until it is confirmed, and Clear takes it back', async ({ page }) => {
    await seeOrders(page);
    const first = orders[0], el = ticket(page, first.ticker), last = close(first.ticker);
    const typed = (last * 1.07).toFixed(2), pct = (Math.round((Number(typed) / last - 1) * 10000) / 100).toFixed(1);
    await ask(el).fill(typed);
    await expect(el.locator('[data-ask-check]')).toHaveText(`${typed} is ${pct}% above the last close of ${last.toFixed(2)}. Use it?`);
    // nothing has been sized on it yet
    await expect(value(el, 'limit')).toHaveText(first.limit.toFixed(2));
    await expect(value(el, 'quantity')).toHaveText(String(first.shares));
    await expect(page.locator('[data-fact="orders-total"]')).toHaveText(total(result.order_total[0]));

    await el.getByRole('button', { name: 'Use This Price' }).click();
    const want = sized({ [first.ticker]: Number(typed) }), order = want.buy_plan.find((o) => o.ticker === first.ticker);
    await expect(el.locator('.ticket-check')).toBeHidden();
    await expect(value(el, 'limit')).toHaveText(typed);
    await expect(value(el, 'quantity')).toHaveText(String(order?.shares ?? 0));
    await expect(page.locator('[data-fact="orders-total"]')).toHaveText(total(want.order_total[0]));

    // a far ask below the close asks too, and Clear takes it back
    const low = (last * 0.9).toFixed(2);
    await ask(el).fill(low);
    await expect(el.locator('[data-ask-check]')).toContainText('% below the last close');
    await el.getByRole('button', { name: 'Clear' }).click();
    await expect(ask(el)).toHaveValue('');
    await expect(ask(el)).toBeFocused();
    await expect(el.locator('.ticket-check')).toBeHidden();
    await expect(value(el, 'limit')).toHaveText(first.limit.toFixed(2));
    await expect(value(el, 'quantity')).toHaveText(String(first.shares));
  });

  test('what is not a price is said so and sizes nothing', async ({ page }) => {
    await seeOrders(page);
    const first = orders[0], el = ticket(page, first.ticker);
    await ask(el).fill('12x');
    await expect(el.getByRole('alert')).toHaveText('Type a price, such as 135.40.');
    await expect(ask(el)).toHaveAttribute('aria-invalid', 'true');
    await expect(value(el, 'limit')).toHaveText(first.limit.toFixed(2));
    await ask(el).fill('');
    await expect(el.locator('.ticket-note')).toHaveText('');
    await expect(ask(el)).not.toHaveAttribute('aria-invalid', 'true');
  });

  test('ticking Filled records that order as sized, the rest of the list stays put, and All Filled ticks what is left', async ({ page }) => {
    await seeOrders(page);
    const filled = () => page.evaluate(() => /** @type {any} */ (window).filled);
    const second = orders[1], el = ticket(page, second.ticker);
    await el.getByRole('checkbox', { name: /filled$/ }).check();
    expect(await filled()).toEqual([{ ticker: second.ticker, shares: second.shares, limit: second.limit }]);
    await expect(el).toHaveClass(/is-filled/);
    await expect(ask(el)).toBeDisabled();
    // the list stays put: the other orders keep their shares, and the filled one keeps showing
    for (const o of orders) await expect(value(ticket(page, o.ticker), 'quantity')).toHaveText(String(o.shares));

    await el.getByRole('checkbox', { name: /filled$/ }).uncheck();
    expect(await filled()).toEqual([]);
    await expect(ask(el)).toBeEnabled();

    const all = page.getByRole('button', { name: 'All Filled' });
    await all.click();
    expect((await filled()).map((/** @type {any} */ f) => f.ticker).sort()).toEqual(orders.map((o) => o.ticker).sort());
    for (const o of orders) await expect(ticket(page, o.ticker).getByRole('checkbox')).toBeChecked();
    await expect(all).toBeDisabled();
    // All Filled is the one brass action on the sheet
    expect(await all.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe(await tokenColor(page, '--accent'));
  });
});

test.describe('components in the light color scheme', () => {
  test('the gauge, the bars and the sheet take the light colors', async ({ page }) => {
    await open(page, '&scheme=light');
    const text = await tokenColor(page, '--text');
    expect(text).toBe('rgb(11, 14, 20)');
    expect(await page.locator('.gauge-fill').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(text);
    expect(await page.locator('.bar-fill').first().evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(text);
    await page.locator('[data-open="orders"]').click();
    const sheet = page.getByRole('dialog', { name: 'February orders' });
    expect(await sheet.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(await tokenColor(page, '--surface'));
  });
});

test.describe('fund badges', () => {
  test('each fund shows its glyph in white on its own tile, and a fund with no badge gets a plain tile with its letters', async ({ page }) => {
    await open(page);
    const sheet = page.locator('[data-case="badges"]');
    const funds = /** @type {Record<string, { glyph: string, color: string, text?: string }>} */ (files.badges.funds);
    for (const [ticker, b] of Object.entries(funds)) {
      const el = sheet.locator(`[data-badge="${ticker}"]`);
      await expect(el).toHaveAttribute('data-glyph', b.glyph);
      await expect(el).toHaveAttribute('data-hue', b.color);
      await expect(el).toHaveAttribute('aria-hidden', 'true');
      const drawn = await el.evaluate((node) => { const s = getComputedStyle(node); return { tile: s.backgroundImage, glyph: s.color, width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height }; });
      expect(drawn.tile).toMatch(/^linear-gradient\(/);
      expect(drawn.glyph).toBe('rgb(255, 255, 255)');
      expect([drawn.width, drawn.height]).toEqual([52, 52]);
      if (b.glyph === 'text') await expect(el.locator('text')).toHaveText(/** @type {string} */ (b.text));
      else expect(await el.locator('svg > *').count()).toBeGreaterThan(0);
    }
    // no two demo funds share a tile
    const tiles = await sheet.locator('[data-badge]').evaluateAll((all) => all.map((n) => getComputedStyle(n).backgroundImage));
    expect(new Set(tiles).size).toBe(tiles.length);

    const plain = sheet.locator('[data-badge="NEWF"]');
    await expect(plain).toHaveAttribute('data-hue', 'plain');
    await expect(plain.locator('text')).toHaveText('NE');
    expect(await plain.evaluate((n) => getComputedStyle(n).backgroundImage)).toMatch(/^linear-gradient\(/);
  });

  test('badges sit beside the fund wherever it is named: dip cards, target rows and order tickets', async ({ page }) => {
    await open(page);
    for (const dip of result.dips) await expect(page.locator(`[data-dip="${dip.ticker}"] [data-badge="${dip.ticker}"]`)).toBeVisible();
    for (const p of result.positions) await expect(page.locator(`[data-row="${p.ticker}"] [data-badge="${p.ticker}"]`)).toBeVisible();
    await page.locator('[data-open="orders"]').click();
    for (const o of orders) {
      const el = page.locator(`[data-ticket="${o.ticker}"] [data-badge="${o.ticker}"]`);
      await expect(el).toBeVisible();
      expect((/** @type {{ width: number }} */ (await el.boundingBox())).width).toBe(36);
    }
  });

  test('a tile keeps its color in the light color scheme', async ({ page }) => {
    await open(page);
    const dark = await page.locator('[data-case="badges"] [data-badge]').evaluateAll((all) => all.map((n) => getComputedStyle(n).backgroundImage));
    await open(page, '&scheme=light');
    const light = await page.locator('[data-case="badges"] [data-badge]').evaluateAll((all) => all.map((n) => getComputedStyle(n).backgroundImage));
    expect(light).toEqual(dark);
  });
});

test.describe('official logos', () => {
  const KEY = 'pk_' + 'componentpage01';
  /**
   * Stands in for the logo service: a picture for issuer A, "no logo" for issuer B, a dead connection for C.
   * @param {import('@playwright/test').BrowserContext} context
   */
  async function standIn(context) {
    const asked = /** @type {Array<{ url: string, headers: Record<string, string> }>} */ ([]);
    const picture = readFileSync(new URL('../app/icons/favicon-32.png', import.meta.url));
    await context.route('https://img.logo.dev/**', async (route) => {
      const req = route.request();
      asked.push({ url: req.url(), headers: await req.allHeaders() });
      if (req.url().includes('/issuer-a.example?')) await route.fulfill({ status: 200, contentType: 'image/png', body: picture, headers: { 'access-control-allow-origin': '*' } });
      else if (req.url().includes('/issuer-b.example?')) await route.fulfill({ status: 404, body: '', headers: { 'access-control-allow-origin': '*' } });
      else await route.abort('internetdisconnected');
    });
    return asked;
  }
  const mark = (/** @type {Page} */ page, /** @type {string} */ t) => page.locator(`[data-case="badges"] [data-badge="${t}"]`);

  test('a logo is asked for by the issuer\'s domain alone, with no referrer and no cookie, and covers the badge once it arrives', async ({ page, context, seen }) => {
    seen.expected.push('img.logo.dev');
    const asked = await standIn(context);
    await context.addCookies([{ name: 'left-behind', value: '1', domain: 'img.logo.dev', path: '/', secure: true, sameSite: 'None' }]);
    await open(page, '&logos=on');

    await expect(mark(page, 'DEMA')).toHaveAttribute('data-logo', 'shown');
    const logo = mark(page, 'DEMA').locator('img');
    await expect(logo).toBeVisible();
    await expect(logo).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect(logo).toHaveAttribute('crossorigin', 'anonymous');
    await expect(logo).toHaveAttribute('alt', '');
    expect(await logo.evaluate((img) => /** @type {HTMLImageElement} */ (img).naturalWidth)).toBe(32);
    // it sits on a white tile, over the badge, which is still there under it
    expect(await logo.evaluate((img) => getComputedStyle(img).backgroundColor)).toBe('rgb(255, 255, 255)');
    await expect(mark(page, 'DEMA').locator('svg')).toHaveCount(1);

    // no logo for issuer B, no answer from issuer C: the badge stays, and no broken picture is left
    await expect(mark(page, 'DEMB')).toHaveAttribute('data-logo', 'none');
    await expect(mark(page, 'DEMC')).toHaveAttribute('data-logo', 'none');
    await expect(mark(page, 'DEMB').locator('img')).toHaveCount(0);
    await expect(mark(page, 'DEMC').locator('img')).toHaveCount(0);
    // a fund with no domain asks nothing
    await expect(mark(page, 'DEMD')).not.toHaveAttribute('data-logo');

    const urls = [...new Set(asked.map((a) => a.url))].sort();
    expect(urls).toEqual(['a', 'b', 'c'].map((x) => `https://img.logo.dev/issuer-${x}.example?token=${KEY}&size=96&format=webp&fallback=404`));
    for (const a of asked) {
      expect(a.headers.referer, 'a referrer was sent').toBeUndefined();
      expect(a.headers.cookie, 'a cookie was sent').toBeUndefined();
      expect(a.url).not.toContain('localhost');
      for (const t of ['DEMA', 'DEMB', 'DEMC']) expect(a.url, 'a fund was named to the service').not.toContain(t);
    }
  });

  test('with logos off in Settings, or with the phone offline, the logo service is asked nothing', async ({ page, context, seen }) => {
    void seen;   // img.logo.dev is not named as expected here: one request to it fails this test
    const asked = await standIn(context);
    await open(page, '&logos=off');
    await expect(mark(page, 'DEMA')).toBeVisible();
    await expect(page.locator('.badge img')).toHaveCount(0);

    await open(page);   // the demo's own file: no key, no domain
    await expect(page.locator('.badge img')).toHaveCount(0);

    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    // the page is already loaded; the badges are drawn again as the app would draw them offline
    const offline = await page.evaluate(async () => {
      const { badge } = await import('/portfolio-app/app/js/views/badge.js');
      const file = { logos: { key: 'pk_' + 'componentpage01' }, funds: { DEMA: { glyph: 'globe', color: 'blue', domain: 'issuer-a.example' } } };
      return badge('DEMA', file, { logos: { on: true, online: navigator.onLine } }).querySelectorAll('img').length;
    });
    expect(offline).toBe(0);
    await context.setOffline(false);
    expect(asked).toEqual([]);
  });
});
