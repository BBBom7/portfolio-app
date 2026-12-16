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
