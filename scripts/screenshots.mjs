#!/usr/bin/env node
// Takes the screenshot set: every screen, at four iPhone sizes, in the dark and the light color scheme.
// Demo mode only: the made-up funds, a fixed moment, and no request to GitHub or to the logo service.
//
// The main set is drawn by WebKit, Safari's engine, with Playwright's iPhone settings. --engine=chromium draws
// the same set as a second check. --full adds one picture of each whole screen, top to bottom, at 393 wide.
//
// Usage: node scripts/screenshots.mjs <folder> [--engine=webkit|chromium] [--full]

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { webkit, chromium, devices } from '@playwright/test';
import { REPO } from './site-files.mjs';

const args = process.argv.slice(2), flags = new Set(args.filter((a) => a.startsWith('--')));
const out = resolve(args.find((a) => !a.startsWith('--')) ?? 'screenshots');
const engine = flags.has('--engine=chromium') ? chromium : webkit;

/** A Tuesday inside the buying window, so Today has orders to show and the sheet has tickets. */
const MOMENT = '2027-02-02T09:00:00Z';
const SIZES = [[375, 812], [393, 852], [402, 874], [440, 956]];
const SCHEMES = /** @type {const} */ (['dark', 'light']);
/** Each screen: its address, and what to tap once it has loaded. */
const SCREENS = [
  { name: 'today', hash: '', view: 'today', tap: null },
  { name: 'orders', hash: '', view: 'today', tap: 'See Orders' },
  { name: 'portfolio', hash: '#portfolio', view: 'portfolio', tap: null },
  { name: 'dips', hash: '#dips', view: 'dips', tap: null },
  { name: 'activity', hash: '#activity', view: 'activity', tap: null },
  { name: 'info', hash: '#info', view: 'info', tap: null },
];

const PORT = 4197;
const server = spawn(process.execPath, ['e2e/server.mjs', String(PORT)], { cwd: REPO, stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((ready) => server.stdout.once('data', ready));
mkdirSync(out, { recursive: true });
const browser = await engine.launch();
let taken = 0;
const others = new Set(), problems = /** @type {string[]} */ ([]);
try {
  for (const [width, height] of SIZES) {
    for (const scheme of SCHEMES) {
      // Playwright's iPhone settings (touch, the phone's browser name, three pixels to the point), at the full
      // screen size the installed app has.
      const context = await browser.newContext({ ...devices['iPhone 15'], viewport: { width, height }, screen: { width, height }, serviceWorkers: 'block', reducedMotion: 'reduce' });
      context.on('request', (r) => { const u = new URL(r.url()); if (u.protocol.startsWith('http') && u.host !== `localhost:${PORT}`) others.add(u.host); });
      const page = await context.newPage();
      page.on('pageerror', (e) => problems.push(`${width}x${height} ${scheme}: ${e.message}`));
      await page.clock.install({ time: new Date(MOMENT) });
      if (scheme === 'light') {
        // The light scheme is asked for on the page's root element, as soon as the page has one.
        await page.addInitScript(() => {
          const set = () => { if (!document.documentElement) return false; document.documentElement.setAttribute('data-scheme', 'light'); return true; };
          if (!set()) new MutationObserver((_, watch) => { if (set()) watch.disconnect(); }).observe(document, { childList: true });
        });
      }
      for (const s of SCREENS) {
        await page.goto(`http://localhost:${PORT}/portfolio-app/?demo=1${s.hash}`);
        await page.reload();   // each screen from a fresh load, so nothing of the one before is left
        await page.locator(`[data-view="${s.view}"]`).waitFor();
        await page.locator('[data-demo]').waitFor();
        if ((await page.evaluate(() => document.documentElement.getAttribute('data-scheme') ?? 'dark')) !== scheme) problems.push(`${width}x${height} ${scheme}: the page is not in the ${scheme} color scheme`);
        await page.evaluate(() => document.fonts.ready);
        if (s.tap) { await page.getByRole('button', { name: s.tap }).click(); await page.getByRole('dialog').waitFor(); }
        await page.screenshot({ path: join(out, `${s.name}-${width}x${height}-${scheme}.png`), caret: 'initial', animations: 'disabled' });
        taken += 1;
        if (flags.has('--full') && width === 393 && !s.tap) {
          const whole = await page.evaluate(() => document.documentElement.scrollHeight);
          await page.setViewportSize({ width, height: Math.max(height, whole) });
          await page.screenshot({ path: join(out, `whole-${s.name}-${scheme}.png`), caret: 'initial', animations: 'disabled' });
          await page.setViewportSize({ width, height });
        }
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(`screenshots: ${taken} pictures in ${out} (${engine.name()}), ${SCREENS.length} screens at ${SIZES.length} sizes in ${SCHEMES.length} color schemes`);
if (others.size) { console.error(`screenshots: a request left the demo, to ${[...others].join(', ')}`); process.exitCode = 1; }
if (problems.length) { console.error(`screenshots: page errors:\n${problems.join('\n')}`); process.exitCode = 1; }
