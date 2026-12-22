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

/**
 * The year a finger or a tap chooses on the projection's picture (B, 18 Dec 2026, draft G): the years spread evenly
 * from year 0 at the left edge to the last year at the right one, and the nearest is taken. Off either end it is that
 * end.
 *
 * @param {number} x      the finger's place, in pixels from the picture's left edge
 * @param {number} width  the picture's width
 * @param {number} years  the last year drawn
 * @returns {number} a whole year from 0 to `years`
 */
export function yearAt(x, width, years) {
  if (!(width > 0) || !(years > 0)) return Math.max(0, years);
  return Math.round(clamp(x / width, 0, 1) * years);
}

/**
 * Where a year's middle outcome sits on the projection's picture, on the scale `bandPaths` draws it with.
 *
 * @param {Array<Pick<ProjectionRow, 'high' | 'mid'>>} rows  year 0 first
 * @param {number} year
 * @param {{ width: number, height: number, pad?: number }} box
 * @returns {{ x: number, y: number } | null}
 */
export function bandPoint(rows, year, { width, height, pad = 2 }) {
  const row = rows[year];
  if (!row) return null;
  const max = Math.max(...rows.map((r) => r.high)), top = max > 0 ? max : 1;
  return { x: hundredth(rows.length === 1 ? width / 2 : (year / (rows.length - 1)) * width), y: hundredth(height - pad - (row.mid / top) * (height - 2 * pad)) };
}

/**
 * A smooth line through points that never overshoots a step between two of them (a monotone cubic), so a flat
 * stretch stays flat and a peak is never drawn higher than its own close.
 *
 * @param {Array<{ x: number, y: number }>} p  left to right
 * @returns {string} the path
 */
