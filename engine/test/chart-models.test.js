// Candidate entry models and grades, on hand-built contexts. Made-up prices only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENTRY_MODELS, GRADE_MODELS, entryLimit, regime, confluences, chartContext } from '../chart/models.js';
import { chartConfig, CHART_CONFIG, GRADE_NAMES } from '../chart/config.js';
import { assertClose } from './helpers.js';
import { bar, dayAt, walk } from './chart-helpers.js';

/** @typedef {import('../chart/models.js').ChartContext} ChartContext */

/**
 * A plain context: close 100, average true range 2, decision bar 20, nothing found. Tests override what they use.
 * @param {Record<string, unknown>} [over]
 * @returns {ChartContext}
 */
const ctx = (over = {}) => {
  const bars = Array.from({ length: 21 }, (_, i) => bar(i, 100, 101, 98, 100));
  /** @type {any} */
  const x = {
    cfg: chartConfig('Core'), bars, last: 20, close: 100, atr: 2, swings: [], events: [], trend: 'none', lows: [], pools: [],
    sweeps: [], range: null, weekRange: null, ote: null, blocks: [], gaps: [], weekBias: 'none', monthBias: 'none', pivots: null,
    sma20: NaN, sma50: NaN, sma200: NaN, rsi: 50, smt: [], ...over,
  };
  return x;
};

/** @param {string} id */
const model = (id) => {
  const m = ENTRY_MODELS.find((e) => e.id === id);
  assert.ok(m, id);
  return m;
};
/** The level a model gives. @param {string} id @param {Record<string, unknown>} [over] */
const level = (id, over) => model(id).level(ctx(over));

const lowAt = (/** @type {number} */ price) => ({ kind: 'low', price, index: 1, known_from: 4, taken_at: null });
const zone = (/** @type {Record<string, unknown>} */ over) => ({
  kind: 'order_block', dir: 'up', top: 98, bottom: 96, index: 5, known_from: 8, revisited_at: null, filled_at: null, ...over,
});
const rangeOf = (/** @type {'discount' | 'premium'} */ half, mid = 99) => ({ low: 90, high: 108, mid, position: 0.5, half, known_from: 9 });
const choch = (/** @type {Record<string, unknown>} */ over) => ({
  kind: 'choch', dir: 'up', index: 18, level: 95, swing: 3, displacement: true, known_from: 18, ...over,
});

