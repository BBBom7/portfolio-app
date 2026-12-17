/**
 * Which prices a value is at (B, 17 Dec 2026): "Live at 19:13", the latest trade among the owned funds whose live
 * price counts, on the phone's own clock, or "Close on 16 Dec", the last stored close. Today and Portfolio say it the
 * same way.
 *
 * @module app/views/stamp
 */
import { dayShort } from '../format.js';
import { liveTime } from '../live.js';

/** @import { LiveView } from '../../../engine/live-value.js' */
/** @import { LivePrice } from '../live.js' */

/**
 * @param {LiveView} figures
 * @param {Record<string, LivePrice>} livePrices  the sheet's rows, for each one's moment
 * @param {Date | number} now
 * @param {string | null} asOf  the stored prices' close date, when the figures name none
 * @returns {{ text: string, latest: number | null }}  `latest`: the moment of the latest live trade that counts
 */
export function priceStamp(figures, livePrices, now, asOf) {
  const latest = figures.counted.reduce((m, t) => Math.max(m, livePrices[t]?.at ?? -Infinity), -Infinity);
  return figures.day !== null && latest > -Infinity
    ? { text: `Live at ${liveTime(latest, now)}`, latest }
    : { text: `Close on ${dayShort(figures.last ?? asOf)}`, latest: null };
}
