#!/usr/bin/env node
// Takes the screenshot set: every screen, and every state of Today, the orders sheet and a fund's own page, at four
// iPhone sizes, in the dark and the light color scheme. Made-up funds only, a fixed moment, and no request to GitHub or to any other
// host: the demo for the buying day and the month done, and for the states the demo cannot reach (the first week,
// no dips, stale prices, live prices, a late month, nothing bought) the tests' stand-ins for GitHub and for the
// owner's price sheet, holding the demo's own made-up data.
//
// The main set is drawn by WebKit, Safari's engine, with Playwright's iPhone settings. --engine=chromium draws
// the same set as a second check. --scale=<n> sets the pixels to a point (an iPhone's is 3): the test WebKit paints
// no blur behind glass and the test Chromium paints a large one wrongly at a phone's density, so the glass is
// looked at in Chromium at --scale=1. --full adds one picture of each whole screen, top to bottom, at 393 wide.
// --only=<text> takes only the pictures whose name holds that text, and --width=<points> only that phone size.
//
// The run stops at the first page error: a picture taken after one would show a broken page as if it were whole.
//
// Usage: node scripts/screenshots.mjs <folder> [--engine=webkit|chromium] [--scale=<n>] [--full] [--only=<text>] [--width=<points>]

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { webkit, chromium, devices } from '@playwright/test';
import { REPO } from './site-files.mjs';
import { createFakeGitHub } from '../e2e/fake-github.js';
import { demoFiles } from '../app/js/demo.js';
import { FILES } from '../app/js/sync.js';

const args = process.argv.slice(2), flags = new Set(args.filter((a) => a.startsWith('--')));
const out = resolve(args.find((a) => !a.startsWith('--')) ?? 'screenshots');
const engine = flags.has('--engine=chromium') ? chromium : webkit;
const only = [...flags].find((f) => f.startsWith('--only='))?.slice(7) ?? '';
const scale = Number([...flags].find((f) => f.startsWith('--scale='))?.slice(8)) || null;

/** A Tuesday inside the buying window, so the notice says the window is open and the sheet has tickets. */
const MOMENT = '2027-02-02T09:00:00Z';
/** A Wednesday after the window: with nothing bought this month the buy is late. */
const LATER = '2027-02-10T09:00:00Z';
const width = Number([...flags].find((f) => f.startsWith('--width='))?.slice(8));
const SIZES = [[375, 812], [393, 852], [402, 874], [440, 956]].filter((size) => !width || size[0] === width);
const SCHEMES = /** @type {const} */ (['dark', 'light']);
const PORT = 4197, SITE = `http://localhost:${PORT}/portfolio-app/`;
/** A made-up token in the shape of a fine-grained one, in pieces so no check mistakes it for a real one. */
const TOKEN = 'github_' + 'pat_' + 'screens'.padEnd(40, 'x');
const SHEET = 'https://docs.google.com/spreadsheets/d/e/2PACX-madeUpSheet_123/pub?gid=0&single=true&output=csv';

/** @typedef {import('@playwright/test').Page} Page */
/** @param {Page} page */
const openOrders = async (page) => { await page.locator('[data-open-orders]').click(); await page.getByRole('dialog').waitFor(); };
/** Closes the sheet that is open. @param {Page} page */
const closeSheet = async (page) => { await page.keyboard.press('Escape'); await page.getByRole('dialog').waitFor({ state: 'detached' }); };
/** Opens a tab's screen by its address. @param {Page} page @param {string} view */
const openView = async (page, view) => { await page.evaluate((v) => { location.hash = `#${v}`; }, view); await page.locator(`[data-view="${view}"]`).waitFor(); await page.waitForTimeout(350); };
/** Opens a fund's own page. @param {Page} page @param {string} ticker */
const openFund = async (page, ticker) => { await page.evaluate((t) => { location.hash = `#fund/${t}`; }, ticker); await page.locator(`[data-view="fund"][data-fund="${ticker}"]`).waitFor(); };
/** Scrolls the page, and waits for the top bar to follow. @param {Page} page @param {number} y */
const scrollTo = async (page, y) => { await page.evaluate((to) => window.scrollTo(0, to), y); await page.waitForTimeout(350); };
/**
 * Puts a finger on a line, a share of the way along it, and holds it there; or lifts it. The share is of the line,
 * which ends 18 points short of its plot, so the same share is the same day at every width and in both schemes.
 * @param {Page} page @param {string} plot @param {number | null} share
 */
