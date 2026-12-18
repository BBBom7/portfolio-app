/**
 * The live prices block on Today (B, 16 Dec 2026): each fund's price from the owner's Google Sheet beside its last stored
 * close, with the time it traded. Nothing here changes a figure the engine works out.
 *
 * @module app/views/live
 */
import { h } from '../dom.js';
import { usd, percent } from '../format.js';
import { liveTime } from '../live.js';
import { fundId } from './tile.js';

/** @import { LivePrice } from '../live.js' */

/**
 * @param {object} o
 * @param {Array<{ ticker: string, label?: string }>} o.plan
 * @param {Record<string, LivePrice>} o.prices
 * @param {string | null} o.error           why the last read gave no prices: said in place of the rows, or under the
 *   last good ones
 * @param {(ticker: string) => number | null} o.close  a fund's last stored close
 * @param {Date | number} o.now             the moment, for each price's time on the phone's clock
 * @param {(ticker: string, size?: number) => Node | null} o.tile
 * @returns {HTMLElement}
 */
export function liveBlock({ plan, prices, error, close, now, tile }) {
  const rows = plan.filter((p) => prices[p.ticker]).map((p) => {
    const q = prices[p.ticker], last = close(p.ticker);
    return h('li', { class: 'live-row', 'data-live-row': p.ticker },
      fundId(tile(p.ticker, 28), p.ticker),
      h('span', { class: 'live-price', text: usd(q.price) }),
      last ? h('span', { class: q.price >= last ? 'live-change gain' : 'live-change loss', text: percent((q.price / last - 1) * 100) }) : h('span'),
      h('span', { class: 'quiet small', text: liveTime(q.at, now) }));
  });
  const spx = prices.SPX;
  return h('section', { class: 'card live-block', 'data-live': 'today', 'aria-label': 'Live prices' },
    h('div', { class: 'block-head' }, h('h3', { text: 'Live prices' })),
    rows.length ? h('ul', { class: 'live-rows' }, rows,
      spx && h('li', { class: 'live-row', 'data-live-row': 'SPX' }, h('strong', { text: 'S&P 500' }), h('span', { class: 'live-price', text: usd(spx.price) }), h('span'), h('span', { class: 'quiet small', text: liveTime(spx.at, now) })))
      : h('p', { class: 'quiet small', text: error ?? 'Reading the live prices.' }),
    rows.length > 0 && error && h('p', { class: 'quiet small', 'data-live-error': '', text: error }),
    h('p', { class: 'quiet small', text: 'Your Google Sheets prices, delayed up to 20 minutes. Orders use the last close until you choose a live price.' }));
}
