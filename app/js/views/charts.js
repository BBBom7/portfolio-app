/**
 * The line charts: Today's gain line against the money put in, with its ranges; the value line with a mark on every
 * purchase; and the projection as a band of outcomes around a middle line. The gain line is green above the money
 * put in and red below it; the others are in the neutral chart colors.
 *
 * @module app/views/charts
 */
import { h, s } from '../dom.js';
import { usd, day, dayShort } from '../format.js';
import { linePath, bandPaths, gainLine, gainRanges, GAIN_RANGES } from '../chart.js';
import { figure } from './figure.js';
import { arrow } from './icons.js';

const W = 353;   // the width of a screen's content at 393 points; the drawings scale with the screen
/** The value line is drawn from this many days with a price: fewer would say little, and say it loudly. */
export const VALUE_LINE_DAYS = 5;

/** What a range is called after its move: "+$12.34 in 1 week". */
const RANGE_WORDS = /** @type {Record<string, string>} */ ({ '1W': 'in 1 week', '1M': 'in 1 month', '3M': 'in 3 months' });
const MINUS = '\u2212';

/**
 * The gain line (B, 18 Dec 2026): the value less the money put in, close by close, green above the dashed line of
 * the money put in and red below it, with a chip for each range the record is long enough for. Beside the chips is
 * the range's move, which opens its inputs; over the whole record that move is the overall gain, which the screen
 * already shows, so it is not said again. The line is drawn to the width it is given on the page, and again when
 * that width changes.
 *
 * @param {object} o
 * @param {Array<{ date: string, value: number, putIn: number }>} o.points  the engine's value series
 * @param {string} [o.range]   the range to open on
 * @param {boolean} [o.live]   the last point is the live day, not a close
 * @param {(range: string) => void} [o.onRange]  told the range chosen, so it can be kept
 * @returns {HTMLElement}
 */
export function gainChart({ points, range = 'All', live = false, onRange }) {
  const offered = gainRanges(points.length), last = points[points.length - 1];
  let shown = offered.includes(range) ? range : 'All';
  const drawing = s('svg', { class: 'gain-line', role: 'img' });
  const plot = h('div', { class: 'gain-plot' }, drawing);
  const tag = h('span', { class: 'move-slot', 'data-move': '' });
  const chips = offered.map((name) => h('button', { type: 'button', class: 'chip', 'data-range': name, text: name, onclick: () => { shown = name; onRange?.(name); draw(); } }));

  function draw() {
    const width = plot.clientWidth, height = plot.clientHeight;
    if (!width || !height) return;   // not on the page yet
    const g = gainLine(points, GAIN_RANGES.find(([name]) => name === shown)?.[1] ?? Infinity, { width, height });
    if (!g) return;
    const from = points[g.first];
    drawing.setAttribute('viewBox', `0 0 ${width} ${height}`);
    drawing.setAttribute('data-drawn', shown);
    drawing.setAttribute('data-ends', g.ends);
    drawing.setAttribute('aria-label', `Gain or loss from ${day(from.date)} to ${live ? 'now' : day(last.date)}, against the money put in`);
    drawing.replaceChildren(
      // one shape between the line and the money put in, tinted green above it and red below
      s('defs', null,
        s('clipPath', { id: 'gain-above' }, s('rect', { x: 0, y: -20, width, height: g.zero + 20 })),
        s('clipPath', { id: 'gain-below' }, s('rect', { x: 0, y: g.zero, width, height: height - g.zero + 20 }))),
      s('path', { class: 'gain-area up', d: g.shape, 'clip-path': 'url(#gain-above)' }),
      s('path', { class: 'gain-area down', d: g.shape, 'clip-path': 'url(#gain-below)' }),
      s('path', { class: 'gain-zero', d: `M0 ${g.zero}H${width}` }),
      s('text', { class: 'gain-name', x: g.label.x, y: g.label.y, 'text-anchor': 'middle', text: 'Put in' }),
      s('path', { class: 'gain-stroke up', d: g.line, 'clip-path': 'url(#gain-above)' }),
      s('path', { class: 'gain-stroke down', d: g.line, 'clip-path': 'url(#gain-below)' }),
      s('circle', { class: 'gain-end halo', cx: g.end.x, cy: g.end.y, r: 9 }),
      s('circle', { class: 'gain-end', cx: g.end.x, cy: g.end.y, r: 4.5 }));
    for (const c of chips) c.setAttribute('aria-pressed', String(c.dataset.range === shown));
    if (g.whole) { tag.replaceChildren(); return; }
    const none = Math.abs(g.move) < 0.005, words = none ? usd(0) : `${g.move < 0 ? MINUS : '+'}${usd(Math.abs(g.move))}`, paid = last.putIn - from.putIn;
    tag.replaceChildren(figure([!none && arrow(g.move < 0 ? 'down' : 'up'), `${words} ${RANGE_WORDS[shown]}`], () => ({
      title: `Move ${RANGE_WORDS[shown]}`,
      inputs: [
        [live ? 'Value now' : `Value on ${day(last.date)}`, usd(last.value)], [`Value on ${day(from.date)}`, usd(from.value)],
        ['Paid in since then', usd(paid)], ['Move', words],
      ],
      note: `The change in value since the ${dayShort(from.date)} close, less what was paid in for purchases since then.`,
      rule: 'moves',
    }), { id: 'move-range', class: `move-tag ${none ? '' : g.move < 0 ? 'loss' : 'gain'}` }));
  }

  // Drawn once it is on the page and has a width, and again when the phone is turned.
  new ResizeObserver(() => draw()).observe(plot);
  return h('div', { class: 'gain-chart', 'data-gain-chart': '' }, plot, offered.length > 0 && h('div', { class: 'chart-foot' }, chips, tag));
}