test('config: the models list has twelve entry models and two grades, in order', () => {
  assert.deepEqual(ENTRY_MODELS.map((m) => m.id), ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12']);
  assert.deepEqual(GRADE_MODELS.map((m) => m.id), ['G1', 'G2']);
});

test('config: an unknown sleeve gets the theme values and the grade names run from none to exceptional', () => {
  assert.equal(chartConfig('Core'), CHART_CONFIG.Core);
  assert.equal(chartConfig('Something else'), CHART_CONFIG.Theme);
  assert.deepEqual(GRADE_NAMES, ['', 'Good', 'Very good', 'Exceptional']);
});

test('M1 prior day low: one cent under the low of the last bar', () => {
  assertClose(level('M1'), 97.99);
});

test('M2 swing low: one cent under the highest untaken low below the close', () => {
  assertClose(level('M2', { lows: [lowAt(95), lowAt(97), lowAt(101)] }), 96.99);
});

test('M2 swing low: nothing when no low is under the close, a low at the close is not under it', () => {
  assert.equal(level('M2'), null);
  assert.equal(level('M2', { lows: [lowAt(100), lowAt(103)] }), null);
});

test('M3 equal-lows pool: one cent under the highest pool below the close, none when there is no pool', () => {
  assertClose(level('M3', { pools: [lowAt(94), lowAt(96.5), lowAt(100.5)] }), 96.49);
  assert.equal(level('M3'), null);
});

test('M4 equilibrium: the midpoint in the premium half, nothing in the discount half or with no range', () => {
  assert.equal(level('M4', { range: rangeOf('premium', 99) }), 99);
  assert.equal(level('M4', { range: rangeOf('discount', 99) }), null);
  assert.equal(level('M4'), null);
});

test('M5 optimal entry: the top of the zone when it is under the close, nothing when it is above or missing', () => {
  assert.equal(level('M5', { ote: zone({ kind: 'ote', top: 97 }) }), 97);
  assert.equal(level('M5', { ote: zone({ kind: 'ote', top: 101 }) }), null);
  assert.equal(level('M5'), null);
});

test('M6 order block: the top of the highest fresh up order block under the close', () => {
  const blocks = [zone({ top: 96 }), zone({ top: 98.5 }), zone({ top: 103 })];
  assert.equal(level('M6', { blocks }), 98.5);
});

test('M6 order block: not a down block, a breaker or a block already revisited', () => {
  const blocks = [zone({ top: 99, dir: 'down' }), zone({ top: 99, kind: 'breaker' }), zone({ top: 99, revisited_at: 12 }), zone({ top: 95 })];
  assert.equal(level('M6', { blocks }), 95);
  assert.equal(level('M6'), null);
});

test('M7 fair value gap: the top of the highest fresh up gap under the close', () => {
  const gaps = [zone({ kind: 'fvg', top: 97 }), zone({ kind: 'fvg', top: 99 }), zone({ kind: 'fvg', top: 99.5, revisited_at: 15 }), zone({ kind: 'fvg', top: 99.8, dir: 'down' })];
  assert.equal(level('M7', { gaps }), 99);
  assert.equal(level('M7'), null);
});

test('M8 weekly bias: no level when the weekly trend is up, the swing-low level otherwise', () => {
  const lows = [lowAt(97)];
  assert.equal(level('M8', { lows, weekBias: 'up' }), null);
  assertClose(level('M8', { lows, weekBias: 'down' }), 96.99);
  assertClose(level('M8', { lows, weekBias: 'none' }), 96.99);
});

test('M9 confluence: no level without a daily range', () => {
  assert.equal(level('M9', { lows: [lowAt(97)] }), null);
});

test('M9 confluence: the highest of the levels in the cheaper half of the range', () => {
  const over = {
    range: rangeOf('premium', 99), lows: [lowAt(97)], ote: zone({ kind: 'ote', top: 98 }),
    blocks: [zone({ top: 98.5 })], gaps: [zone({ kind: 'fvg', top: 99.5 })],
  };
  // 96.99, 98 and 98.5 are under the midpoint of 99; the gap at 99.5 is above it.
  assert.equal(level('M9', over), 98.5);
});

test('M9 confluence: the lowest of them when the weekly trend is down', () => {
  const over = { range: rangeOf('premium', 99), lows: [lowAt(97)], ote: zone({ kind: 'ote', top: 98 }), weekBias: 'down' };
  assertClose(level('M9', over), 96.99);
});

test('M9 confluence: nothing when every level is at or above the midpoint', () => {
  assert.equal(level('M9', { range: rangeOf('premium', 96), lows: [lowAt(97)], gaps: [zone({ kind: 'fvg', top: 96 })] }), null);
  assert.equal(level('M9', { range: rangeOf('discount', 99) }), null);
});

test('M10 pullback: half an average true range under the close', () => {
  assert.equal(level('M10'), 99);
  assert.equal(level('M10', { atr: 3 }), 98.5);
});

test('M11 classic supports: the highest of the two averages and pivot S1 under the close', () => {
  const pivots = { p: 98, s1: 96, s2: 90, known_from: 3 };
  assert.equal(level('M11', { sma20: 97, sma50: 98, pivots }), 98);
  assert.equal(level('M11', { sma20: 101, sma50: 95, pivots }), 96);
  assert.equal(level('M11', { sma20: 97, sma50: NaN, pivots: null }), 97);
  assert.equal(level('M11', { sma20: 101, sma50: 102 }), null);
  assert.equal(level('M11'), null);
});

test('M12 structure wait: the swing-low level when the trend is down and no change of character up is recent', () => {
  const lows = [lowAt(97)];
  assertClose(level('M12', { lows, trend: 'down' }), 96.99);
});

test('M12 structure wait: no level when the trend is not down', () => {
  assert.equal(level('M12', { lows: [lowAt(97)], trend: 'up' }), null);
  assert.equal(level('M12', { lows: [lowAt(97)], trend: 'none' }), null);
});

test('M12 structure wait: no level after a recent change of character up with displacement', () => {
  assert.equal(level('M12', { lows: [lowAt(97)], trend: 'down', events: [choch({})] }), null);
  assert.equal(level('M12', { lows: [lowAt(97)], trend: 'down', events: [choch({ index: 11 })] }), null); // 10 bars back is inside
});

test('M12 structure wait: a change of character that is old, small, down, or only a break of structure does not block it', () => {
  const lows = [lowAt(97)];
  for (const e of [choch({ index: 10 }), choch({ displacement: false }), choch({ dir: 'down' }), choch({ kind: 'bos' })]) {
    assertClose(level('M12', { lows, trend: 'down', events: [e] }), 96.99);
  }
});

// ---- entry limit (trap T11) ----

/** @param {number | null} value */
const fixed = (value) => ({ id: 'T', name: 'Fixed', rule: 'A fixed level.', level: () => value });

test('entry limit: the level to the cent, under the last close', () => {
  assert.equal(entryLimit(fixed(98.126), ctx()), 98.13);
  assert.equal(entryLimit(fixed(98.124), ctx()), 98.12);
});

test('entry limit: never at or above the last close, also after rounding', () => {
  assert.equal(entryLimit(fixed(100), ctx()), null);
  assert.equal(entryLimit(fixed(100.5), ctx()), null);
  assert.equal(entryLimit(fixed(99.996), ctx()), null); // rounds up to the close
  assert.equal(entryLimit(fixed(99.994), ctx()), 99.99);
});

test('entry limit: null when the level is further under the close than the allowed average true ranges', () => {
  // Average true range 2 and a limit of 2 of them: 96 is the lowest allowed.
  assert.equal(entryLimit(fixed(96), ctx()), 96);
  assert.equal(entryLimit(fixed(95.99), ctx()), null);
});

test('entry limit: null for no level, a level that is not a number, or no usable average true range', () => {
  assert.equal(entryLimit(fixed(null), ctx()), null);
  assert.equal(entryLimit(fixed(NaN), ctx()), null);
  assert.equal(entryLimit(fixed(Infinity), ctx()), null);
  assert.equal(entryLimit(fixed(99), ctx({ atr: 0 })), null);
  assert.equal(entryLimit(fixed(99), ctx({ atr: NaN })), null);
});

test('entry limit: no model ever gives a limit at or above the close on a context with many levels', () => {
  const x = ctx({
    lows: [lowAt(99.5)], pools: [lowAt(99.2)], range: rangeOf('premium', 99.9), ote: zone({ kind: 'ote', top: 99.7 }),
    blocks: [zone({ top: 99.8 })], gaps: [zone({ kind: 'fvg', top: 99.9 })], sma20: 99.95, sma50: 99.4, trend: 'down',
  });
  for (const m of ENTRY_MODELS) {
    const limit = entryLimit(m, x);
    assert.ok(limit === null || (limit < 100 && limit >= 96), m.id);
  }
});

// ---- regime ----

test('regime: unknown until the 50 and 200 day averages exist', () => {
  assert.equal(regime(ctx()), 'unknown');
  assert.equal(regime(ctx({ sma50: NaN, sma200: 90 })), 'unknown');
  assert.equal(regime(ctx({ sma50: 95, sma200: NaN })), 'unknown');
});

test('regime: up when the close and the 50-day average are both above the 200-day average', () => {
  assert.equal(regime(ctx({ sma50: 95, sma200: 90 })), 'up');
});

test('regime: down when both are below it', () => {
  assert.equal(regime(ctx({ sma50: 85, sma200: 90, close: 80 })), 'down');
});

test('regime: range when they disagree or sit exactly on it', () => {
  assert.equal(regime(ctx({ sma50: 85, sma200: 90 })), 'range'); // close above, average below
  assert.equal(regime(ctx({ sma50: 95, sma200: 90, close: 85 })), 'range'); // close below, average above
  assert.equal(regime(ctx({ sma50: 90, sma200: 90 })), 'range');
  assert.equal(regime(ctx({ sma50: 95, sma200: 100 })), 'range'); // close 100 exactly on it
});

// ---- confluences and grades ----

test('confluence weekly discount: true only in the discount half of the weekly range', () => {
  assert.equal(confluences(ctx({ weekRange: rangeOf('discount') })).weekly_discount, true);
  assert.equal(confluences(ctx({ weekRange: rangeOf('premium') })).weekly_discount, false);
  assert.equal(confluences(ctx()).weekly_discount, false);
});

test('confluence recent sweep: a sweep in the last 3 bars counts, one 3 bars back does not', () => {
  const sweep = (/** @type {number} */ index) => ({ level: lowAt(95), index, known_from: index });
  assert.equal(confluences(ctx({ sweeps: [sweep(18)] })).recent_sweep, true);
  assert.equal(confluences(ctx({ sweeps: [sweep(17)] })).recent_sweep, false);
});

test('confluence at a zone: a close inside a fresh up zone, or up to half an average true range above it', () => {
  assert.equal(confluences(ctx({ blocks: [zone({ bottom: 99, top: 101 })] })).at_zone, true);
  assert.equal(confluences(ctx({ gaps: [zone({ kind: 'fvg', bottom: 96, top: 99 })] })).at_zone, true); // 1 above, near = 1
  assert.equal(confluences(ctx({ gaps: [zone({ kind: 'fvg', bottom: 96, top: 98.9 })] })).at_zone, false);
  assert.equal(confluences(ctx({ blocks: [zone({ bottom: 100.5, top: 102 })] })).at_zone, false); // close under the zone
});

test('confluence at a zone: not a down zone, a filled zone, or one that was only just made', () => {
  const inside = { bottom: 99, top: 101 };
  assert.equal(confluences(ctx({ blocks: [zone({ ...inside, dir: 'down' })] })).at_zone, false);
  assert.equal(confluences(ctx({ blocks: [zone({ ...inside, filled_at: 19 })] })).at_zone, false);
  assert.equal(confluences(ctx({ blocks: [zone({ ...inside, known_from: 20 })] })).at_zone, false);
});

test('confluence at a zone: fresh means never revisited or first revisited in the last 3 bars', () => {
  const inside = { bottom: 99, top: 101 };
  assert.equal(confluences(ctx({ blocks: [zone({ ...inside, revisited_at: 18 })] })).at_zone, true);
  assert.equal(confluences(ctx({ blocks: [zone({ ...inside, revisited_at: 17 })] })).at_zone, false);
});

test('confluence divergence: an up divergence in the last 3 bars counts, a down one or an old one does not', () => {
  const d = (/** @type {'up' | 'down'} */ dir, /** @type {number} */ known_from) => ({ dir, leader: /** @type {const} */ ('a'), date: dayAt(known_from), known_from });
  assert.equal(confluences(ctx({ smt: [d('up', 18)] })).divergence, true);
  assert.equal(confluences(ctx({ smt: [d('down', 20)] })).divergence, false);
  assert.equal(confluences(ctx({ smt: [d('up', 17)] })).divergence, false);
});

test('confluence change of character: needs an up change of character with displacement in the last 10 bars', () => {
  assert.equal(confluences(ctx({ events: [choch({})] })).change_of_character, true);
  assert.equal(confluences(ctx({ events: [choch({ displacement: false })] })).change_of_character, false);
});

/** A context with the first `count` of the five confluences switched on. @param {number} count */
const withConfluences = (count) => {
  const all = [
    { weekRange: rangeOf('discount') },
    { sweeps: [{ level: lowAt(95), index: 19, known_from: 19 }] },
    { blocks: [zone({ bottom: 99, top: 101 })] },
    { smt: [{ dir: 'up', leader: 'a', date: dayAt(19), known_from: 19 }] },
    { events: [choch({})] },
  ];
  return ctx(Object.assign({}, ...all.slice(0, count)));
};

test('G1 confluence grade: 0 to 5 confluences give none, none, Good, Very good, Exceptional, Exceptional', () => {
  const g1 = GRADE_MODELS[0];
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => g1.grade(withConfluences(n))), [0, 0, 1, 2, 3, 3]);
  assert.equal(Object.values(confluences(withConfluences(5))).every(Boolean), true);
});

