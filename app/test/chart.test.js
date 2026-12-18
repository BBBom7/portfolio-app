// The geometry behind the charts: a dip gauge's three steps, how a line is scaled into its box, the
// portfolio's value day by day. Made-up figures throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gauge, targetBar, linePath, bandPaths, pointAt, priceLine } from '../js/chart.js';

const dip = (/** @type {object} */ o) => /** @type {any} */ ({ t1: 12, t2: 20, t3: 30, set_by: '1m', set_drop: 15, level: 1, ...o });

test('a dip gauge is three steps, each named with where it starts; the steps up to the level are reached', () => {
  const g = gauge(dip({}));
  assert.deepEqual(g.thresholds, [12, 20, 30]);
  assert.equal(g.period, '1 month');
  assert.deepEqual(g.steps, [
    { name: 'Good', from: 12, reached: true, current: true },
    { name: 'Very good', from: 20, reached: false, current: false },
    { name: 'Exceptional', from: 30, reached: false, current: false },
  ]);
  assert.deepEqual(g.next, { name: 'Very good', at: 20 });
  assert.deepEqual(gauge(dip({ level: 2, set_drop: 21 })).steps.map((s) => s.reached), [true, true, false]);
  assert.deepEqual(gauge(dip({ level: 2, set_drop: 21 })).next, { name: 'Exceptional', at: 30 });
});

test('a level set by the three-month drop is shown against the three-month thresholds, 1.5 times as far', () => {
  const g = gauge(dip({ set_by: '3m', set_drop: 36.2, level: 2, t1: 10, t2: 15, t3: 22 }));
  assert.deepEqual(g.thresholds, [15, 22.5, 33]);
  assert.deepEqual(g.steps.map((s) => s.from), [15, 22.5, 33]);
  assert.deepEqual(g.next, { name: 'Exceptional', at: 33 });
  assert.equal(g.period, '3 months');
});

test('the current level is the deepest step reached, and only that one', () => {
  assert.deepEqual(gauge(dip({ level: 1 })).steps.map((s) => s.current), [true, false, false]);
  assert.deepEqual(gauge(dip({ level: 2 })).steps.map((s) => s.current), [false, true, false]);
  assert.deepEqual(gauge(dip({ level: 3 })).steps.map((s) => s.current), [false, false, true]);
  assert.deepEqual(gauge(dip({ level: 0 })).steps.map((s) => s.current), [false, false, false]);
  assert.deepEqual(gauge(dip({ level: 7 })).steps.map((s) => s.current), [false, false, true]);
});

test('at the deepest level every step is reached and there is no next one', () => {
  const g = gauge(dip({ level: 3, set_drop: 80 }));
  assert.deepEqual(g.steps.map((s) => s.reached), [true, true, true]);
  assert.equal(g.next, null);
});

test('the level is the engine\'s: the steps never work it out again from the drop', () => {
  // a drop the app cannot read, or one that looks past a threshold, changes nothing: the engine said level 1
  for (const set_drop of [Number.NaN, 29.99, 80, -3]) assert.deepEqual(gauge(dip({ set_drop })).steps.map((s) => s.reached), [true, false, false]);
  // a level outside 1 to 3 lights nothing it should not
  assert.deepEqual(gauge(dip({ level: 0 })).steps.map((s) => s.reached), [false, false, false]);
  assert.deepEqual(gauge(dip({ level: 7 })).steps.map((s) => s.reached), [true, true, true]);
  assert.deepEqual(gauge(dip({ level: undefined })).steps.map((s) => s.reached), [false, false, false]);
});

test('a line fills its box: the lowest value on the bottom edge, the highest on the top, first to last across', () => {
  const p = linePath([10, 20, 15], { width: 100, height: 40, pad: 4 });
  assert.deepEqual(p.points, [{ x: 0, y: 36 }, { x: 50, y: 4 }, { x: 100, y: 20 }]);
  assert.equal(p.line, 'M0 36L50 4L100 20');
  assert.equal(p.area, 'M0 36L50 4L100 20L100 40L0 40Z');
});

test('a flat line sits in the middle, one value is a dot in the middle, and no values draw nothing', () => {
  assert.deepEqual(linePath([5, 5], { width: 100, height: 40, pad: 4 }).points, [{ x: 0, y: 20 }, { x: 100, y: 20 }]);
  assert.deepEqual(linePath([5], { width: 100, height: 40, pad: 4 }).points, [{ x: 50, y: 20 }]);
  assert.deepEqual(linePath([], { width: 100, height: 40, pad: 4 }), { points: [], line: '', area: '' });
});