const hold = (page, plot, share) => page.locator(`[data-plot="${plot}"]`).evaluate((el, at) => {
  const box = el.getBoundingClientRect();
  el.dispatchEvent(new PointerEvent(at === null ? 'pointerup' : 'pointerdown', { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: at === null ? 0 : 1, clientX: box.left + (box.width - 18) * (at ?? 0), clientY: box.top + box.height / 2 }));
}, share);

/**
 * The demo's screens. Each step is a picture: what to do before it, after the one before.
 * `short` takes the picture on a screen 640 points tall: Today is a short page with six funds, and needs the room to
 * scroll its headline out of sight.
 * @type {Array<{ name: string, hash?: string, view: string, before?: (page: Page) => Promise<void>, sheet?: boolean, short?: boolean }>}
 */
const DEMO = [
  { name: 'today-buying-day', view: 'today' },
  { name: 'today-buying-day-day-columns', view: 'today', before: async (page) => { await page.locator('[data-show="day"]').click(); } },
  { name: 'today-buying-day-1m', view: 'today', before: async (page) => { await page.locator('[data-show="overall"]').click(); await page.locator('[data-range="1M"]').click(); } },
  // a finger holding a day on the line: the headline and the figures are that day's, and what is under the line steps back
  { name: 'today-day-held', view: 'today', sheet: true, before: async (page) => { await page.locator('[data-range="All"]').click(); await hold(page, 'gain', 0.42); } },
  // scrolled until the headline has gone: the overall gain is pinned in the top bar
  { name: 'today-scrolled', view: 'today', sheet: true, short: true, before: async (page) => { await hold(page, 'gain', null); await scrollTo(page, 270); await page.locator('.topbar[data-pinned]').waitFor(); } },
  { name: 'orders-buying-day', view: 'today', sheet: true, before: async (page) => { await scrollTo(page, 0); await openOrders(page); } },
  { name: 'orders-one-filled', view: 'today', sheet: true, before: async (page) => { await page.locator('[data-fill]').first().click(); await page.locator('[data-undo]').first().waitFor(); } },
  { name: 'orders-price-moved', view: 'today', sheet: true, before: async (page) => { await page.locator('[data-moved]:visible').first().click(); await page.locator('[data-panel]:visible input').fill('43.10'); } },
  { name: 'orders-all-filled', view: 'today', sheet: true, before: async (page) => { await page.locator('[data-moved]:visible').first().click(); await page.locator('[data-all-filled]').click(); await page.locator('[data-all-filled]').waitFor({ state: 'hidden' }); } },
  { name: 'today-month-done', view: 'today', before: async (page) => { await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click(); await page.getByRole('dialog').waitFor({ state: 'detached' }); await page.locator('[data-fact="state"]', { hasText: 'Next buy' }).waitFor(); } },
  { name: 'orders-month-done', view: 'today', sheet: true, before: openOrders },
  // a fund's own page: its top, its lower half with the fund pinned in the bar, a day held on its line, its details,
  // and a fund that is on Dips
  { name: 'fund', hash: '#fund/DEMA', view: 'fund' },
  { name: 'fund-lower', view: 'fund', sheet: true, before: async (page) => { await scrollTo(page, 430); await page.locator('.topbar[data-pinned]').waitFor(); } },
  { name: 'fund-day-held', view: 'fund', sheet: true, before: async (page) => { await scrollTo(page, 0); await hold(page, 'price', 0.33); } },
  { name: 'fund-details', view: 'fund', sheet: true, before: async (page) => { await hold(page, 'price', null); await page.locator('[data-row="details"]').click(); await page.getByRole('dialog').waitFor(); } },
  { name: 'fund-on-dips', hash: '#fund/DEMC', view: 'fund' },
  // Portfolio (12c): its top, the value pinned in the bar after a scroll, and the projection's sheet: as it opens, with a
  // year chosen on its picture, and with other options and its facts
  { name: 'portfolio', hash: '#portfolio', view: 'portfolio' },
  { name: 'portfolio-scrolled', view: 'portfolio', sheet: true, before: async (page) => { await scrollTo(page, 420); await page.locator('.topbar[data-pinned]').waitFor(); } },
  { name: 'projection', view: 'portfolio', sheet: true, before: async (page) => { await scrollTo(page, 0); await page.locator('[data-proj-card]').click(); await page.getByRole('dialog').waitFor(); await page.waitForTimeout(350); } },
  { name: 'projection-year', view: 'portfolio', sheet: true, before: async (page) => {
    const box = /** @type {{ x: number, y: number, width: number, height: number }} */ (await page.locator('[data-proj-plot]').boundingBox());
    await page.mouse.click(box.x + box.width * 0.4, box.y + box.height / 2);
  } },
  { name: 'projection-options', view: 'portfolio', sheet: true, before: async (page) => {
    for (const sel of ['[data-proj-years="30"]', '[data-proj-more]', '[data-proj-more]', '[data-proj-step="3"]']) await page.locator(sel).click();
    await page.locator('.sheet-body').last().evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await page.waitForTimeout(200);
  } },
  // the S&P 500's sheet, in the look of a fund's page
  { name: 'spx', view: 'portfolio', sheet: true, before: async (page) => { await closeSheet(page); await page.locator('.market-row').click(); await page.getByRole('dialog').waitFor(); await page.waitForTimeout(350); } },
  { name: 'dips', hash: '#dips', view: 'dips' },
  { name: 'activity', hash: '#activity', view: 'activity' },
  { name: 'info', hash: '#info', view: 'info' },
];

