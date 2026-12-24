// The premium pass of 18 Dec 2026 (draft H): the top bar's floating glass, Today's line read by touch, a fund's own
// page in each of its states, and the fund's details. What each screen should show is worked out here from the same
// engine, the same stored closes and the same demo: made-up funds throughout.
import { test, expect, setUp, demo, NOW } from './helpers.js';
import { demoFiles } from '../app/js/demo.js';
import { compute, liveFigures, HOLIDAYS } from '../app/js/model.js';
import { usd, shares, percent, weight, day as dayWords, dayShort } from '../app/js/format.js';
import { dayReading, fundRanges, yearRange, sessionWords } from '../app/js/figures.js';
import { gainLine, pointAt } from '../app/js/chart.js';
import { rangeRows } from '../app/js/prices.js';
import { gapText } from '../app/js/views/bars.js';
import { GROUP_MARK } from '../app/js/marks.js';

/** @typedef {import('@playwright/test').Page} Page */
/** @typedef {import('@playwright/test').Locator} Locator */

const BUY_DAY = '2027-02-02T09:00:00Z';   // a Tuesday inside the buying window, before the buying session
const MINUS = '−';
const files = demoFiles(BUY_DAY), result = compute(files, files.buys, BUY_DAY).result, v = liveFigures(files, files.buys, {});
/** @param {number} n */
const signed = (n) => `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`;
/** @param {number} n */
const pct = (n) => (Math.abs(n) < 0.05 ? '0.0%' : percent(n));
const tab = (/** @type {Page} */ page, /** @type {string} */ name) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
const rowsOf = (/** @type {string} */ t) => /** @type {Array<[string, number, number, string]>} */ (files.prices.funds[t]);

/**
 * Opens the demo on the buying day. `short` gives a screen 600 points tall, so that Today, which is a short page with
 * six funds, has room to scroll.
 * @param {Page} page @param {'dark' | 'light'} [scheme] @param {string} [hash] @param {boolean} [short]
 */
async function open(page, scheme = 'dark', hash = '', short = false) {
  if (short) await page.setViewportSize({ width: 393, height: 600 });
  await page.clock.setSystemTime(new Date(BUY_DAY));
  if (scheme === 'light') await page.addInitScript(() => localStorage.setItem('capitalos-appearance', 'light'));
  await page.goto(`./?demo=1${hash}`);
  await expect(page.locator('[data-view]').first()).toBeVisible();
}

/** A fund's own page in the demo. @param {Page} page @param {string} ticker @param {'dark' | 'light'} [scheme] */
async function openFund(page, ticker, scheme = 'dark') {
  await open(page, scheme, `#fund/${ticker}`);
  const view = page.locator(`[data-view="fund"][data-fund="${ticker}"]`);
  await expect(view).toBeVisible();
  return view;
}

/** @param {Page} page @param {number} y */
const scrollTo = async (page, y) => { await page.evaluate((to) => window.scrollTo(0, to), y); await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(y); };

/**
 * A finger on a plot: down at a share of its width, moved, and lifted.
 * @param {Locator} plot
 */
const finger = (plot) => {
  /** @param {string} type @param {number} share @param {number} [buttons] */
  const send = (type, share, buttons = 1) => plot.evaluate((el, [name, at, held]) => {
    const box = el.getBoundingClientRect();
    el.dispatchEvent(new PointerEvent(/** @type {string} */ (name), { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: /** @type {number} */ (held), clientX: box.left + box.width * /** @type {number} */ (at), clientY: box.top + box.height / 2 }));
  }, [type, share, buttons]);
  return { down: (/** @type {number} */ share) => send('pointerdown', share), move: (/** @type {number} */ share) => send('pointermove', share), up: () => send('pointerup', 0, 0) };
};

/** A computed style's parts. @param {Locator} el */
const style = (el) => el.evaluate((node) => { const s = getComputedStyle(node); return { color: s.color, background: s.backgroundColor, blur: s.backdropFilter || /** @type {any} */ (s).webkitBackdropFilter, shadow: s.boxShadow, position: s.position, opacity: s.opacity }; });