test('the projection band: low to high as one closed shape, the middle and the money put in as lines, on one scale', () => {
  const rows = /** @type {any} */ ([{ year: 0, low: 0, mid: 0, high: 0, put_in: 0 }, { year: 1, low: 50, mid: 100, high: 200, put_in: 80 }]);
  const b = bandPaths(rows, { width: 100, height: 100, pad: 0 });
  assert.equal(b.max, 200);
  assert.equal(b.mid, 'M0 100L100 50');
  assert.equal(b.putIn, 'M0 100L100 60');
  assert.equal(b.band, 'M0 100L100 0L100 75L0 100Z');
  assert.deepEqual(bandPaths([], { width: 100, height: 100, pad: 0 }), { max: 0, band: '', mid: '', putIn: '' });
});

// The projection's sheet (B, 18 Dec 2026, draft G): a tap or a drag chooses a year. Made-up figures.
const { yearAt, bandPoint } = await import('../js/chart.js');

test('a tap on the projection chooses the nearest year, and a finger off either end chooses that end', () => {
  assert.equal(yearAt(0, 300, 20), 0);
  assert.equal(yearAt(300, 300, 20), 20);
  assert.equal(yearAt(150, 300, 20), 10);
  assert.equal(yearAt(22, 300, 20), 1);    // 1.47 years: the nearest is 1
  assert.equal(yearAt(23, 300, 20), 2);    // 1.53 years: the nearest is 2
  assert.equal(yearAt(-40, 300, 30), 0);
  assert.equal(yearAt(900, 300, 10), 10);
  assert.equal(yearAt(50, 0, 10), 10);     // a picture not drawn yet reads the last year
});

test('the chosen year sits on the middle line, on the band\'s own scale', () => {
  const rows = /** @type {any} */ ([{ year: 0, low: 0, mid: 0, high: 0, put_in: 0 }, { year: 1, low: 50, mid: 100, high: 200, put_in: 80 }, { year: 2, low: 60, mid: 150, high: 400, put_in: 90 }]);
  assert.deepEqual(bandPoint(rows, 0, { width: 100, height: 100, pad: 0 }), { x: 0, y: 100 });
  assert.deepEqual(bandPoint(rows, 1, { width: 100, height: 100, pad: 0 }), { x: 50, y: 75 });
  assert.deepEqual(bandPoint(rows, 2, { width: 100, height: 100, pad: 10 }), { x: 100, y: 60 });
  // the band draws the same middle line through the same point
  const b = bandPaths(rows, { width: 100, height: 100, pad: 10 });
  assert.ok(b.mid.endsWith('L100 60'), b.mid);
  assert.equal(bandPoint(rows, 3, { width: 100, height: 100 }), null);
});

// The gain line and the columns (B, 18 Dec 2026). Made-up figures.
const { smoothPath, gainRanges, gainLine, columns, GAIN_RANGES, DOTS_UNTIL } = await import('../js/chart.js');

test('a smooth line passes through every point, keeps a flat stretch flat, and two points are a straight line', () => {
  assert.equal(smoothPath([{ x: 0, y: 5 }, { x: 10, y: 9 }]), 'M0 5L10 9');
  assert.equal(smoothPath([]), '');
  const d = smoothPath([{ x: 0, y: 10 }, { x: 10, y: 10 }, { x: 20, y: 0 }, { x: 30, y: 4 }]);
  assert.match(d, /^M0 10C/);
  for (const at of ['10 10', '20 0', '30 4']) assert.ok(d.includes(` ${at}`), `the line misses ${at}`);
  // the flat first step: both handles stay on its own height, so nothing dips below or rises above it
  assert.ok(d.startsWith('M0 10C3.33 10 6.67 10 10 10'), d);
  // a peak is a turning point: the handles on both sides of it are level with it
  const peak = smoothPath([{ x: 0, y: 10 }, { x: 10, y: 2 }, { x: 20, y: 10 }]);
  assert.ok(peak.includes('6.67 2 10 2C13.33 2'), peak);
});

