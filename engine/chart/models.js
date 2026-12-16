/**
 * Candidate entry models and opportunity grades for the chart research. Each is a named combination of the
 * detectors, read from one context built from the bars up to the decision (the bar before the decision day).
 * Research only: nothing here is part of `run()`.
 *
 * @module engine/chart/models
 * @import { Bar } from './series.js'
 * @import { ChartConfig } from './config.js'
 * @import { Swing, StructureEvent } from './structure.js'
 * @import { Level, Sweep } from './liquidity.js'
 * @import { DealingRange, Zone } from './zones.js'
 * @import { Divergence } from './divergence.js'
 */

import { chartConfig } from './config.js';
import { atr, monthlyPivots, periods, rsi, sma } from './series.js';
import { structure, swings } from './structure.js';
import { equalLows, priorLows, sweeps } from './liquidity.js';
import { dealingRange, fairValueGaps, optimalEntry, orderBlocks } from './zones.js';
import { divergences } from './divergence.js';

/**
 * @typedef {object} ChartContext
 * @property {ChartConfig} cfg
 * @property {Bar[]} bars        the window read: at most `lookbackBars`, ending at the decision bar
 * @property {number} last       index of the decision bar in `bars`
 * @property {number} close      its close
 * @property {number} atr        ATR at the decision bar
 * @property {Swing[]} swings
 * @property {StructureEvent[]} events
 * @property {'up' | 'down' | 'none'} trend
 * @property {Level[]} lows       swing lows not yet taken
 * @property {Level[]} pools      equal-low pools not yet taken
 * @property {Sweep[]} sweeps
 * @property {DealingRange | null} range
 * @property {DealingRange | null} weekRange
 * @property {Zone | null} ote
 * @property {Zone[]} blocks      order blocks and breakers
 * @property {Zone[]} gaps        fair value gaps
 * @property {'up' | 'down' | 'none'} weekBias
 * @property {'up' | 'down' | 'none'} monthBias
 * @property {{ p: number, s1: number, s2: number, known_from: number } | null} pivots
 * @property {number} sma20
 * @property {number} sma50
 * @property {number} sma200
 * @property {number} rsi
 * @property {Divergence[]} smt   divergences with the pair series, when one is given
 */

/**
 * Trend of weekly or monthly bars from their own structure.
 * @param {Bar[]} bars
 * @param {'week' | 'month'} unit
 * @param {string} decisionDate
 * @param {number} pivot
 * @param {ChartConfig} cfg
 */
function higher(bars, unit, decisionDate, pivot, cfg) {
  const p = periods(bars, unit, decisionDate);
  const sw = swings(p, pivot);
  return { bars: p, swings: sw, trend: structure(p, sw, atr(p, cfg.atrPeriod), cfg.displacementAtr).trend };
}

/**
 * Builds every detector reading for one fund at one decision.
 *
 * @param {Bar[]} all          the fund's cleaned daily bars, in date order (later bars are never read)
 * @param {number} asOf        index of the last bar that had closed before the decision day
 * @param {string} sleeve
 * @param {string} decisionDate  the decision day, YYYY-MM-DD (after the bar at asOf)
 * @param {Bar[]} [pair]       the other series for divergence, any length (read only up to the decision bar's date)
 * @returns {ChartContext}
 */