test.describe('the top bar', () => {
  test('on Today the buying notice floats over the page as a pane of glass, and the name leaves with the page', async ({ page }) => {
    await open(page, 'dark', '', true);
    const bar = page.locator('.topbar'), notice = bar.locator('[data-open-orders]'), name = page.locator('.shell > header .wordmark');
    await expect(notice).toHaveText('Buying window open');
    const drawn = await style(notice);
    expect(drawn).toMatchObject({ background: 'rgba(14, 18, 26, 0.7)', blur: 'blur(12px) saturate(1.8)' });
    expect(drawn.shadow).toContain('inset');   // a lit rim
    expect((await style(bar)).position).toBe('fixed');
    // at the top of the page the name and the notice share one row
    const [n0, p0] = [/** @type {{ x: number, y: number, height: number }} */ (await name.boundingBox()), /** @type {{ x: number, y: number, width: number, height: number }} */ (await notice.boundingBox())];
    expect(Math.abs((n0.y + n0.height / 2) - (p0.y + p0.height / 2))).toBeLessThanOrEqual(8);
    expect([p0.height, Math.round(p0.x + p0.width)]).toEqual([44, 393 - 14]);
    // scrolled, the notice stays where it was and the name has gone up with the page
    await scrollTo(page, 300);
    const [n1, p1] = [/** @type {{ y: number }} */ (await name.boundingBox()), /** @type {{ y: number }} */ (await notice.boundingBox())];
    expect(p1.y).toBe(p0.y);
    expect(n1.y).toBe(n0.y - 300);
    // it still opens the orders
    await notice.click();
    await expect(page.locator('[data-sheet="orders"]').getByRole('dialog')).toBeVisible();
  });

  test('once the headline has passed out of sight the overall gain is pinned in the bar, signed and colored, over "Overall"; it comes back off when the headline does, and it opens what the headline opens', async ({ page }) => {
    await open(page, 'dark', '', true);
    const bar = page.locator('.topbar'), pin = bar.locator('[data-pin="gain"]');
    const gain = /** @type {number} */ (v.gain);
    await expect(bar).not.toHaveAttribute('data-pinned');
    expect((await style(pin)).opacity).toBe('0');
    await expect(pin).toHaveAttribute('tabindex', '-1');   // not reachable while it does not show
    // the headline is still on screen: nothing is pinned yet
    await scrollTo(page, 40);
    await expect(bar).not.toHaveAttribute('data-pinned');
    // the headline has passed under the bar
    await scrollTo(page, 260);
    await expect(bar).toHaveAttribute('data-pinned', '');
    await expect.poll(async () => (await style(pin)).opacity).toBe('1');
    await expect(pin.locator('[data-pin-figure]')).toHaveText(signed(gain));
    await expect(pin.locator('[data-pin-figure]')).toHaveText(await page.locator('[data-fact="gain"]').innerText());
    await expect(pin.locator('small')).toHaveText('Overall');
    await expect(pin.locator('[data-pin-figure]')).toHaveClass(gain < 0 ? /loss/ : /gain/);
    expect((await style(pin.locator('[data-pin-figure]'))).color).toBe(gain < 0 ? 'rgb(255, 92, 98)' : 'rgb(31, 219, 139)');
    expect(await style(pin)).toMatchObject({ background: 'rgba(14, 18, 26, 0.7)', blur: 'blur(12px) saturate(1.8)' });
    await expect(pin).toHaveAttribute('tabindex', '0');
    // the bar's two sides never meet
    const [left, right] = [/** @type {{ x: number, width: number }} */ (await pin.boundingBox()), /** @type {{ x: number }} */ (await bar.locator('[data-open-orders]').boundingBox())];
    expect(left.x + left.width).toBeLessThan(right.x - 8);
    // it opens what the headline opens
    await pin.click();
    const sheet = page.getByRole('dialog', { name: 'Gain overall' });
    await expect(sheet.locator('.fact dd').last()).toContainText(signed(gain));
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => Math.round(scrollY))).toBe(260);   // closing it moves nothing
    // back up: the headline is there again, and the bar lets go
    await scrollTo(page, 0);
    await expect(bar).not.toHaveAttribute('data-pinned');
    await expect.poll(async () => (await style(pin)).opacity).toBe('0');
  });

  test('glass is on the controls that float and nowhere else: the bar\'s parts and the tab bar, on every screen', async ({ page }) => {
    await open(page);
    /** Every element on the page that is drawn and blurs what is behind it. */
    const glassy = () => page.evaluate(() => [...document.querySelectorAll('*')].filter((n) => { const s = getComputedStyle(n), b = s.backdropFilter || /** @type {any} */ (s).webkitBackdropFilter; return b && b !== 'none' && n.getClientRects().length > 0; }).map((n) => String(n.className)).sort());
    expect(await glassy()).toEqual(['glass bar-pill', 'glass bar-pin', 'tab-pill glass']);
    // Portfolio: the value, pinned once it has gone (12c), and the way to the planner (24 Dec 2026); the other three
    // screens: the name only, with nothing floating over the page but the tab bar
    await tab(page, 'Portfolio').click();
    await expect(page.locator('[data-view="portfolio"]')).toBeVisible();
    await expect(page.locator('.topbar button')).toHaveCount(2);
    await expect(page.locator('.topbar [data-pin="value"]')).toHaveCount(1);
    await expect(page.locator('.topbar [data-open-planner]')).toHaveCount(1);
    expect(await glassy()).toEqual(['glass bar-pill bar-add', 'glass bar-pin', 'tab-pill glass']);
    for (const name of ['Dips', 'Activity', 'Info']) {
      await tab(page, name).click();
      await expect(page.locator(`[data-view="${name.toLowerCase()}"]`)).toBeVisible();
      await expect(page.locator('.topbar button, .topbar [data-pin]')).toHaveCount(0);
      await expect(page.locator('.shell > header .wordmark')).toBeVisible();
      expect(await glassy()).toEqual(['tab-pill glass']);
    }
    // a fund's own page: Back, the pinned fund and Add Purchase; no tab bar
    await page.evaluate(() => { location.hash = '#fund/DEMA'; });
    await expect(page.locator('[data-view="fund"]')).toBeVisible();
    expect(await glassy()).toEqual(['glass bar-pill bar-add', 'glass bar-pin', 'glass bar-round']);
    // a sheet is not glass
    await page.locator('[data-row="details"]').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect((await glassy()).filter((c) => /sheet/.test(c))).toEqual([]);
  });

  test('on every screen the page is covered behind the status bar, softening toward it', async ({ page }) => {
    await open(page);
    for (const name of ['Today', 'Portfolio', 'Dips', 'Activity', 'Info']) {
      await tab(page, name).click();
      const cover = await page.locator('.over-top').evaluate((el) => { const s = getComputedStyle(el), b = el.getBoundingClientRect(); return { position: s.position, top: b.top, width: b.width, height: b.height, picture: s.backgroundImage, events: s.pointerEvents }; });
      expect(cover).toMatchObject({ position: 'fixed', top: 0, width: 393, height: 30, events: 'none' });   // 12 points where there is no status bar, and 18 more
      expect(cover.picture).toContain('rgb(5, 7, 11)');
    }
  });

  test('in the light scheme the bar is white glass over the page and takes the ink card\'s colors while that card is behind it', async ({ page }) => {
    await open(page, 'light', '', true);
    const bar = page.locator('.topbar'), notice = bar.locator('[data-open-orders]'), figure = bar.locator('[data-pin-figure]');
    await expect(bar).not.toHaveClass(/over-ink/);
    expect(await style(notice)).toMatchObject({ background: 'rgba(255, 255, 255, 0.8)', color: 'rgb(11, 14, 20)' });
    // the ink card passes behind the bar: dark glass, lettered as the ink card is, the pinned loss in the dark scheme's red
    await scrollTo(page, 260);
    await expect(bar).toHaveClass(/over-ink/);
    await expect(bar).toHaveAttribute('data-pinned', '');
    await expect.poll(async () => (await style(notice)).background).toBe('rgba(14, 18, 26, 0.7)');
    expect((await style(notice)).color).toBe('rgb(245, 247, 250)');
    expect((await style(figure)).color).toBe(Number(v.gain) < 0 ? 'rgb(255, 92, 98)' : 'rgb(31, 219, 139)');
    expect((await style(bar.locator('[data-pin="gain"] small'))).color).toBe('rgb(142, 152, 169)');
    // the card has passed: white glass again, and the light scheme's own red
    await scrollTo(page, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight));   // the foot of the page
    expect((/** @type {{ y: number, height: number }} */ (await page.locator('[data-hero]').boundingBox())).y + (/** @type {{ y: number, height: number }} */ (await page.locator('[data-hero]').boundingBox())).height).toBeLessThan(38);
    await expect(bar).not.toHaveClass(/over-ink/);
    await expect.poll(async () => (await style(notice)).background).toBe('rgba(255, 255, 255, 0.8)');
    expect((await style(figure)).color).toBe(Number(v.gain) < 0 ? 'rgb(185, 28, 28)' : 'rgb(4, 120, 87)');
    // the dark scheme never changes: it has no ink card
    await page.evaluate(() => { document.documentElement.removeAttribute('data-scheme'); window.scrollTo(0, 260); });
    await expect.poll(async () => (await style(notice)).background).toBe('rgba(14, 18, 26, 0.7)');
  });
});

