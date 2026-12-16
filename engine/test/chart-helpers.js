// Shared builders for the chart detector tests. Everything here is made up: no real fund, price or date.

/** @typedef {import('../chart/series.js').Bar} Bar */
/** @typedef {import('../chart/structure.js').Swing} Swing */
/** @typedef {import('../chart/models.js').ChartContext} ChartContext */

/**
 * A calendar date, `i` days after Monday 4 Jan 2027.
 * @param {number} i
 * @returns {string}
 */
export const dayAt = (i) => new Date(Date.UTC(2027, 0, 4 + i)).toISOString().slice(0, 10);

/**
 * The `i`th weekday (Monday to Friday) from Monday 1 Jan 2024.
 * @param {number} i
 * @returns {string}
 */
export function weekdayAt(i) {
  const d = new Date(Date.UTC(2024, 0, 1 + Math.floor(i / 5) * 7 + (i % 5)));
  return d.toISOString().slice(0, 10);
}

/**
 * A bar on the `i`th calendar day.
 * @param {number} i
 * @param {number} o
 * @param {number} h
 * @param {number} l
 * @param {number} c
 * @param {Partial<Bar>} [over]
 * @returns {Bar}
 */
export const bar = (i, o, h, l, c, over = {}) => ({ date: dayAt(i), o, h, l, c, ...over });

/**
 * A bar whose only interesting numbers are its low and its close (open in the middle, high above both).
 * @param {number} i
 * @param {number} l
 * @param {number} c
 * @returns {Bar}
 */
export const lowClose = (i, l, c) => bar(i, c, Math.max(l, c) + 1, l, c);

/**
 * A swing with its known-from bar, as `swings` would give it.
 * @param {'high' | 'low'} type
 * @param {number} index
 * @param {number} price
 * @param {number} knownFrom
 * @returns {Swing}
 */
export const swing = (type, index, price, knownFrom) => ({ type, index, price, known_from: knownFrom });

/**
 * A list of equal numbers, for an average-true-range series set by hand.
 * @param {number} n
 * @param {number} value
 * @returns {number[]}
 */
export const flat = (n, value) => new Array(n).fill(value);

/**
 * A small seeded random generator (mulberry32): the same seed always gives the same numbers, in 0 to 1.
 * @param {number} seed
 * @returns {() => number}
 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A made-up random-walk series on weekdays: each close moves up to 2% from the one before, with an intraday range.
 * @param {number} seed
 * @param {number} count
 * @param {number} [start]  first close
 * @returns {Bar[]}
 */
export function walk(seed, count, start = 100) {
  const rand = mulberry32(seed);
  /** @type {Bar[]} */
  const out = [];
  let prev = start;
  for (let i = 0; i < count; i++) {
    const o = prev * (1 + (rand() - 0.5) * 0.01);
    const c = o * (1 + (rand() - 0.5) * 0.04);
    const h = Math.max(o, c) * (1 + rand() * 0.012);
    const l = Math.min(o, c) * (1 - rand() * 0.012);
    out.push({ date: weekdayAt(i), o, h, l, c, v: 1000 + Math.floor(rand() * 500) });
    prev = c;
  }
  return out;
}