/** @param {Record<string, any>} files @param {string} t */
const lastClose = (files, t) => files.prices.funds[t].at(-1)[2];

/** The demo's files with no fund fallen: the two that fell take the shape of one that did not. @param {string} now */
function calm(now) {
  const files = demoFiles(now), like = files.prices.funds.DEMA;
  for (const [t, start] of /** @type {Array<[string, number]>} */ ([['DEMC', 236], ['DEME', 10.4]])) {
    files.prices.funds[t] = like.map((/** @type {any[]} */ r) => [r[0], Math.round(r[1] / like[0][1] * start * 100) / 100, Math.round(r[2] / like[0][1] * start * 100) / 100, 'demo']);
  }
  return files;
}

/**
 * The states the demo cannot reach, each from its own data files behind the stand-in.
 * @type {Array<{ name: string, now: string, files: () => Record<string, any>, sheet?: (files: Record<string, any>) => string, shots: Array<{ name: string, before?: (page: Page) => Promise<void> }> }>}
 */
const STATES = [
  {
    // One buying round six closes ago, five funds, the first month's amount all but placed: the month is done.
    name: 'first-week', now: LATER,
    files: () => {
      const files = calm(LATER), day = files.prices.funds.DEMA.at(-6)[0];
      const close = (/** @type {string} */ t) => files.prices.funds[t].find((/** @type {any[]} */ r) => r[0] === day)[2];
      files.buys = [['DEMA', 21], ['DEMB', 25], ['DEMC', 3], ['DEMD', 28], ['DEME', 40]].map(([t, n], i) => ({ id: `firstweek${String(i).padStart(11, '0')}`, date: day, ticker: t, shares: n, price: close(String(t)), fee: 2, how: 'filled' }));
      return files;
    },
    shots: [{ name: 'today-first-week' }, { name: 'orders-first-week', before: openOrders },
      // a fund's page in the first week: one purchase on its line; and a fund the first round did not buy
      { name: 'fund-first-week', before: async (page) => { await closeSheet(page); await openFund(page, 'DEMA'); } },
      { name: 'fund-not-held', before: (page) => openFund(page, 'DEMF') },
      { name: 'portfolio-first-week', before: (page) => openView(page, 'portfolio') }, { name: 'dips-first-week', before: (page) => openView(page, 'dips') },
      { name: 'activity-first-week', before: (page) => openView(page, 'activity') }],
  },
  { name: 'no-dips', now: MOMENT, files: () => calm(MOMENT), shots: [{ name: 'today-no-dips' }] },
  {
    // The prices end three sessions back: a newer close has not arrived.
    name: 'stale', now: MOMENT,
    files: () => demoFiles('2027-01-28T09:00:00Z'),
    shots: [{ name: 'today-stale-prices' }, { name: 'fund-stale-prices', before: (page) => openFund(page, 'DEMA') },
      { name: 'portfolio-stale-prices', before: (page) => openView(page, 'portfolio') }, { name: 'info-stale-prices', before: (page) => openView(page, 'info') }],
  },
  {
    // Every fund a little off its last close on the owner's sheet, traded this afternoon in London.
    name: 'live', now: '2027-02-02T15:30:00Z',
    files: () => { const files = demoFiles('2027-02-02T15:30:00Z'); return { ...files, prefs: { ...files.prefs, livePricesUrl: SHEET } }; },
    sheet: (files) => ['Ticker,Price,Currency,Updated',
      ...files.plan.map((/** @type {any} */ p, /** @type {number} */ i) => `${p.ticker},${(lastClose(files, p.ticker) * (1 + (i % 2 ? -0.004 : 0.006) * (i + 1) / 2)).toFixed(2)},USD,2/2/2027 15:1${i}:00`),
      'SPX,6012.34,USD,2/2/2027 10:13:24'].join('\n'),
    shots: [{ name: 'today-live-prices' }, { name: 'orders-live-prices', before: openOrders },
      { name: 'fund-live-prices', before: async (page) => { await closeSheet(page); await openFund(page, 'DEMA'); } },
      { name: 'portfolio-live-prices', before: (page) => openView(page, 'portfolio') }],
  },
  { name: 'late', now: LATER, files: () => demoFiles(LATER), shots: [{ name: 'today-late-month' }, { name: 'orders-late-month', before: openOrders }] },
  {
    name: 'nothing-bought', now: MOMENT,
    files: () => ({ ...demoFiles(MOMENT), buys: [] }),
    shots: [{ name: 'today-nothing-bought' }, { name: 'orders-nothing-bought', before: openOrders },
      { name: 'fund-nothing-bought', before: async (page) => { await closeSheet(page); await openFund(page, 'DEMA'); } },
      { name: 'portfolio-nothing-bought', before: (page) => openView(page, 'portfolio') }, { name: 'activity-nothing-bought', before: (page) => openView(page, 'activity') }],
  },
];