test.describe('Today\'s line, read by touch', () => {
  const points = v.series.points;

  test('a finger on the line moves a hairline to a day, and the label, the headline, its percent, the value and the second figure become that day\'s; lifting it gives the last close back', async ({ page }) => {
    await open(page);
    const view = page.locator('[data-view="today"]'), plot = page.locator('[data-plot="gain"]'), touch = finger(plot);
    const now = { label: await page.locator('[data-stamp]').innerText(), gain: await page.locator('[data-fact="gain"]').innerText(), line: await page.locator('[data-lead-line]').innerText(), value: await page.locator('[data-fact="value"]').innerText(), title: await page.locator('[data-day-title]').innerText(), move: await page.locator('[data-fact="day-move"]').innerText(), pct: await page.locator('[data-day-pct]').innerText() };
    expect(now.label).toBe('Overall, at the 01 Feb close');
    expect(await plot.evaluate((el) => getComputedStyle(el).touchAction)).toBe('pan-y');   // the page still scrolls up and down from the line
    const box = /** @type {{ width: number, height: number }} */ (await plot.boundingBox());
    // the whole record: its first point is no day, so the line's points are one more than the days
    const g = /** @type {NonNullable<ReturnType<typeof gainLine>>} */ (gainLine(points, Infinity, { width: box.width, height: box.height }));
    for (const share of [0.5, 0.2, 0]) {
      if (share === 0.5) await touch.down(share); else await touch.move(share);
      const at = pointAt(box.width * share, g.points.length, { width: box.width, first: 1 }), d = /** @type {NonNullable<ReturnType<typeof dayReading>>} */ (dayReading(points, at - 1));
      await expect(page.locator('[data-stamp]')).toHaveText(`Overall, at the ${dayShort(d.date)} close`);
      await expect(page.locator('[data-fact="gain"]')).toHaveText(Math.abs(d.gain) < 0.005 ? '$0.00' : signed(d.gain));
      await expect(page.locator('[data-lead-line]')).toHaveText(`${pct(Number(d.gainPct))} on ${usd(d.putIn, 0)} put in since ${dayWords(points[0].date)}`);
      await expect(page.locator('[data-fact="value"]')).toHaveText(usd(d.value, 0));
      await expect(page.locator('[data-day-title]')).toHaveText(`On ${dayShort(d.date)}`);
      await expect(page.locator('[data-fact="day-move"]')).toHaveText(Math.abs(d.move) < 0.005 ? '$0.00' : signed(d.move));
      if (d.movePct != null) await expect(page.locator('[data-day-pct]')).toHaveText(pct(d.movePct));
      // the headline takes that day's color, and the hairline stands on that day
      if (Math.abs(d.gain) >= 0.005) await expect(page.locator('[data-hero] .lead-figure')).toHaveClass(d.gain < 0 ? /loss/ : /gain/);
      await expect(plot.locator('[data-read-hair]')).toHaveAttribute('d', `M${g.points[at].x} 0V${box.height}`);
      await expect(plot.locator('.gain-end')).toHaveCount(0);
    }
    // the far left is the first real day, never the point before it
    await expect(page.locator('[data-stamp]')).toHaveText(`Overall, at the ${dayShort(points[0].date)} close`);
    // while a day is held, the columns and the rows step back
    await expect(view).toHaveAttribute('data-touch', '');
    await expect.poll(() => page.locator('[data-by-fund]').evaluate((el) => getComputedStyle(el).opacity)).toBe('0.28');
    await expect.poll(() => page.locator('.go-rows').evaluate((el) => getComputedStyle(el).opacity)).toBe('0.28');
    expect(await page.locator('[data-hero]').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    // lifted: everything is as it was
    await touch.up();
    await expect(view).not.toHaveAttribute('data-touch');
    await expect(page.locator('[data-stamp]')).toHaveText(now.label);
    await expect(page.locator('[data-fact="gain"]')).toHaveText(now.gain);
    await expect(page.locator('[data-lead-line]')).toHaveText(now.line);
    await expect(page.locator('[data-fact="value"]')).toHaveText(now.value);
    await expect(page.locator('[data-day-title]')).toHaveText(now.title);
    await expect(page.locator('[data-fact="day-move"]')).toHaveText(now.move);
    await expect(page.locator('[data-day-pct]')).toHaveText(now.pct);
    await expect(plot.locator('[data-read-hair]')).toHaveCount(0);
    await expect(plot.locator('.gain-end')).toHaveCount(2);
    await expect.poll(() => page.locator('[data-by-fund]').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  });

  test('a mouse press reads the line the same way, and over a shorter range the day is that range\'s own', async ({ page }) => {
    await open(page);
    await page.locator('[data-range="1M"]').click();
    await expect(page.locator('svg.gain-line')).toHaveAttribute('data-drawn', '1M');
    const plot = page.locator('[data-plot="gain"]'), box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await plot.boundingBox());
    const g = /** @type {NonNullable<ReturnType<typeof gainLine>>} */ (gainLine(points, 22, { width: box.width, height: box.height }));
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2);
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, at the 01 Feb close');   // a mouse passing over reads nothing
    await page.mouse.down();
    const at = pointAt(box.width * 0.4, g.points.length, { width: box.width });
    const d = /** @type {NonNullable<ReturnType<typeof dayReading>>} */ (dayReading(points, g.first + at));
    await expect(page.locator('[data-stamp]')).toHaveText(`Overall, at the ${dayShort(d.date)} close`);
    await expect(page.locator('[data-fact="gain"]')).toHaveText(signed(d.gain));
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2);
    const later = /** @type {NonNullable<ReturnType<typeof dayReading>>} */ (dayReading(points, g.first + pointAt(box.width * 0.9, g.points.length, { width: box.width })));
    await expect(page.locator('[data-stamp]')).toHaveText(`Overall, at the ${dayShort(later.date)} close`);
    await page.mouse.up();
    await expect(page.locator('[data-stamp]')).toHaveText('Overall, at the 01 Feb close');
    // the range chosen is still the one shown
    await expect(page.locator('[data-range="1M"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('the line under "Gain by fund" says what the columns measure', async ({ page }) => {
    await open(page);
    await expect(page.locator('[data-cols-line]')).toHaveText('Since first bought');
    await page.locator('[data-show="day"]').click();
    await expect(page.locator('[data-cols-line]')).toHaveText('Price move on 01 Feb');
    await page.locator('[data-show="overall"]').click();
    await expect(page.locator('[data-cols-line]')).toHaveText('Since first bought');
  });

  // B, 18 Dec 2026: the soft light under each column smudged under the line they stand on. It is gone in both schemes.
  test('no column throws a light under it, in either scheme', async ({ page }) => {
    await open(page);
    const glow = () => page.locator('.col-bar').evaluateAll((all) => all.map((el) => getComputedStyle(el, '::after').content));
    for (const content of await glow()) expect(content).toBe('none');
    await page.evaluate(() => document.documentElement.setAttribute('data-scheme', 'light'));
    for (const content of await glow()) expect(content).toBe('none');
  });

  for (const scheme of /** @type {const} */ (['dark', 'light'])) {
    test(`the first screen of a 393 x 852 phone holds the tickers under the columns, clear of the tab bar (${scheme})`, async ({ page }) => {
      await page.setViewportSize({ width: 393, height: 852 - 59 });   // the installed app's top inset is 59 points
      await open(page, scheme);
      const bar = /** @type {{ y: number }} */ (await page.locator('.tab-pill').boundingBox());
      const tickers = await page.locator('[data-col] [data-ticker]').evaluateAll((all) => Math.max(...all.map((el) => el.getBoundingClientRect().bottom)));
      expect(tickers).toBeLessThan(bar.y - 8);   // the bar sits 8 points higher on the phone, clear of its home bar
    });
  }
});

test.describe('a fund\'s own page', () => {
  const position = (/** @type {string} */ t) => /** @type {NonNullable<typeof result.positions[number]>} */ (result.positions.find((p) => p.ticker === t));
  const held = 'DEMA';

  test('top to bottom: who the fund is, its price and last move, the buying session, the price line, the position, key figures, performance, the details and the purchases', async ({ page }) => {
    const view = await openFund(page, held);
    const p = position(held), f = /** @type {NonNullable<typeof v.funds[number]>} */ (v.funds.find((x) => x.ticker === held)), rows = rowsOf(held);
    const last = /** @type {[string, number, number, string]} */ (rows.at(-1)), prev = /** @type {[string, number, number, string]} */ (rows.at(-2));
    expect(await view.locator(':scope > *').evaluateAll((els) => els.map((el) => el.classList[0]))).toEqual(['hero', 'position', 'key-figures', 'performance', 'go-rows', 'fund-purchases']);
    // who it is: the tile, the ticker, and its name with its currency and exchange
    await expect(view.locator('.ident [data-tile]')).toHaveAttribute('data-tile', held);
    expect((/** @type {{ width: number }} */ (await view.locator('.ident [data-tile]').boundingBox())).width).toBe(48);
    await expect(view.locator('.ident').getByRole('heading')).toHaveText(held);
    await expect(view.locator('[data-ident]')).toHaveText(`${p.label} · USD · London`);
    // its price: the last close, with its move from the close before, and the day it is from
    await expect(view.locator('[data-fund-price]')).toHaveText(usd(last[2]));
    const moved = last[2] - prev[2], change = (last[2] / prev[2] - 1) * 100;
    await expect(view.locator('[data-fund-change]')).toHaveText(`${signed(moved)} (${pct(change)}) on ${dayShort(last[0])}`);
    await expect(view.locator('[data-fund-change] svg.arrow')).toHaveCount(1);   // the direction is not color alone
    await expect(view.locator('[data-fund-change]')).toHaveClass(change < 0 ? /loss/ : /gain/);
    // the buying session, on Muscat's clock, as the orders sheet says it
    await expect(view.locator('[data-session]')).toHaveText(sessionWords(BUY_DAY, HOLIDAYS).text);
    await expect(view.locator('[data-session]')).toHaveText('Buying session opens at 18:30');
    await expect(view.locator('[data-live-at]')).toHaveCount(0);
    // the position: every figure the engine's own, the value and the gain at the price now
    const pos = view.locator('[data-position]');
    await expect(pos.getByRole('heading')).toHaveText('Your position');
    await expect(pos.locator('[data-fact="fund-value"]')).toHaveText(usd(f.value));
    await expect(pos.locator('[data-fact="fund-gain"]')).toHaveText(`${signed(Number(f.gain))} (${pct(Number(f.gainPct))}) overall`);
    await expect(pos.locator('[data-share]')).toHaveText(weight(p.weight));
    await expect(pos.locator('[data-fact="fund-share"] small')).toHaveText(`Target ${weight(p.target)}`);
    await expect(pos.locator('[data-gap]')).toHaveText(gapText(p.gap_usd));
    await expect(pos.locator('[data-fact="fund-shares"]')).toHaveText(shares(p.shares));
    await expect(pos.locator('[data-fact="fund-average"]')).toHaveText(usd(p.avg_price));
    await expect(pos.locator('[data-fact="fund-paid"]')).toHaveText(usd(p.invested));
    await expect(pos.locator('.kv dt')).toHaveText(['Shares', 'Average cost, with fees', 'Paid in, with fees']);
    // the share's bar: the fund's own family color, with its target as a mark across it
    const meter = await pos.locator('.meter').evaluate((el) => { const b = el.getBoundingClientRect(), fill = /** @type {Element} */ (el.querySelector('.meter-fill')).getBoundingClientRect(), mark = /** @type {Element} */ (el.querySelector('.meter-mark')).getBoundingClientRect(); return { fill: fill.width / b.width, mark: (mark.left + mark.width / 2 - b.left) / b.width, color: getComputedStyle(/** @type {Element} */ (el.querySelector('.meter-fill'))).backgroundColor }; });
    expect(meter.fill / meter.mark).toBeCloseTo(p.weight / p.target, 1);
    expect(meter.color).toBe('rgb(28, 117, 214)');   // the Core family's blue
    // key figures: the close before, the year's range with the last close marked on it, the fall from its high, the yearly cost
    const year = /** @type {NonNullable<ReturnType<typeof yearRange>>} */ (yearRange(rows));
    expect(year.whole).toBe(true);
    await expect(view.locator('[data-key-figures]').getByRole('heading')).toHaveText('Key figures');
    await expect(view.locator('[data-key-figures] dt')).toHaveText(['Previous close', '52-week range', 'From the 52-week high', 'Yearly cost of the fund']);
    await expect(view.locator('[data-fact="fund-previous"]')).toHaveText(usd(prev[2]));
    await expect(view.locator('[data-fact="fund-year"] [data-low]')).toHaveText(usd(year.low));
    await expect(view.locator('[data-fact="fund-year"] [data-high]')).toHaveText(usd(year.high));
    const at = await view.locator('[data-fact="fund-year"] .span-track').evaluate((el) => { const b = el.getBoundingClientRect(), m = /** @type {Element} */ (el.querySelector('.span-at')).getBoundingClientRect(); return (m.left + m.width / 2 - b.left) / b.width; });
    expect(at).toBeCloseTo(year.at, 1);
    await expect(view.locator('[data-fact="fund-fall"]')).toHaveText(Math.abs(year.fall) < 0.05 ? 'At the high' : percent(year.fall));
    await expect(view.locator('[data-fact="fund-cost"]')).toHaveText('0.12%');   // the demo's made-up cost
    // performance: a cell for each period the record is long enough for, each rule 9's own change
    const periods = fundRanges(rows, HOLIDAYS);
    expect(periods.map((r) => r.name)).toEqual(['1W', '1M', '3M', '6M', 'YTD', '1Y']);
    await expect(view.locator('[data-performance]').getByRole('heading')).toHaveText('Performance');
    await expect(view.locator('[data-performance] .perf-cell small')).toHaveText(periods.map((r) => r.name));
    await expect(view.locator('[data-performance] .perf-cell b')).toHaveText(periods.map((r) => pct(r.change)));
    expect(pct(Number(p.month))).toBe(pct(periods[1].change));     // the engine's own one-month change
    expect(pct(Number(p.quarter))).toBe(pct(periods[2].change));   // and its three-month change
    // the purchases, the latest first, each opening its record
    const mine = files.buys.filter((/** @type {any} */ b) => b.ticker === held).sort((/** @type {any} */ a, /** @type {any} */ b) => b.date.localeCompare(a.date));
    const list = view.locator('[data-fund-purchases] [data-purchase]');
    await expect(list).toHaveCount(mine.length);
    for (const [i, b] of mine.entries()) {
      await expect(list.nth(i).locator('.buy-main b')).toHaveText(dayWords(b.date));
      await expect(list.nth(i).locator('.buy-main small')).toHaveText(`${b.shares} shares at ${usd(b.price)} · fee ${usd(b.fee)}`);
      await expect(list.nth(i).locator('.buy-side b')).toHaveText(usd(b.shares * b.price + b.fee));
      await expect(list.nth(i).getByRole('link')).toHaveAttribute('href', `#purchase/${b.id}`);
    }
    await expect(view.locator('[data-fund-purchases] [data-ticker]')).toHaveCount(0);   // the fund's own purchases do not repeat its ticker
    // not built: the day's range and the fund's composition
    await expect(view).not.toContainText(/Range on |composition|Sectors|Countries/i);
    // nothing runs off the side
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });

  test('a full page: no tab bar; Back, the fund once its headline has gone, and Add Purchase, which folds to its plus and opens the purchase form with this fund chosen', async ({ page }) => {
    const view = await openFund(page, held);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
    await expect(page.locator('.under-bar')).toBeHidden();
    await expect(page.locator('.shell > header .wordmark')).toHaveCount(0);   // no name over it
    await expect(page.locator('[data-demo]')).toBeVisible();                  // the demo still says what it is
    const bar = page.locator('.topbar'), back = bar.getByRole('button', { name: 'Back' }), add = bar.getByRole('button', { name: 'Add Purchase' }), pin = bar.locator('[data-pin="fund"]');
    for (const control of [back, add]) expect(await style(control)).toMatchObject({ background: 'rgba(14, 18, 26, 0.7)', blur: 'blur(12px) saturate(1.8)' });
    expect((/** @type {{ width: number, height: number }} */ (await back.boundingBox()))).toMatchObject({ width: 44, height: 44 });
    await expect(add).toHaveText('Add Purchase');
    expect((await style(pin)).opacity).toBe('0');
    // scrolled past the fund's tile and ticker: they sit in the bar beside Back, with its price, and Add Purchase is its plus
    await scrollTo(page, 420);
    await expect(bar).toHaveAttribute('data-pinned', '');
    await expect.poll(async () => (await style(pin)).opacity).toBe('1');
    await expect(pin.locator('[data-tile]')).toHaveAttribute('data-tile', held);
    expect((/** @type {{ width: number }} */ (await pin.locator('[data-tile]').boundingBox())).width).toBe(28);
    await expect(pin.locator('b')).toHaveText(held);
    await expect(pin.locator('[data-pin-price]')).toHaveText(await view.locator('[data-fund-price]').innerText());
    expect((/** @type {{ width: number }} */ (await add.boundingBox())).width).toBe(44);
    await expect(add.locator('span')).toBeHidden();
    await expect(add).toHaveAccessibleName('Add Purchase');   // still named, with its words folded away
    const [a, b, c] = [/** @type {{ x: number, width: number }} */ (await back.boundingBox()), /** @type {{ x: number, width: number }} */ (await pin.boundingBox()), /** @type {{ x: number }} */ (await add.boundingBox())];
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width + 6);
    expect(b.x + b.width).toBeLessThan(c.x - 8);
    await scrollTo(page, 0);
    await expect(bar).not.toHaveAttribute('data-pinned');
    await expect(add.locator('span')).toBeVisible();
    // Add Purchase: the purchase form, with this fund chosen
    await add.click();
    await expect(page.locator('[data-view="purchase"]')).toBeVisible();
    await expect(page.getByLabel('Fund')).toHaveValue(held);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  test('opened by its address alone, Back goes to Today', async ({ page }) => {
    await openFund(page, held);
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.locator('[data-view="today"]')).toBeVisible();
  });

  test('the price line is read by touch: the price becomes that day\'s close, named with its date, and lifting the finger gives the price back', async ({ page }) => {
    const view = await openFund(page, held);
    const plot = view.locator('[data-plot="price"]'), touch = finger(plot), rows = rowsOf(held), part = rangeRows(rows, 92);
    const now = { price: await view.locator('[data-fund-price]').innerText(), move: await view.locator('[data-fund-move]').innerText() };
    const box = /** @type {{ width: number }} */ (await plot.boundingBox());
    for (const share of [0.3, 0.75, 0]) {
      if (share === 0.3) await touch.down(share); else await touch.move(share);
      const row = part[pointAt(box.width * share, part.length, { width: box.width })];
      await expect(view.locator('[data-fund-price]')).toHaveText(usd(row[2]));
      await expect(view.locator('[data-read-day]')).toHaveText(`Close on ${dayWords(row[0])}`);
      await expect(view.locator('[data-fund-change], [data-session]')).toHaveCount(0);
    }
    // while a day is held, what is under the line steps back: the position and the figures there are today's
    await expect(view).toHaveAttribute('data-touch', '');
    for (const part of ['[data-position]', '[data-key-figures]', '[data-performance]', '.go-rows', '[data-fund-purchases]']) await expect.poll(() => view.locator(part).evaluate((el) => getComputedStyle(el).opacity), part).toBe('0.28');
    expect(await view.locator('[data-hero]').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await touch.up();
    await expect(view).not.toHaveAttribute('data-touch');
    await expect.poll(() => view.locator('[data-position]').evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await expect(view.locator('[data-fund-price]')).toHaveText(now.price);
    expect(await view.locator('[data-fund-move]').innerText()).toBe(now.move);
    // another range: the day read is that range's own
    await view.locator('[data-range="1W"]').click();
    const week = rangeRows(rows, 7);
    await touch.down(0);
    await expect(view.locator('[data-read-day]')).toHaveText(`Close on ${dayWords(week[0][0])}`);
    await touch.up();
  });

  test('the range chosen is kept while the page is drawn again, and a different fund starts on three months', async ({ page }) => {
    const view = await openFund(page, held);
    await view.locator('[data-range="6M"]').click();
    await expect(view.locator('svg.price-line')).toHaveAttribute('data-drawn', '6M');
    // the page is drawn again when its details are saved
    await view.locator('[data-row="details"]').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('[data-view="fund"] svg.price-line')).toHaveAttribute('data-drawn', '6M');
    await page.getByRole('button', { name: 'Back' }).click();
    await page.locator('[data-col="DEMB"] button').click();
    await expect(page.locator('[data-view="fund"][data-fund="DEMB"] svg.price-line')).toHaveAttribute('data-drawn', '3M');
  });

  test('a fund on Dips says so in one row that opens Dips; a fund that is not has no such row', async ({ page }) => {
    const dip = result.dips[0];
    const view = await openFund(page, dip.ticker);
    const row = view.locator('[data-row="dip"]');
    await expect(row.locator('b')).toHaveText(dip.level_name);
    await expect(row.locator('small')).toHaveText(dip.no_extra ? 'On Dips' : 'On Dips, with a suggested extra buy');
    // it sits between the price line and the position
    expect(await view.locator(':scope > *').evaluateAll((els) => els.map((el) => el.classList[0]).slice(0, 3))).toEqual(['hero', 'row', 'position']);
    await row.click();
    await expect(page.locator('[data-view="dips"]')).toBeVisible();
    await expect(page.locator(`[data-dip="${dip.ticker}"]`)).toBeVisible();
    expect(result.dips.some((d) => d.ticker === held)).toBe(false);
    await page.evaluate((t) => { location.hash = `#fund/${t}`; }, held);
    await expect(page.locator(`[data-view="fund"][data-fund="${held}"]`)).toBeVisible();
    await expect(page.locator('[data-row="dip"]')).toHaveCount(0);
  });

  test('every figure of the position opens the record behind it', async ({ page }) => {
    const view = await openFund(page, held), p = position(held), mine = files.buys.filter((/** @type {any} */ b) => b.ticker === held);
    const dialog = page.getByRole('dialog'), fact = (/** @type {string | RegExp} */ name) => dialog.locator('.fact', { has: page.locator('dt', { hasText: name }) }).locator('dd');
    await view.locator('[data-fact="fund-value"]').click();
    await expect(dialog).toHaveAccessibleName(`${held} value`);
    await expect(fact(/^Shares$/)).toHaveText(shares(p.shares));
    await expect(fact(/^Price, close 01 Feb$/)).toHaveText(usd(p.price, 4));
    await expect(fact(/^Value$/)).toHaveText(usd(p.value));
    await page.keyboard.press('Escape');
    await view.locator('[data-fact="fund-paid"]').click();
    await expect(dialog).toHaveAccessibleName(`${held} paid in`);
    await expect(dialog.locator('.fact')).toHaveCount(mine.length + 1);
    await expect(fact(/^Paid in, with fees$/)).toHaveText(usd(p.invested));
    await page.keyboard.press('Escape');
    await view.locator('[data-fact="fund-average"]').click();
    await expect(fact(/^Average cost$/)).toHaveText(usd(p.avg_price, 4));
    await expect(fact(/^Shares bought$/)).toHaveText(shares(mine.reduce((/** @type {number} */ sum, /** @type {any} */ b) => sum + b.shares, 0)));
    await page.keyboard.press('Escape');
    await view.locator('[data-fact="fund-share"]').click();
    await expect(dialog).toHaveAccessibleName(`${held} against its target`);
    await expect(fact(/^Gap$/)).toHaveText(gapText(p.gap_usd));
    await expect(dialog.locator('[data-rule="funds"]')).toBeVisible();
    await page.keyboard.press('Escape');
    // a period shows the two prices its change is measured between, and links to rule 9
    const month = fundRanges(rowsOf(held), HOLIDAYS)[1];
    await view.locator('[data-fact="perf-1M"]').click();
    await expect(dialog).toHaveAccessibleName(`${held} over 1M`);
    await expect(fact(`Open on ${dayWords(month.from)}`)).toHaveText(usd(month.open, 4));
    await expect(fact(`Close on ${dayWords(month.to)}`)).toHaveText(usd(month.close, 4));
    await expect(fact(/^Change$/)).toHaveText(pct(month.change));
    await expect(dialog.locator('[data-rule="performance"]')).toBeVisible();
    await page.keyboard.press('Escape');
    // the yearly cost opens the fund's details, where it is entered
    await view.locator('[data-fact="fund-cost"]').click();
    await expect(page.getByRole('dialog', { name: 'Fund details' })).toBeVisible();
  });

  test('in the light scheme the price and its line are the page\'s one ink card, and the position is a white card', async ({ page }) => {
    const view = await openFund(page, held, 'light');
    await expect(view.locator('.ink-card')).toHaveCount(1);
    const hero = view.locator('[data-hero]');
    expect(await style(hero)).toMatchObject({ background: 'rgb(5, 7, 11)', color: 'rgb(245, 247, 250)' });
    expect((await style(view.locator('[data-fund-price]'))).color).toBe('rgb(245, 247, 250)');
    expect((await style(view.locator('.plate').first())).background).toBe('rgb(15, 19, 27)');
    expect((await style(view.locator('[data-position]'))).background).toBe('rgb(255, 255, 255)');
    expect((await style(view.locator('[data-fact="fund-value"]'))).color).toBe('rgb(11, 14, 20)');
    expect((await style(view.locator('[data-row="details"]'))).background).toBe('rgb(255, 255, 255)');
    // the price line runs to the card's own edges
    const [box, plot] = [/** @type {{ x: number, width: number }} */ (await hero.boundingBox()), /** @type {{ x: number, width: number }} */ (await hero.locator('.price-plot').boundingBox())];
    expect([box.x, box.width]).toEqual([12, 393 - 24]);
    expect([plot.x, plot.width]).toEqual([box.x, box.width]);
    // the bar over it is ink-colored only once the card is behind it
    await expect(page.locator('.topbar')).not.toHaveClass(/over-ink/);
    await scrollTo(page, 150);
    await expect(page.locator('.topbar')).toHaveClass(/over-ink/);
  });

  test('a fund with no yearly cost entered shows none, and a fund with no mark chosen wears its group\'s', async ({ page, github }) => {
    // the demo's last fund has no cost; here no fund has a mark either
    github.setFile('data/prefs.json', { monthly_usd: null });
    await setUp(page);
    await page.evaluate(() => { location.hash = '#fund/DEMF'; });
    const view = page.locator('[data-view="fund"][data-fund="DEMF"]');
    await expect(view.locator('[data-key-figures] dt')).toHaveText(['Previous close', '52-week range', 'From the 52-week high']);
    await expect(view.locator('[data-fact="fund-cost"]')).toHaveCount(0);
    await expect(view.locator('.ident [data-tile]')).toHaveAttribute('data-mark', GROUP_MARK.Theme);
    await page.evaluate(() => { location.hash = '#fund/DEMA'; });
    await expect(page.locator('[data-view="fund"][data-fund="DEMA"] .ident [data-tile]')).toHaveAttribute('data-mark', GROUP_MARK.Core);
  });
});

test.describe('a fund\'s own page, before there is much to show', () => {
  test('a fund that is not held: its price, its line and its figures, with no position, no average cost and no purchases', async ({ page, github }) => {
    github.setFile('data/holdings.json', demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })));
    github.setFile('data/buys.json', [{ id: 'onlypurchase00000001', date: '2027-02-03', ticker: 'DEMA', shares: 3, price: 93.1, fee: 2, how: 'filled' }]);
    await setUp(page, undefined, usd(compute({ ...demo, holdings: demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })) }, [{ id: 'onlypurchase00000001', date: '2027-02-03', ticker: 'DEMA', shares: 3, price: 93.1, fee: 2, how: 'filled' }], NOW).result.summary[0].total, 0));
    await page.evaluate(() => { location.hash = '#fund/DEMB'; });
    const view = page.locator('[data-view="fund"][data-fund="DEMB"]');
    await expect(view).toBeVisible();
    expect(await view.locator(':scope > *').evaluateAll((els) => els.map((el) => el.classList[0]))).toEqual(['hero', 'key-figures', 'performance', 'go-rows']);
    await expect(view.locator('[data-fund-price]')).toHaveText(usd(demo.prices.funds.DEMB.at(-1)[2]));
    await expect(view.locator('[data-fund-chart] svg .price-stroke')).toHaveCount(1);
    await expect(view.locator('[data-position], [data-fund-purchases], [data-purchase-dot], [data-average-cost], [data-bought]')).toHaveCount(0);
    await expect(view.locator('[data-plate="average"]')).toBeHidden();
    await expect(view).not.toContainText(/Not bought|not held|No purchases/i);   // where there is nothing, nothing is said
    // the one fund that is held still has its position, with its one purchase
    await page.evaluate(() => { location.hash = '#fund/DEMA'; });
    await expect(page.locator('[data-view="fund"][data-fund="DEMA"] [data-position]')).toBeVisible();
    await expect(page.locator('[data-view="fund"][data-fund="DEMA"] [data-fund-purchases] [data-purchase]')).toHaveCount(1);
  });

  test('a short record: the ranges and the periods shrink to it, and the year\'s range says it is the record\'s', async ({ page, github }) => {
    // every fund's record cut to its last twelve closes: a little over two weeks
    const short = { ...demo.prices, funds: Object.fromEntries(Object.entries(demo.prices.funds).map(([t, rows]) => [t, /** @type {any[]} */ (rows).slice(-12)])) };
    github.setFile('data/prices.json', short);
    github.setFile('data/holdings.json', demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })));
    const buys = [{ id: 'weekpurchase00000001', date: short.funds.DEMA[6][0], ticker: 'DEMA', shares: 10, price: short.funds.DEMA[6][2], fee: 2, how: 'filled' }];
    github.setFile('data/buys.json', buys);
    await setUp(page, undefined, usd(compute({ ...demo, prices: short, holdings: demo.plan.map((/** @type {any} */ p) => ({ ticker: p.ticker, shares: 0 })) }, buys, NOW).result.summary[0].total, 0));
    await page.evaluate(() => { location.hash = '#fund/DEMA'; });
    const view = page.locator('[data-view="fund"][data-fund="DEMA"]'), rows = /** @type {Array<[string, number, number, string]>} */ (short.funds.DEMA);
    await expect(view).toBeVisible();
    const offered = fundRanges(rows, HOLIDAYS);
    expect(offered.map((r) => r.name)).toEqual(['1W']);
    // one range is no choice: no chips, and the line is that week
    await expect(view.locator('[data-fund-chart] .chip')).toHaveCount(0);
    await expect(view.locator('svg.price-line')).toHaveAttribute('data-drawn', '1W');
    await expect(view.locator('[data-performance] .perf-cell small')).toHaveText(['1W']);
    await expect(view.locator('[data-performance] .perf-cell b')).toHaveText([pct(offered[0].change)]);
    const year = /** @type {NonNullable<ReturnType<typeof yearRange>>} */ (yearRange(rows));
    expect(year.whole).toBe(false);
    await expect(view.locator('[data-key-figures] dt')).toHaveText(['Previous close', 'Range since the record began', 'From the high', 'Yearly cost of the fund']);
    await expect(view.locator('[data-fact="fund-year"] [data-low]')).toHaveText(usd(year.low));
    await expect(view.locator('[data-fact="fund-year"] [data-high]')).toHaveText(usd(year.high));
    // what is behind the range says when the record began
    await view.locator('[data-fact="fund-year"]').click();
    await expect(page.getByRole('dialog').locator('.fact', { hasText: 'Record began' }).locator('dd')).toHaveText(dayWords(rows[0][0]));
  });

  test('stale prices: the page says which close its price is from, under the notice that a newer close has not arrived', async ({ page, github }) => {
    // prices that end three sessions back
    const old = demoFiles('2027-02-05T09:00:00Z');
    github.setFile('data/prices.json', old.prices);
    await setUp(page, undefined, usd(compute({ ...demo, prices: old.prices }, demo.buys, NOW).result.summary[0].total, 0));
    await page.evaluate(() => { location.hash = '#fund/DEMA'; });
    const view = page.locator('[data-view="fund"][data-fund="DEMA"]');
    await expect(view.locator('[data-fund-change]')).toContainText(/ on 04 Feb$/);
    await expect(page.locator('.notices')).toContainText('Prices are from the 04 Feb 2027 close. A newer close has not arrived yet.');
    // the notice sits above the fund, under the bar's row, and nothing overlaps
    const [notice, ident] = [/** @type {{ y: number, height: number }} */ (await page.locator('.notices').boundingBox()), /** @type {{ y: number }} */ (await view.locator('.ident').boundingBox())];
    expect(ident.y).toBeGreaterThanOrEqual(notice.y + notice.height);
  });
});

