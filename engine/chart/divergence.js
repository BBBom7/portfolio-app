/**
 * Divergence between two series (smart money technique, SMT). The pair is always an input: which two series are
 * compared is the caller's choice, never a constant here.
 *
 * On the dates both series trade, a series makes a lower low when its low is below every low of its previous
 * n bars, and a higher high when its high is above every high of its previous n bars.
 * - Up divergence: one series makes a lower low and the other does not.
 * - Down divergence: one series makes a higher high and the other does not.
 *
 * @module engine/chart/divergence
 * @import { Bar } from './series.js'
 */

/**
 * @typedef {object} Divergence
 * @property {'up' | 'down'} dir
 * @property {'a' | 'b'} leader     the series that made the new extreme
 * @property {string} date
 * @property {number} known_from    index of that date in series a
 */

/**
 * @param {Bar[]} a
 * @param {Bar[]} b
 * @param {number} n
 * @returns {Divergence[]}
 */
export function divergences(a, b, n) {
  const bIndex = new Map(b.map((x, i) => [x.date, i]));
  /** @type {Array<[number, number]>} */
  const pairs = [];
  a.forEach((x, i) => { const j = bIndex.get(x.date); if (j !== undefined) pairs.push([i, j]); });
  /** @type {Divergence[]} */
  const out = [];
  for (let t = n; t < pairs.length; t++) {
    const prev = pairs.slice(t - n, t);
    const [ia, ib] = pairs[t];
    const aLow = a[ia].l < Math.min(...prev.map(([i]) => a[i].l));
    const bLow = b[ib].l < Math.min(...prev.map(([, j]) => b[j].l));
    const aHigh = a[ia].h > Math.max(...prev.map(([i]) => a[i].h));
    const bHigh = b[ib].h > Math.max(...prev.map(([, j]) => b[j].h));
    const date = a[ia].date;
    if (aLow !== bLow) out.push({ dir: 'up', leader: aLow ? 'a' : 'b', date, known_from: ia });
    if (aHigh !== bHigh) out.push({ dir: 'down', leader: aHigh ? 'a' : 'b', date, known_from: ia });
  }
  return out;
}
