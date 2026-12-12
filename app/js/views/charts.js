/**
 * The line charts: a short sparkline, the value line with a mark on every purchase, and the projection as a
 * band of outcomes around a middle line. All in the neutral chart colors.
 *
 * @module app/views/charts
 */
import { h, s } from '../dom.js';
import { linePath, bandPaths } from '../chart.js';

const W = 353;   // the width of a screen's content at 393 points; the drawings scale with the screen

/**
 * @param {number[]} values
 * @param {string} label  what the line shows, for a screen reader
 * @returns {SVGElement}
 */
export function sparkline(values, label) {
  const H = 36, p = linePath(values, { width: W, height: H, pad: 5 }), last = p.points[p.points.length - 1];
  return s('svg', { class: 'chart sparkline', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': label },
    p.area && s('path', { class: 'chart-area', d: p.area }),
    p.line && s('path', { class: 'chart-line', d: p.line }),
    last && s('circle', { class: 'chart-end', cx: last.x, cy: last.y, r: 3.5 }));
}

/**
 * @param {{ points: Array<{ date: string, value: number, putIn: number }>, purchases: Array<{ index: number }> }} series
 * @param {string} label
 * @returns {SVGElement}
 */
export function valueLine(series, label) {
  // The value and what was put in share one scale, so the space between the two lines is the gain or the loss.
  const all = series.points.flatMap((x) => [x.value, x.putIn]);
  const box = { width: W, height: 132, pad: 10, min: Math.min(...all), max: Math.max(...all) };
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