const server = spawn(process.execPath, ['e2e/server.mjs', String(PORT)], { cwd: REPO, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ready) => server.stdout.once('data', ready));
mkdirSync(out, { recursive: true });
const browser = await engine.launch();
let taken = 0;
const others = new Set(), problems = /** @type {string[]} */ ([]);
/** The first error a page threw. Nothing is photographed after one. */
let broken = /** @type {string | null} */ (null);
const stopIfBroken = () => { if (broken) throw new Error(`screenshots: a page error, so the run stops: ${broken}`); };

/** @param {Page} page @param {string} name @param {number} width @param {number} height @param {string} scheme @param {boolean} whole */
async function shoot(page, name, width, height, scheme, whole) {
  stopIfBroken();
  if ((await page.evaluate(() => document.documentElement.getAttribute('data-scheme') ?? 'dark')) !== scheme) problems.push(`${name} ${width}x${height}: the page is not in the ${scheme} color scheme`);
  if ((await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) > 0) problems.push(`${name} ${width}x${height} ${scheme}: wider than the screen`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(80);   // the gain line is drawn once its block has a width
  stopIfBroken();
  if (await page.locator('.install').count()) throw new Error(`screenshots: the Home Screen steps are over ${name}`);
  await page.screenshot({ path: join(out, `${name}-${width}x${height}-${scheme}.png`), caret: 'initial', animations: 'disabled' });
  taken += 1;
  if (whole) {
    const tall = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width, height: Math.max(height, tall) });
    await page.screenshot({ path: join(out, `whole-${name}-${scheme}.png`), caret: 'initial', animations: 'disabled' });
    await page.setViewportSize({ width, height });
  }
}