test('no range is offered until the record is longer than a month, and then none as long as the record', () => {
  assert.deepEqual(GAIN_RANGES.map((r) => r[0]), ['1W', '1M', '3M', 'All']);
  assert.equal(DOTS_UNTIL, 23);
  assert.deepEqual(gainRanges(150), ['1W', '1M', '3M', 'All']);
  assert.deepEqual(gainRanges(68), ['1W', '1M', '3M', 'All']);
  assert.deepEqual(gainRanges(67), ['1W', '1M', 'All']);   // 66 closes back would be the whole record
  assert.deepEqual(gainRanges(24), ['1W', '1M', 'All']);   // the first day past a month
  // a month or less: a week and the whole record are nearly the same days, so no range is offered
  assert.deepEqual(gainRanges(23), []);
  assert.deepEqual(gainRanges(7), []);
  assert.deepEqual(gainRanges(6), []);
  assert.deepEqual(gainRanges(1), []);
});

const SERIES = [
  { value: 1000, putIn: 1000 }, { value: 1010, putIn: 1000 }, { value: 990, putIn: 1000 }, { value: 2020, putIn: 2000 },
  { value: 2050, putIn: 2000 }, { value: 2030, putIn: 2000 }, { value: 2985, putIn: 3000 }, { value: 2990, putIn: 3000 },
];

test('the whole record starts from nothing held, so its move is the overall gain', () => {
  const g = gainLine(SERIES, Infinity, { width: 318, height: 112 });
  assert.ok(g);
  assert.equal(g.whole, true);
  assert.equal(g.first, 0);
  assert.equal(g.move, 2990 - 3000);
  assert.equal(g.points.length, SERIES.length + 1);
  assert.deepEqual(g.points[0], { x: 0, y: g.zero });           // nothing held: on the level line
  assert.equal(g.end.x, 300);                                    // 18 kept clear for the end dot
  assert.equal(g.ends, 'loss');
  // the highest gain (+50) is on the top edge, the deepest loss (−15) on the bottom one
  assert.equal(Math.min(...g.points.map((p) => p.y)), 14);
  assert.equal(Math.max(...g.points.map((p) => p.y)), 112 - 14);
  assert.equal(g.points[5].y, 14);
  assert.equal(g.points[7].y, 98);
  assert.ok(g.zero > 14 && g.zero < 98);
  // eight closes: straight from close to close
  assert.equal(g.dotted, true);
  assert.equal(g.line, g.points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(''));
});

test('up to a month of closes the line is straight with a dot on each close; longer, it is a smooth line', () => {
  const closes = (/** @type {number} */ n) => Array.from({ length: n }, (_, i) => ({ value: 1000 + 10 * Math.sin(i), putIn: 1000 }));
  // the whole record counts its closes, not the point before them where nothing was held
  const month = gainLine(closes(23), Infinity, { width: 318, height: 112 });
  assert.equal(month?.dotted, true);
  assert.equal(month?.points.length, 24);
  assert.ok(!month?.line.includes('C'), 'no curve through a month of closes');
  const longer = gainLine(closes(24), Infinity, { width: 318, height: 112 });
  assert.equal(longer?.dotted, false);
  assert.ok(longer?.line.includes('C'), 'a smooth line past a month');
  // a range counts its own closes: 1M is 23 closes, 3M is 67
  const series = closes(150);
  assert.equal(gainLine(series, 22, { width: 318, height: 112 })?.dotted, true);
  assert.equal(gainLine(series, 66, { width: 318, height: 112 })?.dotted, false);
});

test('a shorter range starts on the close that many closes back; its move is the change in value less what was paid in since', () => {
  const g = gainLine(SERIES, 5, { width: 318, height: 112 });
  assert.ok(g);
  assert.equal(g.whole, false);
  assert.equal(g.first, 2);
  assert.equal(g.points.length, 6);
  // 2,990 − 990 in value, of which 2,000 was paid in: +0
  assert.equal(g.move, (2990 - 990) - (3000 - 1000));
  // the same figure as the gain at the end less the gain at the start
  assert.equal(g.move, (2990 - 3000) - (990 - 1000));
  // a range as long as the record is the whole record
  assert.equal(gainLine(SERIES, 7, { width: 318, height: 112 })?.whole, true);
  assert.equal(gainLine(SERIES, 6, { width: 318, height: 112 })?.whole, false);
});

test('the level line is named at its start, on the side the line is not', () => {
  const up = gainLine([{ value: 100, putIn: 100 }, { value: 140, putIn: 100 }, { value: 120, putIn: 100 }], Infinity, { width: 318, height: 112 });
  assert.ok(up);
  assert.equal(up.ends, 'gain');
  assert.equal(up.zero, 98);                       // never below the level line: it is the bottom edge
  assert.deepEqual(up.label, { x: 0, y: 98 + 13 });     // the line is above it, so the name goes under it
  const down = gainLine([{ value: 60, putIn: 100 }, { value: 90, putIn: 100 }], Infinity, { width: 318, height: 112 });
  assert.ok(down);
  assert.equal(down.zero, 14);
  assert.deepEqual(down.label, { x: 0, y: 14 - 7 });    // the line is below it, so the name goes over it
  // the side is the one the line is farthest from: a small gain first, then a deep loss
  const mixed = gainLine([{ value: 105, putIn: 100 }, { value: 40, putIn: 100 }], Infinity, { width: 318, height: 112 });
  assert.equal(mixed?.label.y, /** @type {number} */ (mixed?.zero) - 7);
});

