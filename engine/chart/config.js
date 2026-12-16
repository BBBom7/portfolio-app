/**
 * Every threshold the chart detectors and the candidate entry models use, by sleeve, in one place.
 *
 * The three sleeves start from the same values on purpose: every distance is measured in the fund's own average
 * true range, so a calmer fund gets tighter levels without a separate number. A sleeve gets its own value only
 * when research shows it helps, and the change is recorded with its reason.
 *
 * Research only: nothing here is read by `run()`.
 *
 * @module engine/chart/config
 */

/**
 * @typedef {object} ChartConfig
 * @property {number} pivot            bars on each side of a daily swing high or low
 * @property {number} weekPivot        bars on each side of a weekly swing
 * @property {number} monthPivot       bars on each side of a monthly swing
 * @property {number} atrPeriod        average true range length, in bars (Wilder)
 * @property {number} rsiPeriod        relative strength length, in bars (Wilder)
 * @property {number} displacementAtr  a candle body at least this many ATRs is a displacement move
 * @property {number} equalLowsAtr     swing lows within this many ATRs of each other are equal lows
 * @property {number} fvgMinAtr        a fair value gap smaller than this many ATRs is ignored
 * @property {number} obLookback       bars searched back from a displacement candle for its order block
 * @property {number} sweepBars        a sweep in the last this many bars counts as recent
 * @property {number} chochBars        a change of character in the last this many bars counts as recent
 * @property {number} smtBars          bars compared for a divergence between two series
 * @property {number} maxDistanceAtr   an entry level further than this many ATRs below the last close is not used
 * @property {number} pullbackAtr      the classic pullback model's distance below the last close, in ATRs
 * @property {number} nearZoneAtr      a close within this many ATRs above a zone counts as at the zone
 * @property {number} oteHigh          the shallow edge of the optimal trade entry, as a retracement fraction
 * @property {number} oteLow           the deep edge of the optimal trade entry, as a retracement fraction
 * @property {number[]} rsiGrades      RSI at or under each value earns grade 1, 2, 3 in the classic grade
 * @property {number} lookbackBars     detectors read at most this many of the latest bars
 */

/** @type {ChartConfig} */
const BASE = {
  pivot: 3,
  weekPivot: 2,
  monthPivot: 1,
  atrPeriod: 14,
  rsiPeriod: 14,
  displacementAtr: 1,
  equalLowsAtr: 0.25,
  fvgMinAtr: 0.1,
  obLookback: 10,
  sweepBars: 3,
  chochBars: 10,
  smtBars: 20,
  maxDistanceAtr: 2,
  pullbackAtr: 0.5,
  nearZoneAtr: 0.5,
  oteHigh: 0.62,
  oteLow: 0.79,
  rsiGrades: [30, 25, 20],
  lookbackBars: 400,
};

/** Thresholds by sleeve. @type {Readonly<Record<string, ChartConfig>>} */
export const CHART_CONFIG = Object.freeze({
  Core: Object.freeze({ ...BASE }),
  Growth: Object.freeze({ ...BASE }),
  Theme: Object.freeze({ ...BASE }),
});

/**
 * The rare-discount grades' numbers: how rare a fall is in a fund's own history and in the market's. Fixed before
 * any real bar was read, from plain rarity: 90, 95 and 99 percent of days; 1.5, 2.0 and 2.5 normal moves; 10% and
 * 20% under the market's record (a correction and a bear market) and 30%, the next step of the same size.
 * Research only: nothing here is read by `run()`.
 *
 * @typedef {object} DiscountConfig
 * @property {number} yearBars           the fall is read from the highest close of this many bars
 * @property {number} minReadings        a fall is ranked only against at least this many earlier readings
 * @property {readonly number[]} rarityCuts  the rank, in percent, that earns grade 1, 2, 3
 * @property {number} turnBars           a turn is a close above the highest close of this many bars before it
 * @property {number} turnHoldBars       the turn grade takes the best rarity grade of this many days
 * @property {readonly number[]} marketCuts  the market's fall from its record, in percent, for grade 1, 2, 3
 * @property {number} marketGate         the market grade's floor for the combined grade, in percent
 * @property {number} volBars            daily changes in the normal volatility
 * @property {number} volGapBars         the normal volatility ends this many bars before the last bar
 * @property {number} monthBars          trading days in a month, to scale the normal volatility
 * @property {number} quarterBars        trading days in three months
 * @property {readonly number[]} volCuts     drops of this many normal moves earn grade 1, 2, 3
 * @property {number} todayMinBars       today's grade is read from a series with at least this many bars
 * @property {number} todayLookbackBars  today's grade reads at most this many of the latest bars
 */

/** @type {Readonly<DiscountConfig>} */
export const DISCOUNT = Object.freeze({
  yearBars: 252,
  minReadings: 756,
  rarityCuts: Object.freeze([90, 95, 99]),
  turnBars: 10,
  turnHoldBars: 20,
  marketCuts: Object.freeze([10, 20, 30]),
  marketGate: 10,
  volBars: 252,
  volGapBars: 63,
  monthBars: 21,
  quarterBars: 63,
  volCuts: Object.freeze([1.5, 2, 2.5]),
  todayMinBars: 60,
  todayLookbackBars: 130,
});

/** Grade names for opportunities, by grade. */
export const GRADE_NAMES = ['', 'Good', 'Very good', 'Exceptional'];

/**
 * London and New York cash sessions, in each city's own clock. The London close is the end of continuous
 * trading; the plan's buying window (14:30 to 16:15 London) sits inside the overlap.
 */
export const SESSIONS = Object.freeze({
  london: { zone: 'Europe/London', open: '08:00', close: '16:30' },
  newYork: { zone: 'America/New_York', open: '09:30', close: '16:00' },
});

/**
 * The thresholds for a sleeve; an unknown sleeve gets the theme values, as Dip watch does.
 * @param {string} sleeve
 * @returns {ChartConfig}
 */
export function chartConfig(sleeve) {
  return CHART_CONFIG[sleeve] || CHART_CONFIG.Theme;
}
