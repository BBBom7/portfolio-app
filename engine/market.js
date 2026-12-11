/**
 * Market mood: how far the S&P 500 is below its record high.
 *
 * @module engine/market
 * @import { MarketRow, Temp } from './types.js'
 */

/**
 * Normal above −10%, dip from −10%, deep dip from −20%. Unknown when the close or the record is missing.
 *
 * @param {MarketRow[]} market  rows with ticker SPX (close and high_all) and VIX (close)
 * @returns {Temp[]}
 */
export function temp(market) {
  /** @type {Partial<MarketRow>} */
  const spx = market.find((r) => r.ticker === 'SPX') || {};
  /** @type {Partial<MarketRow>} */
  const vix = market.find((r) => r.ticker === 'VIX') || {};
  const off = spx.close != null && spx.high_all ? (spx.close / spx.high_all - 1) * 100 : null;
  const state = off == null ? null : off <= -20 ? 'deep' : off <= -10 ? 'dip' : 'normal';
  return [{ spx_off_high: off, vix: vix.close ?? null, state }];
}
