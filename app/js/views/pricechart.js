/**
 * A price chart behind a fund or the S&P 500 (B, 16 Dec 2026): its price now, a line of its closes over one month,
 * three months or a year, the purchases marked on it, and a dashed line at the average cost. Drawn from the closes
 * the app already holds; nothing new is fetched.
 *
 * @module app/views/pricechart
 */
import { h, s, fill } from '../dom.js';
import { linePath, priceLine as priceGeometry, pointAt } from '../chart.js';
import { usd, percent, dayShort, daySpan } from '../format.js';
import { chartSpan, readByTouch } from './charts.js';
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
      chartSpan(...daySpan(st.from, st.to)),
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

/**
 * The price line on a fund's own page (B, 18 Dec 2026, draft H): the closes over the chosen range, green over a rise
 * and red over a fall, with the range's high and low on plates, each purchase in the range as a hollow mark (the
 * latest named "Bought"), and the average cost as a dashed line with its plate when it falls inside the picture.
 * It is read by touch: a finger on it moves a hairline to a day, and `onRead` is told that day's row. A chip for each
 * range the record is long enough for; with none, the whole record is drawn.
 *
 * @param {object} o
 * @param {string} o.ticker
 * @param {PriceRow[]} o.rows   every stored close, oldest first, with the live price as a last row when it counts
 * @param {Array<{ name: string, days: number }>} o.ranges  the ranges offered, the shortest first
 * @param {string} [o.range]    the range to open on
 * @param {Array<{ ticker: string, date?: unknown, price?: unknown }>} [o.buys]
 * @param {number | null} [o.average]  the average cost, with fees
 * @param {(row: PriceRow | null) => void} [o.onRead]  told the day under a finger, and null when the finger lifts
 * @param {(range: string) => void} [o.onRange]
 * @returns {HTMLElement}
 */
export function fundChart({ ticker, rows, ranges, range = '3M', buys = [], average = null, onRead, onRange }) {
  let shown = ranges.some((r) => r.name === range) ? range : ranges.at(-1)?.name ?? '';
  let held = /** @type {number | null} */ (null);
  const drawing = s('svg', { class: 'price-line', role: 'img' });
  const high = h('span', { class: 'plate plate-high', 'data-plate': 'high' }), low = h('span', { class: 'plate plate-low', 'data-plate': 'low' });
  const cost = h('span', { class: 'plate plate-average', 'data-plate': 'average', hidden: true });
  const plot = h('div', { class: 'price-plot', 'data-plot': 'price' }, drawing, cost, high, low);
  const chips = ranges.map((r) => h('button', { type: 'button', class: 'chip', 'data-range': r.name, text: r.name, onclick: () => { shown = r.name; held = null; onRange?.(r.name); draw(); } }));
  const part = () => { const r = ranges.find((x) => x.name === shown); return r ? rangeRows(rows, r.days) : rows; };
  const costWords = average == null ? '' : `Average cost ${usd(average)}`;

  function draw() {
    const width = plot.clientWidth, height = plot.clientHeight, shownRows = part();
    if (!width || !height || shownRows.length === 0) return;   // not on the page yet
    const g = priceGeometry(shownRows.map((r) => r[2]), { width, height, average, plate: costWords.length * 6.7 + 18 });
    if (!g) return;
    const first = shownRows[0], last = /** @type {PriceRow} */ (shownRows.at(-1));
    const marks = purchaseMarks(shownRows, buys, ticker).map((m) => g.points[m.index]), named = marks.at(-1);
    // The latest purchase is named over its mark; near the right edge, where the plates and the line's end are, beside it.
    const name = !named ? null : named.x > width - 110 ? { x: named.x - 10, y: named.y + 4, anchor: 'end' } : { x: Math.min(Math.max(named.x, 30), width - 44), y: named.y < 26 ? named.y + 22 : named.y - 12, anchor: 'middle' };
    const at = held === null ? null : g.points[Math.min(held, g.points.length - 1)];
    drawing.setAttribute('viewBox', `0 0 ${width} ${height}`);
    drawing.setAttribute('data-drawn', shown);
    drawing.setAttribute('data-rises', g.rises ? 'yes' : 'no');
    drawing.setAttribute('aria-label', `${ticker}, ${shown || 'the whole record'}: from ${usd(first[2])} on ${dayShort(first[0])} to ${usd(last[2])} on ${dayShort(last[0])}, high ${usd(g.high)}, low ${usd(g.low)}${marks.length ? `, with a mark on each of ${marks.length} ${marks.length === 1 ? 'purchase' : 'purchases'}` : ''}`);
    fill(drawing,
      s('defs', null, s('linearGradient', { id: 'price-fade', x1: 0, y1: 0, x2: 0, y2: 1 },
        s('stop', { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': 0.24 }), s('stop', { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0 }))),
      s('path', { class: 'price-area', d: g.area, fill: 'url(#price-fade)' }),
      g.average && s('path', { class: 'gain-zero', 'data-average-cost': '', d: `M0 ${g.average.y}H${width}` }),
      s('path', { class: 'price-stroke', d: g.line }),
      marks.map((m) => s('circle', { class: 'price-mark', 'data-purchase-dot': '', cx: m.x, cy: m.y, r: 4 })),
      name && s('text', { class: 'gain-name', 'data-bought': '', x: name.x, y: name.y, 'text-anchor': name.anchor, text: 'Bought' }),
      ...(at === null
        ? [s('circle', { class: 'price-end halo', cx: g.end.x, cy: g.end.y, r: 9 }), s('circle', { class: 'price-end', cx: g.end.x, cy: g.end.y, r: 4.5 })]
        : [s('path', { class: 'read-hair', 'data-read-hair': '', d: `M${at.x} 0V${height}` }), s('circle', { class: 'read-dot price-dot', cx: at.x, cy: at.y, r: 5.5 })]));
    high.textContent = `High ${usd(g.high)}`;
    low.textContent = `Low ${usd(g.low)}`;
    cost.hidden = !g.average;
    if (g.average) {
      cost.textContent = costWords;
      cost.style.setProperty('--plate-x', `${g.average.x}px`);
      cost.style.setProperty('--plate-y', `${g.average.y}px`);
    }
    for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.range === shown));
  }

  readByTouch(plot, (x, width) => {
    const shownRows = part(), at = pointAt(x, shownRows.length, { width });
    if (at < 0 || at === held) return;
    held = at;
    draw();
    onRead?.(shownRows[at]);
  }, () => { held = null; draw(); onRead?.(null); });

  new ResizeObserver(() => draw()).observe(plot);
  return h('div', { class: 'gain-chart price-chart-full', 'data-fund-chart': '' }, plot, chips.length > 1 && h('div', { class: 'chart-foot' }, chips));
}