/**
 * The value line's box. The value and what was put in share one scale, so the space between the two lines is the
 * gain or the loss. A small gap is drawn small: the scale spans at least a tenth of the largest value, so a loss of
 * a few dollars does not fill the drawing.
 * @param {Array<{ value: number, putIn: number }>} points
 * @returns {{ width: number, height: number, pad: number, min: number, max: number }}
 */
export function valueBox(points) {
  const all = points.flatMap((x) => [x.value, x.putIn]);
  const lo = Math.min(...all), hi = Math.max(...all), span = Math.max(hi - lo, hi * 0.1), mid = (hi + lo) / 2;
  return { width: W, height: 132, pad: 10, min: mid - span / 2, max: mid + span / 2 };
}

/**
 * @param {{ points: Array<{ date: string, value: number, putIn: number }>, purchases: Array<{ index: number }> }} series
 * @param {string} label
 * @returns {SVGElement}
 */
export function valueLine(series, label) {
  const box = valueBox(series.points);
  const H = box.height, p = linePath(series.points.map((x) => x.value), box), paid = linePath(series.points.map((x) => x.putIn), box);
  const last = p.points[p.points.length - 1];
  return s('svg', { class: 'chart value-line', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label },
    p.area && s('path', { class: 'chart-area', d: p.area }),
    paid.line && s('path', { class: 'chart-put-in', d: paid.line }),
    p.line && s('path', { class: 'chart-line', d: p.line }),
    series.purchases.map((b) => p.points[b.index] && s('circle', { class: 'chart-dot', 'data-purchase-dot': '', cx: p.points[b.index].x, cy: p.points[b.index].y, r: 3.25 })),
    last && s('circle', { class: 'chart-end', cx: last.x, cy: last.y, r: 3.5 }));
}

/**
 * @param {Array<{ low: number, mid: number, high: number, put_in: number }>} rows  one for each year, the start first
 * @param {string} label
 * @returns {SVGElement}
 */
export function projectionBand(rows, label) {
  const H = 150, b = bandPaths(rows, { width: W, height: H, pad: 8 });
  return s('svg', { class: 'chart projection', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label },
    b.band && s('path', { class: 'chart-band', d: b.band }),
    b.putIn && s('path', { class: 'chart-put-in', d: b.putIn }),
    b.mid && s('path', { class: 'chart-line', d: b.mid }));
}

/**
 * The two ends of a chart's time axis, under it.
 * @param {string} from
 * @param {string} to
 */
export const chartSpan = (from, to) => h('p', { class: 'chart-span quiet' }, h('span', { text: from }), h('span', { text: to }));