try {
  for (const [width, height] of SIZES) {
    for (const scheme of SCHEMES) {
      // Playwright's iPhone settings (touch, the phone's browser name, three pixels to the point), at the full
      // screen size the installed app has.
      const settings = { ...devices['iPhone 15'], viewport: { width, height }, screen: { width, height }, serviceWorkers: /** @type {const} */ ('block'), reducedMotion: /** @type {const} */ ('reduce'), timezoneId: 'Asia/Muscat', ...(scale ? { deviceScaleFactor: scale } : {}) };
      /** @param {import('@playwright/test').BrowserContext} context @param {string[]} allowed */
      const watch = (context, allowed) => context.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http') && u.host !== `localhost:${PORT}` && !allowed.includes(u.host)) others.add(u.host); });

      if (DEMO.some((s) => s.name.includes(only))) {
        const context = await browser.newContext(settings);
        watch(context, []);
        const page = await context.newPage();
        page.on('pageerror', (e) => { broken ??= `${width}x${height} ${scheme}: ${e.message}`; });
        await page.clock.install({ time: new Date(MOMENT) });
        // The appearance is chosen as it is on the phone: the choice the app remembers there.
        // The Home Screen steps open by themselves three seconds into a first visit in Safari: here they have been seen.
        await page.addInitScript((choice) => { try { localStorage.setItem('capitalos-appearance', choice); localStorage.setItem('capitalos-install-steps-seen', '1'); } catch { /* no storage yet */ } }, scheme);
        await page.goto(`${SITE}?demo=1`);
        for (const s of DEMO) {
          if (s.hash !== undefined) {
            await page.goto(`${SITE}?demo=1${s.hash}`);
            await page.reload();   // each of the other screens from a fresh load, so nothing of the one before is left
          }
          await page.locator(`[data-view="${s.view}"]`).waitFor();
          await page.locator('[data-demo]').waitFor();
          stopIfBroken();
          if (s.short) await page.setViewportSize({ width, height: 640 });
          await s.before?.(page);
          if (s.name.includes(only)) await shoot(page, s.name, width, s.short ? 640 : height, scheme, flags.has('--full') && width === 393 && !s.sheet);
          if (s.short) await page.setViewportSize({ width, height });
        }
        await context.close();
      }

      for (const state of STATES) {
        if (!state.shots.some((s) => s.name.includes(only))) continue;
        const context = await browser.newContext(settings);
        watch(context, ['api.github.com', 'docs.google.com']);
        const files = state.files();
        files.prefs = { ...files.prefs, appearance: scheme };   // once unlocked, the app takes its appearance from the data
        const github = createFakeGitHub({ files: Object.fromEntries(FILES.map((f) => [f.path, files[f.name]])) });
        github.allow(TOKEN);
        await context.route('https://api.github.com/**', async (route) => {
          const req = route.request();
          const res = github.handle({ method: req.method(), url: req.url(), headers: await req.allHeaders(), body: req.postData() });
          if (!res || res === 'stall') { await route.abort('internetdisconnected'); return; }
          await route.fulfill({ status: res.status, body: res.body, headers: { ...res.headers, 'access-control-allow-origin': '*', 'access-control-expose-headers': 'ETag' } });
        });
        const csv = state.sheet?.(files);
        await context.route('https://docs.google.com/**', (route) => (csv ? route.fulfill({ status: 200, body: csv, headers: { 'content-type': 'text/csv; charset=utf-8', 'access-control-allow-origin': '*' } }) : route.abort()));
        await context.route('https://*.googleusercontent.com/**', (route) => route.abort());
        const page = await context.newPage();
        page.on('pageerror', (e) => { broken ??= `${state.name} ${width}x${height} ${scheme}: ${e.message}`; });
        await page.clock.install({ time: new Date(state.now) });
        // The Home Screen steps open by themselves three seconds into a first visit in Safari: here they have been seen.
        await page.addInitScript((choice) => { try { localStorage.setItem('capitalos-appearance', choice); localStorage.setItem('capitalos-install-steps-seen', '1'); } catch { /* no storage yet */ } }, scheme);
        // first run with a passphrase, then the made-up token, as the tests do
        await page.goto(SITE);
        await page.getByRole('button', { name: 'Use a Passphrase' }).click();
        await page.getByLabel('Passphrase').fill((await page.locator('[data-passphrase]').innerText()).trim());
        await page.getByRole('button', { name: 'Continue' }).click();
        await page.getByLabel('Token').fill(TOKEN);
        await page.getByRole('button', { name: 'Check Token' }).click();
        await page.locator('[data-view="today"] [data-hero]').waitFor();
        if (csv) await page.locator('[data-live="today"] [data-live-row]').first().waitFor();
        for (const s of state.shots) {
          stopIfBroken();
          await s.before?.(page);
          if (s.name.includes(only)) await shoot(page, s.name, width, height, scheme, false);
        }
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  server.kill();
}
stopIfBroken();
console.log(`screenshots: ${taken} pictures in ${out} (${engine.name()}${scale ? `, ${scale} ${scale === 1 ? 'pixel' : 'pixels'} to a point` : ''}), at ${SIZES.length} sizes in ${SCHEMES.length} color schemes`);
if (others.size) { console.error(`screenshots: a request left the made-up data, to ${[...others].join(', ')}`); process.exitCode = 1; }
if (problems.length) { console.error(`screenshots: problems:\n${problems.join('\n')}`); process.exitCode = 1; }