test.describe('fund details', () => {
  const sheet = (/** @type {Page} */ page) => page.getByRole('dialog', { name: 'Fund details' });

  test('from a fund\'s page: the mark and the yearly cost are saved to the settings file with everything it already holds, and the tile changes wherever the fund is named', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: 750, appearance: 'dark', fundDetails: { DEMA: { mark: 'globe', cost: 0.12 }, DEMB: { mark: 'house', cost: 0.2 } } });
    await setUp(page);
    await page.locator('[data-col="DEMA"] button').click();
    const view = page.locator('[data-view="fund"][data-fund="DEMA"]');
    await expect(view.locator('.ident [data-tile]')).toHaveAttribute('data-mark', 'globe');
    await view.locator('[data-row="details"]').click();
    await expect(sheet(page).getByRole('radio', { checked: true })).toHaveAccessibleName('Globe');
    await expect(sheet(page).getByLabel('Yearly cost')).toHaveValue('0.12');
    await sheet(page).getByRole('radio', { name: 'Ship' }).click();
    await sheet(page).getByLabel('Yearly cost').fill('0.31');
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(sheet(page)).toHaveCount(0);
    // the page shows them at once
    await expect(view.locator('.ident [data-tile]')).toHaveAttribute('data-mark', 'ship');
    await expect(page.locator('.topbar [data-pin="fund"] [data-tile]')).toHaveAttribute('data-mark', 'ship');
    await expect(view.locator('[data-fact="fund-cost"]')).toHaveText('0.31%');
    // and GitHub has them, beside everything the file already held; nothing else was written
    await expect.poll(() => github.file('data/prefs.json')).toEqual({ monthly_usd: 750, appearance: 'dark', fundDetails: { DEMA: { mark: 'ship', cost: 0.31 }, DEMB: { mark: 'house', cost: 0.2 } } });
    expect(github.log.filter((r) => r.method === 'PUT' && r.status < 300).map((r) => r.path.replace(/^.*\/contents\//, ''))).toEqual(['data/prefs.json']);
    // wherever the fund is named, its tile wears the new mark
    await page.getByRole('button', { name: 'Back' }).click();
    await expect(page.locator('[data-col="DEMA"] [data-tile]')).toHaveAttribute('data-mark', 'ship');
    await tab(page, 'Portfolio').click();
    await expect(page.locator('[data-holding="DEMA"] [data-tile]')).toHaveAttribute('data-mark', 'ship');
    await tab(page, 'Activity').click();
    await expect(page.locator('[data-purchase] [data-tile="DEMA"]').first()).toHaveAttribute('data-mark', 'ship');
  });

  test('an emptied cost takes the fund\'s yearly cost off its page, and off the settings file', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: null, fundDetails: { DEMA: { mark: 'globe', cost: 0.12 } } });
    await setUp(page);
    await page.evaluate(() => { location.hash = '#fund/DEMA'; });
    const view = page.locator('[data-view="fund"][data-fund="DEMA"]');
    await view.locator('[data-fact="fund-cost"]').click();   // the cost itself opens the details
    await sheet(page).getByLabel('Yearly cost').fill('');
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(view.locator('[data-fact="fund-cost"]')).toHaveCount(0);
    await expect.poll(() => github.file('data/prefs.json')).toEqual({ monthly_usd: null, fundDetails: { DEMA: { mark: 'globe' } } });
  });

  test('a cost that is not a percent from 0 to 5 is said so on the sheet, and nothing is saved or sent', async ({ page, github }) => {
    await setUp(page);
    await page.evaluate(() => { location.hash = '#fund/DEMA'; });
    await page.locator('[data-row="details"]').click();
    await sheet(page).getByLabel('Yearly cost').fill('12');
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(sheet(page).getByRole('alert')).toHaveText('A yearly cost is between 0% and 5%.');
    await expect(sheet(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('[data-fact="fund-cost"]')).toHaveText('0.12%');
    expect(github.log.filter((r) => r.method === 'PUT')).toEqual([]);
  });

  test('offline, the details are kept on the phone and shown; when the connection returns they are merged into the file as it is by then', async ({ page, github }) => {
    github.setFile('data/prefs.json', { monthly_usd: 500, fundDetails: { DEMB: { mark: 'house' } } });
    await setUp(page);
    await page.evaluate(() => { location.hash = '#fund/DEMA'; });
    const view = page.locator('[data-view="fund"][data-fund="DEMA"]');
    await expect(view).toBeVisible();
    github.state.offline = true;
    await view.locator('[data-row="details"]').click();
    await sheet(page).getByRole('radio', { name: 'Bank' }).click();
    await sheet(page).getByLabel('Yearly cost').fill('0.4');
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(sheet(page)).toHaveCount(0);
    // shown at once, from the phone's own copy; GitHub has not changed
    await expect(view.locator('.ident [data-tile]')).toHaveAttribute('data-mark', 'bank');
    await expect(view.locator('[data-fact="fund-cost"]')).toHaveText('0.40%');
    await expect(page.locator('.notices')).toContainText('Offline.');
    expect(github.file('data/prefs.json')).toEqual({ monthly_usd: 500, fundDetails: { DEMB: { mark: 'house' } } });
    // meanwhile the file changes on GitHub from elsewhere: the amount, and another fund's details
    github.setFile('data/prefs.json', { monthly_usd: 900, fundDetails: { DEMB: { mark: 'house', cost: 0.2 }, DEMC: { mark: 'code' } } });
    github.state.offline = false;
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await expect.poll(() => github.file('data/prefs.json')).toEqual({ monthly_usd: 900, fundDetails: { DEMB: { mark: 'house', cost: 0.2 }, DEMC: { mark: 'code' }, DEMA: { mark: 'bank', cost: 0.4 } } });
    await expect(page.locator('.notices')).not.toContainText('Offline.');
    await expect(view.locator('.ident [data-tile]')).toHaveAttribute('data-mark', 'bank');
    await expect(view.locator('[data-fact="fund-cost"]')).toHaveText('0.40%');
  });

  test('the demo keeps a fund\'s details until the page closes, and sends nothing', async ({ page, github }) => {
    await openFund(page, 'DEMF');
    const view = page.locator('[data-view="fund"][data-fund="DEMF"]');
    await expect(view.locator('[data-fact="fund-cost"]')).toHaveCount(0);   // the demo's one fund with no cost
    await view.locator('[data-row="details"]').click();
    await expect(sheet(page).getByRole('radio', { checked: true })).toHaveAccessibleName('Robot');
    await expect(sheet(page).getByLabel('Yearly cost')).toHaveValue('');
    await sheet(page).getByRole('radio', { name: 'Chip' }).click();
    await sheet(page).getByLabel('Yearly cost').fill('0.5');
    await sheet(page).getByRole('button', { name: 'Save' }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(view.locator('.ident [data-tile]')).toHaveAttribute('data-mark', 'chip');
    await expect(view.locator('[data-fact="fund-cost"]')).toHaveText('0.50%');
    expect(github.log).toEqual([]);
  });
});
