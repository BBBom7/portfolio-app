// The live price panel: TradingView's own free quotes panel, shown inside the app (B, 16 Dec 2026). The app reads
// nothing from it; it only builds the panel's address. Made-up tickers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIVE_HOST, liveUrl } from '../js/views/live.js';

const settings = (/** @type {string | null} */ url) => JSON.parse(decodeURIComponent(new URL(String(url)).hash.slice(1)));

test('the panel lists each fund on the London exchange, then the S&P 500, under the fund\'s own ticker', () => {
  const url = liveUrl(['DEMA', 'DEMB'], { scheme: 'dark', index: true });
  assert.ok(String(url).startsWith(`${LIVE_HOST}/embed-widget/market-quotes/`));
  const s = settings(url);
  assert.deepEqual(s.symbolsGroups, [{ name: 'Funds', originalName: 'Funds', symbols: [
    { name: 'LSE:DEMA', displayName: 'DEMA' }, { name: 'LSE:DEMB', displayName: 'DEMB' }, { name: 'SP:SPX', displayName: 'S&P 500' },
  ] }]);
  assert.equal(s.colorTheme, 'dark');
  assert.equal(s.isTransparent, true);
  assert.equal(s.showSymbolLogo, false);
});

test('without the index, and in the light scheme, the panel follows', () => {
  const s = settings(liveUrl(['DEMA'], { scheme: 'light', index: false }));
  assert.deepEqual(s.symbolsGroups[0].symbols, [{ name: 'LSE:DEMA', displayName: 'DEMA' }]);
  assert.equal(s.colorTheme, 'light');
});

test('only plain tickers reach the address, each once, and nothing but tickers: no amount, no share count, no name', () => {
  const url = liveUrl(['DEMA', 'DEMA', 'bad ticker', '../x', 'DEMB'], { scheme: 'dark', index: false });
  assert.deepEqual(settings(url).symbolsGroups[0].symbols.map((/** @type {any} */ x) => x.name), ['LSE:DEMA', 'LSE:DEMB']);
  assert.doesNotMatch(decodeURIComponent(String(url)), /\$|shares|value/i);
  assert.equal(liveUrl([], { scheme: 'dark', index: false }), null, 'no fund, no panel');
});

test('the page allows frames from TradingView\'s panel address and from nowhere else', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1] ?? '';
  assert.match(csp, new RegExp(`frame-src ${LIVE_HOST.replace(/[.]/g, '\\.')};`));
  assert.equal((csp.match(/https:\/\//g) ?? []).length, 2, 'one more host than GitHub, and only one');
});