test('a record with nothing gained or lost is a level line through the middle; an empty one draws nothing', () => {
  const flat = gainLine([{ value: 100, putIn: 100 }, { value: 100, putIn: 100 }], Infinity, { width: 100, height: 60 });
  assert.equal(flat?.zero, 30);
  assert.deepEqual(flat?.points.map((p) => p.y), [30, 30, 30]);
  assert.equal(flat?.move, 0);
  assert.equal(gainLine([], Infinity, { width: 100, height: 60 }), null);
});

test('columns run from the best fund to the worst, to one scale: the tallest gain and the deepest loss share the room', () => {
  const c = columns([{ key: 'A', amount: -20 }, { key: 'B', amount: 60 }, { key: 'C', amount: 0 }, { key: 'D', amount: 30 }]);
  assert.deepEqual(c.cols.map((x) => x.key), ['B', 'D', 'C', 'A']);
  assert.deepEqual(c.cols.map((x) => x.way), ['up', 'up', 'up', 'down']);
  assert.deepEqual(c.cols.map((x) => x.height), [72, 36, 0, 24]);   // 96 shared by 60 up and 20 down
  assert.equal(c.up, 72 + 22);
  assert.equal(c.down, 24 + 22);
  assert.equal(c.top, 60);
  assert.equal(c.deep, 20);
});

test('with no loss there is nothing under the line; with no gain the line is at the top; equal funds keep their order', () => {
  const gains = columns([{ key: 'A', amount: 5 }, { key: 'B', amount: 10 }]);
  assert.equal(gains.down, 0);
  assert.equal(gains.up, 96 + 22);
  const losses = columns([{ key: 'A', amount: -5 }, { key: 'B', amount: -10 }], { room: 50, label: 20 });
  assert.equal(losses.up, 20);
  assert.equal(losses.down, 70);
  assert.deepEqual(losses.cols.map((x) => x.height), [25, 50]);
  assert.deepEqual(columns([{ key: 'A', amount: 1 }, { key: 'B', amount: 1 }, { key: 'C', amount: 1 }]).cols.map((x) => x.key), ['A', 'B', 'C']);
  const none = columns([{ key: 'A', amount: 0 }]);
  assert.deepEqual([none.up, none.down, none.cols[0].height], [22, 0, 0]);
  assert.deepEqual(columns([]).cols, []);
});

// ---------- lines read by touch, and a fund's price line (B, 18 Dec 2026, draft H) ----------

test('the day under a finger is the nearest point of the line, which ends 18 pixels short of the right edge', () => {
  // five points across 418 pixels: at 0, 100, 200, 300 and 400
  const box = { width: 418 };
  assert.equal(pointAt(0, 5, box), 0);
  assert.equal(pointAt(49, 5, box), 0);
  assert.equal(pointAt(51, 5, box), 1);
  assert.equal(pointAt(200, 5, box), 2);
  assert.equal(pointAt(349, 5, box), 3);
  assert.equal(pointAt(351, 5, box), 4);
  assert.equal(pointAt(400, 5, box), 4);
  // a finger past either end reads the end
  assert.equal(pointAt(-30, 5, box), 0);
  assert.equal(pointAt(418, 5, box), 4);
  assert.equal(pointAt(9999, 5, box), 4);
  // it is the same place gainLine puts the point
  const series = [1, 2, 3, 4, 5].map((v) => ({ value: 100 + v, putIn: 100 }));
  const g = gainLine(series, 3, { width: 418, height: 100 });
  assert.ok(g);
  g.points.forEach((p, i) => assert.equal(pointAt(p.x, g.points.length, box), i));
});

test('the whole record\'s first point is no day: a finger there reads the first real day', () => {
  const box = { width: 418, first: 1 };
  assert.equal(pointAt(0, 5, box), 1);
  assert.equal(pointAt(-50, 5, box), 1);
  assert.equal(pointAt(120, 5, box), 1);
  assert.equal(pointAt(260, 5, box), 3);
  assert.equal(pointAt(0, 1, { width: 418, first: 1 }), -1, 'nothing but the point that is no day');
});

