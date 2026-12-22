/**
 * The price lines (B, 18 Dec 2026, draft H): a fund's on its own page, and the S&P 500's on its sheet. Drawn from the
 * closes the app already holds; nothing new is fetched.
 *
 * @module app/views/pricechart
 */
import { h, s, fill } from '../dom.js';
import { priceLine as priceGeometry, pointAt, labelSpot } from '../chart.js';
import { usd, percent, dayShort } from '../format.js';
import { readByTouch } from './charts.js';
import { rangeRows, rangeStats, purchaseMarks } from '../prices.js';
import { fundRanges } from '../figures.js';

/** @import { PriceRow, PriceNow } from '../prices.js' */

/**
 * The top of the S&P 500's sheet (B, 18 Dec 2026, in the look of a fund's page): its price now and its move, its
 * price line over the chosen range with a chip for each range the record is long enough for, and that range's high,
 * low and change by rule 9.
 * @param {object} o
 * @param {string} o.name             how the chart names its subject, for a screen reader
 * @param {PriceRow[]} o.rows         every stored close, oldest first
 * @param {PriceNow | null} o.now
 * @param {string} o.when             when the price now is from, in words
 * @param {string[]} [o.holidays]     the weekdays with no session, for each range's change by rule 9
 * @returns {HTMLElement}
 */
export function marketLead({ name, rows, now, when, holidays = [] }) {
  const ranges = fundRanges(rows, holidays), figures = h('dl', { class: 'trio' });
  /** @param {string} label */
  function show(label) {
    const r = ranges.find((x) => x.name === label), part = r ? rangeRows(rows, r.days) : rows, st = rangeStats(part);
    if (!st) { fill(figures); return; }
    const words = r ? label : 'Record';
    fill(figures,
      h('div', null, h('dt', { text: `${words} high` }), h('dd', { text: usd(st.high) })),
      h('div', null, h('dt', { text: `${words} low` }), h('dd', { text: usd(st.low) })),
      r && h('div', null, h('dt', { text: `${words} change` }), h('dd', { 'data-range-change': '', class: r.change >= 0 ? 'gain' : 'loss', text: percent(r.change) })));
  }
  const start = ranges.some((r) => r.name === '3M') ? '3M' : ranges.at(-1)?.name ?? '';
  show(start);
  return h('div', { class: 'price-lead' },
    now && h('p', { class: 'price-now' },
      h('strong', { 'data-price-now': '', text: usd(now.price) }),
      now.change != null && h('span', { class: now.change >= 0 ? 'move gain' : 'move loss', text: `${percent(now.change)} ${now.source === 'live' ? 'today' : 'on the day'}` }),
      h('span', { class: 'quiet small', text: when })),
    h('div', { class: 'price-chart', 'data-price-chart': '', 'aria-label': name },
      rows.length > 1 ? fundChart({ ticker: name, rows, ranges, range: start, onRange: show }) : h('p', { class: 'quiet small', text: 'Not enough prices yet for a line.' }),
      figures));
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
    high.textContent = `High ${usd(g.high)}`;
    low.textContent = `Low ${usd(g.low)}`;
    cost.hidden = !g.average;
    if (g.average) {
      cost.textContent = costWords;
      cost.style.setProperty('--plate-x', `${g.average.x}px`);
      cost.style.setProperty('--plate-y', `${g.average.y}px`);
    }
    // The latest purchase is named beside its mark, wherever the word stands clear of the line, the average cost, the
    // plates and the dot at the line's end (B, 22 Dec 2026: over the mark alone, the line ran through it).
    const plates = [high, low, cost].filter((p) => !p.hidden).map((p) => ({ left: p.offsetLeft, right: p.offsetLeft + p.offsetWidth, top: p.offsetTop, bottom: p.offsetTop + p.offsetHeight }));
    const name = !named ? null : labelSpot(named, { points: g.points, width, height, levels: g.average ? [g.average.y] : [], plates: [...plates, { left: g.end.x - 9, right: g.end.x + 9, top: g.end.y - 9, bottom: g.end.y + 9 }] });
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
      name && s('text', { class: 'gain-name', 'data-bought': '', x: name.x, y: name.y, 'text-anchor': 'middle', text: 'Bought' }),
      ...(at === null
        ? [s('circle', { class: 'price-end halo', cx: g.end.x, cy: g.end.y, r: 9 }), s('circle', { class: 'price-end', cx: g.end.x, cy: g.end.y, r: 4.5 })]
        : [s('path', { class: 'read-hair', 'data-read-hair': '', d: `M${at.x} 0V${height}` }), s('circle', { class: 'read-dot price-dot', cx: at.x, cy: at.y, r: 5.5 })]));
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