export function chartContext(all, asOf, sleeve, decisionDate, pair) {
  const cfg = chartConfig(sleeve);
  const bars = all.slice(Math.max(0, asOf + 1 - cfg.lookbackBars), asOf + 1);
  const last = bars.length - 1;
  const atrs = atr(bars, cfg.atrPeriod);
  const sw = swings(bars, cfg.pivot);
  const { events, trend } = structure(bars, sw, atrs, cfg.displacementAtr);
  const lows = priorLows(bars, sw);
  const pools = equalLows(bars, lows, atrs, cfg.equalLowsAtr);
  const closes = bars.map((b) => b.c);
  const week = higher(bars, 'week', decisionDate, cfg.weekPivot, cfg);
  const month = higher(bars, 'month', decisionDate, cfg.monthPivot, cfg);
  const until = bars[last].date;
  const pairBars = pair ? pair.filter((b) => b.date <= until).slice(-cfg.lookbackBars) : null;
  return {
    cfg, bars, last, close: bars[last].c, atr: atrs[last], swings: sw, events, trend,
    lows: lows.filter((l) => l.taken_at === null), pools: pools.filter((l) => l.taken_at === null),
    sweeps: sweeps(bars, [...lows, ...pools]),
    range: dealingRange(bars, sw), weekRange: dealingRange(week.bars, week.swings),
    ote: optimalEntry(bars, sw, cfg.oteHigh, cfg.oteLow),
    blocks: orderBlocks(bars, atrs, cfg.displacementAtr, cfg.obLookback),
    gaps: fairValueGaps(bars, atrs, cfg.fvgMinAtr),
    weekBias: week.trend, monthBias: month.trend, pivots: monthlyPivots(bars, decisionDate),
    sma20: sma(closes, 20)[last], sma50: sma(closes, 50)[last], sma200: sma(closes, 200)[last],
    rsi: rsi(closes, cfg.rsiPeriod)[last],
    smt: pairBars && pairBars.length ? divergences(bars, pairBars, cfg.smtBars) : [],
  };
}

/** @param {number[]} xs @param {number} below @returns {number | null} the highest value under `below` */
function highestBelow(xs, below) {
  const ok = xs.filter((x) => Number.isFinite(x) && x < below);
  return ok.length ? Math.max(...ok) : null;
}

/** @param {ChartContext} x */
const swingLow = (x) => { const p = highestBelow(x.lows.map((l) => l.price), x.close); return p === null ? null : p - 0.01; };
/** @param {ChartContext} x */
const orderBlock = (x) => highestBelow(x.blocks.filter((z) => z.dir === 'up' && z.kind === 'order_block' && z.revisited_at === null).map((z) => z.top), x.close);
/** @param {ChartContext} x */
const gap = (x) => highestBelow(x.gaps.filter((z) => z.dir === 'up' && z.revisited_at === null).map((z) => z.top), x.close);
/** @param {ChartContext} x */
const ote = (x) => (x.ote ? highestBelow([x.ote.top], x.close) : null);
/** @param {ChartContext} x */
const recentChoch = (x) => x.events.some((e) => e.kind === 'choch' && e.dir === 'up' && e.displacement && e.index > x.last - x.cfg.chochBars);

/**
 * @typedef {object} EntryModel
 * @property {string} id
 * @property {string} name
 * @property {string} rule   the rule in words
 * @property {(x: ChartContext) => number | null} level  the chart level, before the distance check; null = no level
 */

/** The candidate entry models, in the order listed before the first run. @type {EntryModel[]} */
export const ENTRY_MODELS = [
  { id: 'M1', name: 'Prior day low', rule: 'One cent under the low of the last bar.', level: (x) => x.bars[x.last].l - 0.01 },
  { id: 'M2', name: 'Swing-low liquidity', rule: 'One cent under the nearest swing low below the close that has not been taken.', level: swingLow },
  {
    id: 'M3', name: 'Equal-lows pool', rule: 'One cent under the nearest pool of equal lows below the close that has not been taken.',
    level: (x) => { const p = highestBelow(x.pools.map((l) => l.price), x.close); return p === null ? null : p - 0.01; },
  },
  { id: 'M4', name: 'Equilibrium', rule: 'In the dearer half of the daily dealing range, the midpoint. In the cheaper half, no level.', level: (x) => (x.range && x.range.half === 'premium' ? x.range.mid : null) },
  { id: 'M5', name: 'Optimal trade entry', rule: 'The 62% retracement of the latest up leg, while the leg holds.', level: ote },
  { id: 'M6', name: 'Order block', rule: 'The top of the nearest up order block below the close that has not been revisited.', level: orderBlock },
  { id: 'M7', name: 'Fair value gap', rule: 'The top of the nearest up fair value gap below the close that has not been revisited.', level: gap },
  { id: 'M8', name: 'Weekly bias, then liquidity', rule: 'Weekly trend up: no level. Otherwise the swing-low level (M2).', level: (x) => (x.weekBias === 'up' ? null : swingLow(x)) },
  {
    id: 'M9', name: 'ICT confluence',
    rule: 'Of the M2, M5, M6 and M7 levels, those in the cheaper half of the daily range; the highest of them, or the lowest when the weekly trend is down.',
    level: (x) => {
      if (!x.range) return null;
      const mid = x.range.mid;
      const c = [swingLow(x), ote(x), orderBlock(x), gap(x)].filter((v) => v !== null && v < mid).map(Number);
      if (!c.length) return null;
      return x.weekBias === 'down' ? Math.min(...c) : Math.max(...c);
    },
  },
  { id: 'M10', name: 'ATR pullback', rule: 'Half an average true range under the close.', level: (x) => x.close - x.cfg.pullbackAtr * x.atr },
  { id: 'M11', name: 'Classic supports', rule: 'The highest of the 20- and 50-day averages and the monthly pivot S1 below the close.', level: (x) => highestBelow([x.sma20, x.sma50, x.pivots ? x.pivots.s1 : NaN], x.close) },
  { id: 'M12', name: 'Structure wait', rule: 'Daily trend down with no change of character up, with displacement, in the last 10 bars: the swing-low level (M2). Otherwise no level.', level: (x) => (x.trend === 'down' && !recentChoch(x) ? swingLow(x) : null) },
];

