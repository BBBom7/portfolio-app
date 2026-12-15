/**
 * The geometry behind the charts: where a gauge's fill and ticks sit, how a line is scaled into its box. It
 * draws nothing and decides nothing: every figure it places comes from the engine's result or the stored prices.
 *
 * @module app/chart
 */

/** @import { Dip, ProjectionRow } from '../../engine/types.js' */

/** @param {number} n */
const tenth = (n) => Math.round(n * 10) / 10;
/** @param {number} n */
const hundredth = (n) => Math.round(n * 100) / 100;
/** @param {number} n @param {number} lo @param {number} hi */
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** The three dip levels, as the steps of the gauge name them. */
const STEP_NAMES = ['Good', 'Very good', 'Exceptional'];

/**
 * A dip gauge: three steps, one for each level, each with the drop it starts at. A level set by the
 * three-month drop is shown against the three-month thresholds, which are 1.5 times as far. The steps reached
 * are the engine's level, read as it is: nothing here compares the drop with a threshold again.
 *
 * @param {Pick<Dip, 't1' | 't2' | 't3' | 'set_by' | 'level'>} dip
 * @returns {{ thresholds: number[], period: '1 month' | '3 months', steps: Array<{ name: string, from: number, reached: boolean, current: boolean }>, next: { name: string, at: number } | null }}
 *   `current` marks the deepest step reached; `next` is the level after it, or null at the deepest
 */
export function gauge(dip) {
  const k = dip.set_by === '3m' ? 1.5 : 1;
  const thresholds = [dip.t1, dip.t2, dip.t3].map((t) => t * k);
  const level = clamp(Math.trunc(Number(dip.level)) || 0, 0, 3);
  return {
    thresholds,
    period: dip.set_by === '3m' ? '3 months' : '1 month',
    steps: thresholds.map((from, i) => ({ name: STEP_NAMES[i], from, reached: i < level, current: i === level - 1 })),
    next: level < 3 ? { name: STEP_NAMES[level], at: thresholds[level] } : null,
  };
}

/**
 * A weight against its target, as shares of a bar in percent. `scale` is the weight the full bar stands for,
 * the same for every bar in a list so that they can be compared.
 *
 * @param {{ weight: number, target: number }} row
 * @param {number} scale
 * @returns {{ fill: number, mark: number }}
 */
export function targetBar(row, scale) {
  if (!(scale > 0)) return { fill: 0, mark: 0 };
  return { fill: tenth(clamp((row.weight / scale) * 100, 0, 100)), mark: tenth(clamp((row.target / scale) * 100, 0, 100)) };
}

/**
 * Values as a line across a box: the lowest on the bottom edge, the highest on the top, `pad` kept clear above
 * and below. `area` is the same line closed along the bottom, for a quiet fill under it.
 *
 * @param {number[]} values
 * @param {{ width: number, height: number, pad?: number, min?: number, max?: number }} box
 * @returns {{ points: Array<{ x: number, y: number }>, line: string, area: string }}
 */
export function linePath(values, { width, height, pad = 2, min, max }) {
  if (values.length === 0) return { points: [], line: '', area: '' };
  const lo = min ?? Math.min(...values), hi = max ?? Math.max(...values);
  const points = values.map((v, i) => ({
    x: hundredth(values.length === 1 ? width / 2 : (i / (values.length - 1)) * width),
    y: hundredth(hi === lo ? height / 2 : height - pad - ((v - lo) / (hi - lo)) * (height - 2 * pad)),
  }));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('');
  const last = points[points.length - 1];
  return { points, line, area: `${line}L${last.x} ${height}L${points[0].x} ${height}Z` };
}

/**
 * The projection as a band: the low and high outcomes as one closed shape, with the middle outcome and the
 * money put in as lines, all on one scale from zero to the highest outcome.
 *
 * @param {Array<Pick<ProjectionRow, 'low' | 'mid' | 'high' | 'put_in'>>} rows
 * @param {{ width: number, height: number, pad?: number }} box
 * @returns {{ max: number, band: string, mid: string, putIn: string }}
 */
export function bandPaths(rows, { width, height, pad = 2 }) {
  if (rows.length === 0) return { max: 0, band: '', mid: '', putIn: '' };
  const max = Math.max(...rows.map((r) => r.high));
  const box = { width, height, pad, min: 0, max: max > 0 ? max : 1 };
  const high = linePath(rows.map((r) => r.high), box), low = linePath(rows.map((r) => r.low), box);
  const back = [...low.points].reverse().map((p) => `L${p.x} ${p.y}`).join('');
  return { max, band: `${high.line}${back}Z`, mid: linePath(rows.map((r) => r.mid), box).line, putIn: linePath(rows.map((r) => r.put_in), box).line };
}