test('G2 classic grade: Good at 30, Very good at 25, Exceptional at 20, none above 30', () => {
  const g2 = GRADE_MODELS[1];
  const grade = (/** @type {number} */ rsi) => g2.grade(ctx({ rsi }));
  assert.deepEqual([31, 30.01, 30, 27, 25, 22, 20, 5].map(grade), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(grade(NaN), 0);
});

// ---- the context itself ----

test('context: reads at most the latest 400 bars and ends on the decision bar', () => {
  const bars = walk(11, 600);
  const x = chartContext(bars, 549, 'Core', bars[550].date);
  assert.equal(x.bars.length, 400);
  assert.equal(x.last, 399);
  assert.equal(x.close, bars[549].c);
  assert.equal(x.bars[399], bars[549]);
});

test('context: a short series is read whole', () => {
  const bars = walk(12, 30);
  const x = chartContext(bars, 20, 'Theme', bars[21].date);
  assert.equal(x.bars.length, 21);
  assert.equal(x.sma50 !== x.sma50, true);
  assert.deepEqual(x.pivots, null);
});

test('context: the pair is read only up to the decision bar date; an empty or later pair gives no divergence', () => {
  const bars = walk(13, 120);
  const pair = walk(14, 120);
  const withPair = chartContext(bars, 100, 'Core', bars[101].date, pair);
  const longer = chartContext(bars, 100, 'Core', bars[101].date, [...pair, ...walk(15, 40).map((b, i) => ({ ...b, date: dayAt(1000 + i) }))]);
  assert.deepEqual(longer.smt, withPair.smt);
  assert.deepEqual(chartContext(bars, 100, 'Core', bars[101].date).smt, []);
  assert.deepEqual(chartContext(bars, 100, 'Core', bars[101].date, []).smt, []);
  assert.deepEqual(chartContext(bars, 100, 'Core', bars[101].date, [bar(5000, 1, 2, 0.5, 1.5)]).smt, []);
});