/**
 * The limit an entry model gives: its level to the cent, only when the level is below the last close and no more
 * than `maxDistanceAtr` ATRs under it. Null means no chart limit, so the order is placed as today.
 * @param {EntryModel} model
 * @param {ChartContext} x
 * @returns {number | null}
 */
export function entryLimit(model, x) {
  const level = model.level(x);
  if (level === null || !Number.isFinite(level) || !(x.atr > 0)) return null;
  const limit = Math.round(level * 100) / 100;
  if (!(limit < x.close) || limit < x.close - x.cfg.maxDistanceAtr * x.atr) return null;
  return limit;
}

/**
 * Market regime from data known at the decision: up when the close and the 50-day average are both above the
 * 200-day average, down when both are below it, range otherwise; unknown before 200 bars.
 * @param {ChartContext} x
 * @returns {'up' | 'down' | 'range' | 'unknown'}
 */
export function regime(x) {
  if (!Number.isFinite(x.sma200) || !Number.isFinite(x.sma50)) return 'unknown';
  if (x.close > x.sma200 && x.sma50 > x.sma200) return 'up';
  if (x.close < x.sma200 && x.sma50 < x.sma200) return 'down';
  return 'range';
}

/**
 * The chart confluences the ICT grade counts, each true or false.
 * @param {ChartContext} x
 */
export function confluences(x) {
  const near = x.cfg.nearZoneAtr * x.atr;
  const firstVisit = (/** @type {Zone} */ z) => z.revisited_at === null || z.revisited_at > x.last - x.cfg.sweepBars;
  return {
    weekly_discount: !!x.weekRange && x.weekRange.half === 'discount',
    recent_sweep: x.sweeps.some((s) => s.index > x.last - x.cfg.sweepBars),
    at_zone: [...x.blocks, ...x.gaps].some((z) => z.dir === 'up' && z.known_from < x.last && z.filled_at === null && firstVisit(z) && x.close >= z.bottom && x.close <= z.top + near),
    divergence: x.smt.some((d) => d.dir === 'up' && d.known_from > x.last - x.cfg.sweepBars),
    change_of_character: recentChoch(x),
  };
}

/**
 * @typedef {object} GradeModel
 * @property {string} id
 * @property {string} name
 * @property {string} rule
 * @property {(x: ChartContext) => number} grade  0 = none, 1 Good, 2 Very good, 3 Exceptional
 */

/** The candidate opportunity grades. @type {GradeModel[]} */
export const GRADE_MODELS = [
  {
    id: 'G1', name: 'ICT confluence grade',
    rule: 'Count of: weekly discount, a sweep in the last 3 bars, at a fresh up order block or fair value gap, an up divergence with the pair, a change of character up with displacement. 2 = Good, 3 = Very good, 4 or more = Exceptional.',
    grade: (x) => { const n = Object.values(confluences(x)).filter(Boolean).length; return n >= 4 ? 3 : n === 3 ? 2 : n === 2 ? 1 : 0; },
  },
  {
    id: 'G2', name: 'Classic RSI grade', rule: 'RSI(14) at or under 30 = Good, 25 = Very good, 20 = Exceptional.',
    grade: (x) => x.cfg.rsiGrades.filter((t) => x.rsi <= t).length,
  },
];
