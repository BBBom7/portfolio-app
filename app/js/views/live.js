/**
 * Live prices (B, 16 Dec 2026): TradingView's own free quotes panel, shown inside the app so the day's prices sit beside
 * the orders. The app builds the panel's address from the plan's tickers and reads nothing back from it: every figure the
 * app works out still comes from the stored closes. TradingView sees which tickers are listed, never an amount.
 * London prices in these panels are usually delayed by about 15 minutes; the panel says so itself.
 *
 * @module app/views/live
 */
import { h } from '../dom.js';

/** Where the panel is served from. The page's policy allows frames from this address and no other. */
export const LIVE_HOST = 'https://www.tradingview-widget.com';
const TICKER = /^[A-Z0-9]{1,10}$/;

/**
 * @param {string[]} tickers  the plan's funds, all listed in London
 * @param {{ scheme: 'dark' | 'light', index: boolean }} o  `index` adds the S&P 500 at the end
 * @returns {string | null} the panel's address, or null when there is no fund to show
 */
export function liveUrl(tickers, { scheme, index }) {
  const funds = [...new Set(tickers.filter((t) => TICKER.test(t)))];
  if (!funds.length) return null;
  const symbols = [...funds.map((t) => ({ name: `LSE:${t}`, displayName: t })), ...(index ? [{ name: 'SP:SPX', displayName: 'S&P 500' }] : [])];
  const settings = {
    width: '100%', height: '100%', symbolsGroups: [{ name: 'Funds', originalName: 'Funds', symbols }],
    showSymbolLogo: false, isTransparent: true, colorTheme: scheme, locale: 'en',
  };
  return `${LIVE_HOST}/embed-widget/market-quotes/?locale=en#${encodeURIComponent(JSON.stringify(settings))}`;
}

/**
 * The panel, or null when there is no fund to show.
 * @param {{ tickers: string[], scheme: 'dark' | 'light', index: boolean, id: string }} o
 * @returns {HTMLElement | null}
 */
export function livePanel({ tickers, scheme, index, id }) {
  const src = liveUrl(tickers, { scheme, index });
  if (!src) return null;
  const rows = new Set(tickers).size + (index ? 1 : 0);
  return h('section', { class: 'live-panel', 'data-live': id },
    h('div', { class: 'block-head' }, h('h3', { text: 'Live prices' }), h('span', { class: 'quiet small', text: 'TradingView, may be delayed' })),
    h('iframe', {
      src, title: 'Live prices from TradingView', loading: 'lazy',   // the page's own policy sends no referrer
      sandbox: 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox',
      vars: { '--live-height': `${Math.min(560, 96 + rows * 46)}px` },
    }));
}