export function smoothPath(p) {
  const n = p.length;
  if (n < 3) return p.map((q, i) => `${i ? 'L' : 'M'}${q.x} ${q.y}`).join('');
  /** @type {number[]} */
  const dx = [], slope = [];
  for (let i = 0; i < n - 1; i++) { dx.push(p[i + 1].x - p[i].x); slope.push((p[i + 1].y - p[i].y) / dx[i]); }
  const t = [slope[0]];
  for (let i = 1; i < n - 1; i++) t.push(slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2);
  t.push(slope[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / slope[i], b = t[i + 1] / slope[i], sum = a * a + b * b;
    if (sum > 9) { const k = 3 / Math.sqrt(sum); t[i] = k * a * slope[i]; t[i + 1] = k * b * slope[i]; }
  }
  let d = `M${p[0].x} ${p[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const third = dx[i] / 3;
    d += `C${hundredth(p[i].x + third)} ${hundredth(p[i].y + t[i] * third)} ${hundredth(p[i + 1].x - third)} ${hundredth(p[i + 1].y - t[i + 1] * third)} ${p[i + 1].x} ${p[i + 1].y}`;
  }
  return d;
}

/** The gain line's ranges: how many closes each counts back from the last one. The last is the whole record. */
export const GAIN_RANGES = /** @type {Array<[string, number]>} */ ([['1W', 5], ['1M', 22], ['3M', 66], ['All', Infinity]]);

/**
 * Up to a month of closes, the gain line is drawn straight from close to close with a dot on each (B, 18 Dec 2026): a
 * curve through a few closes draws moves between them that never happened. Longer, it is a smooth line without dots.
 */
export const DOTS_UNTIL = 23;

/**
 * The ranges to offer for a record of `days` closes. None until the record is longer than a month (B, 18 Dec 2026):
 * before that, a week and the whole record are nearly the same days. Then a range as long as the record, or longer,
 * is not offered: "All" is that range.
 *
 * @param {number} days
 * @returns {string[]}
 */
export function gainRanges(days) {
  if (days <= DOTS_UNTIL) return [];
  const fit = GAIN_RANGES.filter(([, back]) => back === Infinity || back < days - 1).map(([name]) => name);
  return fit.length > 1 ? fit : [];
}

/**
 * The gain line (B, 18 Dec 2026): the value less the money put in, close by close, against a level line at nothing
 * gained. Above that line is a gain, below it a loss. The whole record starts from nothing held, so its move is the
 * overall gain; a shorter range starts on the close `back` closes before the last, and its move is rule 12's own: the
 * change in value less what was paid in since that close. Nothing here is a new figure: each is a difference of two
 * the engine's value series already holds.
 *
 * @param {Array<{ value: number, putIn: number }>} series  the engine's value series, oldest first
 * @param {number} back  closes to count back from the last; Infinity for the whole record
 * @param {{ width: number, height: number, top?: number, bottom?: number, right?: number }} box  `right` is kept
 *   clear for the dot at the line's end
 * @returns {{ whole: boolean, first: number, move: number, points: Array<{ x: number, y: number }>, line: string, dotted: boolean, zero: number, end: { x: number, y: number }, ends: 'gain' | 'loss', label: { x: number, y: number } } | null}
 *   `first`: the place in the series of the close the range starts on; `dotted`: the range has a month of closes or
 *   fewer, so the line is straight from close to close and each close has a dot; `zero`: the level line's height;
 *   `label`: where the level line is named, at its start, on the side the line is not, or wherever the line leaves room
 */
export function gainLine(series, back, { width, height, top = 14, bottom = 14, right = 18 }) {
  if (series.length === 0) return null;
  const whole = !(back + 1 < series.length);
  const rows = whole ? [{ value: 0, putIn: 0 }, ...series] : series.slice(-(back + 1));
  const start = rows[0], last = rows[rows.length - 1];
  const gains = rows.map((r) => r.value - r.putIn);
  const lo = Math.min(0, ...gains), hi = Math.max(0, ...gains);
  /** @param {number} v */
  const yOf = (v) => hundredth(hi === lo ? height / 2 : height - bottom - ((v - lo) / (hi - lo)) * (height - top - bottom));
  const points = gains.map((v, i) => ({ x: hundredth((i / (rows.length - 1)) * (width - right)), y: yOf(v) }));
  // the whole record's first point is no close: nothing held yet
  const dotted = rows.length - (whole ? 1 : 0) <= DOTS_UNTIL;
  const line = dotted ? points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('') : smoothPath(points);
  const end = points[points.length - 1], zero = yOf(0);
  const far = gains.reduce((best, v, i) => (Math.abs(v) > Math.abs(gains[best]) ? i : best), 0);
  return {
    whole, first: whole ? 0 : series.length - rows.length,
    move: (last.value - start.value) - (last.putIn - start.putIn),
    points, line, dotted, zero, end,
    ends: gains[gains.length - 1] < 0 ? 'loss' : 'gain',
    label: levelName(points, zero, { under: gains[far] > 0, end: end.x }),
  };
}

/** The word over and under the height it stands on. */
const RISE = 10, FALL = 3;
/**
 * A line as points no further apart than the eye can slip a word between.
 * @param {Array<{ x: number, y: number }>} points
 */
const along = (points) => points.flatMap((p, i) => {
  const q = points[i + 1];
  if (!q) return [p];
  const n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 2));
  return Array.from({ length: n }, (_, k) => ({ x: p.x + (q.x - p.x) * k / n, y: p.y + (q.y - p.y) * k / n }));
});
/**
 * How far a point is from a box.
 * @param {{ left: number, right: number, top: number, bottom: number }} b @param {{ x: number, y: number }} p
 */
const off = (b, p) => Math.hypot(Math.max(b.left - p.x, 0, p.x - b.right), Math.max(b.top - p.y, 0, p.y - b.bottom));

/**
 * Where the level line is named: at its start, on the side the line mostly is not. When the line runs through that
 * place (B, 22 Dec 2026), on the other side, or further along the level line; when nowhere is clear, at its start.
 * @param {Array<{ x: number, y: number }>} points
 * @param {number} zero
 * @param {{ under: boolean, end: number, word?: number, clear?: number }} o
 * @returns {{ x: number, y: number }}
 */
function levelName(points, zero, { under, end, word = 34, clear = 2.5 }) {
  const line = along(points), sides = under ? [zero + 13, zero - 7] : [zero - 7, zero + 13];
  for (let x = 0; x === 0 || x + word <= end; x += 12) for (const y of sides) {
    if (line.every((p) => off({ left: x, right: x + word, top: y - RISE, bottom: y + FALL }, p) >= clear)) return { x, y };
  }
  return { x: 0, y: sides[0] };
}

/**
 * "Gain by fund" as columns (B, 18 Dec 2026): one for each fund, up for a gain and down for a loss, from the best to
 * the worst. The tallest gain and the deepest loss share `room`, so every column is to one scale; `label` is the
 * room kept at a column's free end for its amount. Funds with the same amount keep the order they came in.
 *
 * @template {{ amount: number }} T
 * @param {T[]} rows
 * @param {{ room?: number, label?: number }} [o]
 * @returns {{ up: number, down: number, top: number, deep: number, cols: Array<T & { way: 'up' | 'down', height: number }> }}
 *   `up` and `down`: the height above and below the line the columns stand on, labels included; `top` and `deep`:
 *   the largest gain and the largest loss
 */
export function columns(rows, { room = 96, label = 22 } = {}) {
  const ranked = [...rows].sort((a, b) => b.amount - a.amount);
  const top = Math.max(0, ...ranked.map((r) => r.amount)), deep = Math.max(0, ...ranked.map((r) => -r.amount)), span = top + deep || 1;
  return {
    up: tenth((top / span) * room + label), down: deep > 0 ? tenth((deep / span) * room + label) : 0, top, deep,
    cols: ranked.map((r) => ({ ...r, way: /** @type {'up' | 'down'} */ (r.amount < 0 ? 'down' : 'up'), height: tenth((Math.abs(r.amount) / span) * room) })),
  };
}

/** With more funds than this, the columns show the best three and the worst three. */
const COLUMNS_MOST = 6;

/**
 * The rows the columns show (B, 22 Dec 2026): every fund while they fit the screen, and once there are more than six
 * the best three and the worst three, so the largest loss is never off the edge.
 *
 * @template {{ amount: number }} T
 * @param {T[]} rows
 * @returns {{ cut: boolean, rows: T[] }} best first; `cut`: some are left out
 */
export function bestAndWorst(rows) {
  const ranked = [...rows].sort((a, b) => b.amount - a.amount), half = COLUMNS_MOST / 2;
  return ranked.length > COLUMNS_MOST ? { cut: true, rows: [...ranked.slice(0, half), ...ranked.slice(-half)] } : { cut: false, rows: ranked };
}

/**
 * Where a mark on a line is named (B, 22 Dec 2026): over it, or under it, or further out, wherever the word first stands
 * clear of the line, of any level line and of the plates; when nowhere is clear, wherever it is clearest. The place is
 * the middle of the word and the height it stands on.
 *
 * @param {{ x: number, y: number }} mark
 * @param {{ points: Array<{ x: number, y: number }>, width: number, height: number, levels?: number[], plates?: Array<{ left: number, right: number, top: number, bottom: number }>, word?: number, clear?: number }} o
 *   `word`: the word's width; `clear`: the room it keeps; it stays 10 points in from the picture's sides, which are its card's
 * @returns {{ x: number, y: number }}
 */
export function labelSpot(mark, { points, width, height, levels = [], plates = [], word = 42, clear = 6 }) {
  const line = along(points);
  /** @param {{ x: number, y: number }} spot */
  const room = (spot) => {
    const b = { left: spot.x - word / 2, right: spot.x + word / 2, top: spot.y - RISE, bottom: spot.y + FALL };
    return Math.min(
      ...line.map((p) => off(b, p)),
      ...levels.map((y) => Math.max(b.top - y, 0, y - b.bottom)),
      ...plates.map((p) => Math.hypot(Math.max(p.left - b.right, 0, b.left - p.right), Math.max(p.top - b.bottom, 0, b.top - p.bottom))));
  };
  const spots = [], least = word / 2 + 10;
  for (const away of [0, 14, 28, 42, 56]) for (const side of [0, -1, 1]) for (const y of [mark.y - 13 - away, mark.y + 21 + away]) {
    if (y - RISE < 0 || y + FALL > height) continue;
    spots.push({ x: hundredth(clamp(mark.x + side * (word / 2 + 8), least, width - least)), y: hundredth(y) });
  }
  let best = spots[0] ?? { x: clamp(mark.x, least, width - least), y: mark.y - 13 }, most = -1;
  for (const spot of spots) {
    const r = room(spot);
    if (r >= clear) return spot;
    if (r > most) { best = spot; most = r; }
  }
  return best;
}

/**
 * Which point of a line is under a finger: the nearest of `count` points spread evenly from the left edge to
 * `right` pixels short of the right one, as `gainLine` and `priceLine` place them. A finger off either end reads the
 * end; `first` is the first point that can be read (the gain line's whole record starts on a point that is no day).
 *
 * @param {number} x      the finger's place, in pixels from the line's left edge
 * @param {number} count  the points on the line
 * @param {{ width: number, right?: number, first?: number }} box
 * @returns {number} a place from `first` to `count - 1`; -1 when there is nothing to read
 */
export function pointAt(x, count, { width, right = 18, first = 0 }) {
  if (count < 1 || first > count - 1) return -1;
  const span = width - right;
  if (count === 1 || !(span > 0)) return count - 1;
  return clamp(Math.round(clamp(x / span, 0, 1) * (count - 1)), first, count - 1);
}

/**
 * A fund's price line (B, 18 Dec 2026, draft H): its closes over a range, with the dot at its end `right` pixels
 * short of the right edge, room kept above and below for the "High" and "Low" plates, and the average cost as a level
 * line when it falls inside the picture (within 3% of the range's own low and high). The average cost's plate is
 * `plate` wide and is put at the left, the middle or the right, wherever the line stays furthest from it. A range
 * that ends at or above where it began rises.
 *
 * @param {number[]} closes  oldest first
 * @param {{ width: number, height: number, top?: number, bottom?: number, right?: number, average?: number | null, plate?: number }} box
 * @returns {{ points: Array<{ x: number, y: number }>, line: string, area: string, end: { x: number, y: number }, rises: boolean, high: number, low: number, average: { y: number, x: number } | null } | null}
 *   `area`: the line closed along the bottom edge; `average`: the level line's height and its plate's left edge
 */
export function priceLine(closes, { width, height, top = 34, bottom = 34, right = 18, average = null, plate = 156 }) {
  if (closes.length === 0) return null;
  const low = Math.min(...closes), high = Math.max(...closes);
  const near = average != null && average > low * 0.97 && average < high * 1.03;
  const lo = near ? Math.min(low, /** @type {number} */ (average)) : low, hi = near ? Math.max(high, /** @type {number} */ (average)) : high;
  /** @param {number} v */
  const yOf = (v) => hundredth(hi === lo ? height / 2 : height - bottom - ((v - lo) / (hi - lo)) * (height - top - bottom));
  const points = closes.map((v, i) => ({ x: hundredth(closes.length === 1 ? (width - right) : (i / (closes.length - 1)) * (width - right)), y: yOf(v) }));
  const line = smoothPath(points), end = points[points.length - 1];
  let level = null;
  if (near) {
    const y = yOf(/** @type {number} */ (average));
    /** How far the line stays from the level line over a plate put at x. @param {number} x0 */
    const clear = (x0) => Math.min(Infinity, ...points.filter((p) => p.x >= x0 - 8 && p.x <= x0 + plate + 8).map((p) => Math.abs(p.y - y)));
    const spots = [12, hundredth((width - plate) / 2), hundredth(width - plate - 30)].filter((x) => x >= 0);
    level = { y, x: spots.reduce((best, x) => (clear(x) > clear(best) ? x : best), spots[0] ?? 0) };
  }
  return {
    points, line, area: `${line}L${end.x} ${height}L${points[0].x} ${height}Z`, end,
    rises: closes[closes.length - 1] >= closes[0], high, low, average: level,
  };
}
