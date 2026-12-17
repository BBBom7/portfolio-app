/**
 * A price chart behind a fund or the S&P 500 (B, 16 Dec 2026): its price now, a line of its closes over one month,
 * three months or a year, the purchases marked on it, and a dashed line at the average cost. Drawn from the closes
 * the app already holds; nothing new is fetched.
 *
 * @module app/views/pricechart
 */
import { h, s, fill } from '../dom.js';
import { linePath } from '../chart.js';
import { usd, percent, dayShort } from '../format.js';
import { chartSpan } from './charts.js';
import { RANGES, rangeRows, rangeStats, rangeChange, purchaseMarks } from '../prices.js';

/** @import { PriceRow, PriceNow } from '../prices.js' */

const W = 353, H = 150, PAD = 10;

/**
 * @param {PriceRow[]} rows
 * @param {{ marks: Array<{ index: number }>, average: number | null }} o
 * @param {string} label
 * @returns {SVGElement}
 */
export function priceLine(rows, { marks, average }, label) {
  const closes = rows.map((r) => r[2]);
  const scale = average ? [...closes, average] : closes;
  const box = { width: W, height: H, pad: PAD, min: Math.min(...scale), max: Math.max(...scale) };
  const p = linePath(closes, box), last = p.points[p.points.length - 1];
  const y = average && box.max > box.min ? H - PAD - ((average - box.min) / (box.max - box.min)) * (H - 2 * PAD) : null;
  return s('svg', { class: 'chart price-line', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label },
    p.area && s('path', { class: 'chart-area', d: p.area }),
    y != null && s('line', { class: 'chart-put-in', 'data-average-cost': '', x1: 0, x2: W, y1: y.toFixed(2), y2: y.toFixed(2) }),
    p.line && s('path', { class: 'chart-line', d: p.line }),
    marks.map((m) => p.points[m.index] && s('circle', { class: 'chart-dot', 'data-purchase-dot': '', cx: p.points[m.index].x, cy: p.points[m.index].y, r: 3.25 })),
    last && s('circle', { class: 'chart-end', cx: last.x, cy: last.y, r: 3.5 }));
}

/**
 * The top of a price sheet: the price now, the range buttons, the chart and the range's figures.
 * @param {object} o
 * @param {string} o.name             how the chart names its subject, for a screen reader
 * @param {PriceRow[]} o.rows         every stored close, oldest first
 * @param {PriceNow | null} o.now
 * @param {string} o.when             when the price now is from, in words
 * @param {Array<{ ticker: string, date?: unknown, price?: unknown }>} [o.buys]
 * @param {string} [o.ticker]         whose purchases to mark
 * @param {number | null} [o.average] the average cost, drawn as a dashed line
 * @param {string[]} [o.holidays]     the weekdays with no session, for each range's change by rule 9
 * @returns {HTMLElement}
 */
export function priceLead({ name, rows, now, when, buys = [], ticker = '', average = null, holidays = [] }) {
  const area = h('div', { class: 'price-chart-area' });
  /** @type {HTMLButtonElement[]} */
  const buttons = [];
  /** @param {string} label @param {number} days @param {number} reading */
  function draw(label, days, reading) {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.textContent === label));
    const part = rangeRows(rows, days), st = rangeStats(part);
    if (!st || part.length < 2) { fill(area, h('p', { class: 'quiet small', text: 'Not enough prices yet for this range.' })); return; }
    const marks = purchaseMarks(part, buys, ticker), change = rangeChange(rows, reading, holidays);
    fill(area,
      priceLine(part, { marks, average }, `${name}, ${label}: from ${usd(part[0][2])} on ${dayShort(st.from)} to ${usd(/** @type {PriceRow} */ (part.at(-1))[2])} on ${dayShort(st.to)}, high ${usd(st.high)}, low ${usd(st.low)}`),
      chartSpan(dayShort(st.from), dayShort(st.to)),
      h('dl', { class: 'trio' },
        h('div', null, h('dt', { text: `${label} high` }), h('dd', { text: usd(st.high) })),
        h('div', null, h('dt', { text: `${label} low` }), h('dd', { text: usd(st.low) })),
        change != null && h('div', null, h('dt', { text: `${label} change` }), h('dd', { 'data-range-change': '', class: change >= 0 ? 'gain' : 'loss', text: percent(change) }))),
      (marks.length > 0 || average) && h('p', { class: 'quiet small', text: [marks.length > 0 && 'A mark for each purchase.', average && `The dashed line is your average cost, ${usd(average)}.`].filter(Boolean).join(' ') }));
  }
  for (const [label, days, reading] of RANGES) {
    buttons.push(/** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: 'range', 'aria-pressed': 'false', text: label, onclick: () => draw(label, days, reading) })));
  }
  draw('3M', 92, 90);
  return h('div', { class: 'price-lead' },
    now && h('p', { class: 'price-now' },
      h('strong', { 'data-price-now': '', text: usd(now.price) }),
      now.change != null && h('span', { class: now.change >= 0 ? 'move gain' : 'move loss', text: `${percent(now.change)} ${now.source === 'live' ? 'today' : 'on the day'}` }),
      h('span', { class: 'quiet small', text: when })),
    h('div', { class: 'price-chart', 'data-price-chart': '' },
      h('div', { class: 'ranges', role: 'group', 'aria-label': 'Range' }, buttons),
      area));
}