test('one point reads as itself, and no points or no width read as nothing or the end', () => {
  assert.equal(pointAt(40, 1, { width: 418 }), 0);
  assert.equal(pointAt(40, 0, { width: 418 }), -1);
  assert.equal(pointAt(40, 5, { width: 18 }), 4, 'no room: the end');
  assert.equal(pointAt(40, 5, { width: 100, right: 0 }), 2);
});

test('a price line runs from its first close to its last, with room for the plates above and below', () => {
  const g = priceLine([10, 12, 11, 14], { width: 318, height: 196 });
  assert.ok(g);
  assert.deepEqual(g.points.map((p) => p.x), [0, 100, 200, 300]);
  // the low sits 34 pixels above the bottom edge and the high 34 pixels below the top one
  assert.equal(Math.max(...g.points.map((p) => p.y)), 196 - 34);
  assert.equal(Math.min(...g.points.map((p) => p.y)), 34);
  assert.deepEqual(g.end, g.points[3]);
  assert.deepEqual([g.low, g.high, g.rises], [10, 14, true]);
  assert.ok(g.line.startsWith('M0 162C'));
  assert.ok(g.area.endsWith('L300 196L0 196Z'), 'the area is closed along the bottom edge');
  assert.equal(g.average, null, 'no average cost given');
});

test('a range that ends below where it began falls; one that ends level rises', () => {
  assert.equal(priceLine([10, 12, 9], { width: 318, height: 196 })?.rises, false);
  assert.equal(priceLine([10, 12, 10], { width: 318, height: 196 })?.rises, true);
  assert.equal(priceLine([10], { width: 318, height: 196 })?.rises, true);
});

test('the average cost is a level line when it falls inside the picture, on the picture\'s own scale', () => {
  const inside = priceLine([100, 110, 120], { width: 318, height: 196, average: 105 });
  assert.equal(inside?.average?.y, 196 - 34 - (5 / 20) * (196 - 68));
  // just under the low, or just over the high: within 3%, the scale widens to hold it
  const under = priceLine([100, 110, 120], { width: 318, height: 196, average: 98 });
  assert.equal(under?.average?.y, 196 - 34, 'the average cost is now the lowest thing drawn');
  assert.equal(under?.points[0].y, Math.round((196 - 34 - (2 / 22) * (196 - 68)) * 100) / 100);
  const over = priceLine([100, 110, 120], { width: 318, height: 196, average: 123 });
  assert.equal(over?.average?.y, 34);
  // further off it is left out, and the line keeps the whole picture
  for (const far of [96, 124, 50, 500]) {
    const g = priceLine([100, 110, 120], { width: 318, height: 196, average: far });
    assert.equal(g?.average, null, String(far));
    assert.equal(g?.points[0].y, 196 - 34);
  }
});

test('the average cost\'s plate is put where the line stays furthest from it: left, middle or right', () => {
  const box = { width: 393, height: 196, plate: 150 }, spots = [12, (393 - 150) / 2, 393 - 150 - 30];
  // the line crosses the average cost on the left and ends far above it: the plate goes right
  const closes = Array.from({ length: 40 }, (_, i) => 100 + i);
  assert.equal(priceLine(closes, { ...box, average: 102 })?.average?.x, spots[2]);
  // it starts far above the average cost and comes down to it: the plate goes left
  assert.equal(priceLine([...closes].reverse(), { ...box, average: 102 })?.average?.x, spots[0]);
  // far from it at both ends and near it in the middle: an end, never the middle
  const dip = Array.from({ length: 41 }, (_, i) => 100 + Math.abs(i - 20));
  assert.notEqual(priceLine(dip, { ...box, average: 100.5 })?.average?.x, spots[1]);
  // near it at both ends and far in the middle: the middle
  const peak = Array.from({ length: 41 }, (_, i) => 120 - Math.abs(i - 20));
  assert.equal(priceLine(peak, { ...box, average: 100.5 })?.average?.x, spots[1]);
});

test('one close is a dot at the line\'s end, a flat record a level line, and no closes draw nothing', () => {
  const one = priceLine([42], { width: 318, height: 196 });
  assert.deepEqual(one?.points, [{ x: 300, y: 98 }]);
  assert.deepEqual(priceLine([42, 42, 42], { width: 318, height: 196 })?.points.map((p) => p.y), [98, 98, 98]);
  assert.equal(priceLine([], { width: 318, height: 196 }), null);
});
