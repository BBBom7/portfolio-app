/**
 * Daily bars and what is read straight from them: weekly and monthly bars from finished periods only, moving
 * averages, average true range, relative strength and monthly pivot supports.
 *
 * A bar's open can be flagged unusable (`open_ok: false`) by the research cleaning step; its value is kept,
 * but nothing here reads it.
 *
 * @module engine/chart/series
 */

/**
 * @typedef {object} Bar
 * @property {string} date   YYYY-MM-DD, the trading day
 * @property {number} o
 * @property {number} h
 * @property {number} l
 * @property {number} c
 * @property {number} [v]
 * @property {boolean} [open_ok]  false when the open is a known bad print
 */

/**
 * @typedef {Bar & { known_from: number }} PeriodBar  a weekly or monthly bar; known_from is the index of its last daily bar
 */

/** @param {Bar} b @returns {boolean} */
export const openOk = (b) => b.open_ok !== false;

/**
 * The open to read for a bar: its own open when usable, else the previous close, else its close.
 * @param {Bar[]} bars
 * @param {number} i
 */
export function openOf(bars, i) {
  const b = bars[i];
  if (openOk(b)) return b.o;
  return i > 0 ? bars[i - 1].c : b.c;
}

/**
 * The Monday of a date's week, as YYYY-MM-DD.
 * @param {string} date
 */
export function weekKey(date) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** @param {string} date */
export const monthKey = (date) => date.slice(0, 7);

/**
 * Weekly or monthly bars from daily bars, keeping only the periods that had finished before the decision day:
 * a period counts only when its key is earlier than the decision day's own period. A week still forming on the
 * decision day is left out.
 *
 * @param {Bar[]} bars
 * @param {'week' | 'month'} unit
 * @param {string} decisionDate  the day the decision is for (YYYY-MM-DD)
 * @returns {PeriodBar[]}
 */
export function periods(bars, unit, decisionDate) {
  const key = unit === 'week' ? weekKey : monthKey;
  const cut = key(decisionDate);
  /** @type {PeriodBar[]} */
  const out = [];
  let current = '';
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const k = key(b.date);
    if (k >= cut) break;
    if (k !== current) {
      out.push({ date: b.date, o: openOf(bars, i), h: b.h, l: b.l, c: b.c, v: b.v || 0, known_from: i });
      current = k;
    } else {
      const p = out[out.length - 1];
      p.h = Math.max(p.h, b.h);
      p.l = Math.min(p.l, b.l);
      p.c = b.c;
      p.v = (p.v || 0) + (b.v || 0);
      p.known_from = i;
    }
  }
  return out;
}

/**
 * Simple moving average; NaN until n values exist.
 * @param {number[]} xs
 * @param {number} n
 * @returns {number[]}
 */
export function sma(xs, n) {
  const out = new Array(xs.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += xs[i];
    if (i >= n) sum -= xs[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

/**
 * Average true range (Wilder): the first value is the mean of the first n true ranges, then each is
 * (previous × (n − 1) + true range) ÷ n. NaN until then.
 * @param {Bar[]} bars
 * @param {number} n
 * @returns {number[]}
 */
export function atr(bars, n) {
  const out = new Array(bars.length).fill(NaN);
  let acc = 0;
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const tr = i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c));
    if (i < n) {
      acc += tr;
      if (i === n - 1) out[i] = acc / n;
    } else {
      out[i] = (out[i - 1] * (n - 1) + tr) / n;
    }
  }
  return out;
}

/**
 * Relative strength index (Wilder) on closes; NaN until n changes exist. 100 when nothing fell.
 * @param {number[]} closes
 * @param {number} n
 * @returns {number[]}
 */
export function rsi(closes, n) {
  const out = new Array(closes.length).fill(NaN);
  let up = 0, down = 0;
  for (let i = 1; i < closes.length; i++) {
    const ch = closes[i] - closes[i - 1];
    const u = Math.max(ch, 0), d = Math.max(-ch, 0);
    if (i <= n) {
      up += u / n;
      down += d / n;
    } else {
      up = (up * (n - 1) + u) / n;
      down = (down * (n - 1) + d) / n;
    }
    if (i >= n) out[i] = down === 0 ? 100 : 100 - 100 / (1 + up / down);
  }
  return out;
}

/**
 * Monthly pivot supports from the last finished month: P = (H + L + C) ÷ 3, S1 = 2P − H, S2 = P − (H − L).
 * @param {Bar[]} bars
 * @param {string} decisionDate
 * @returns {{ p: number, s1: number, s2: number, known_from: number } | null}
 */
export function monthlyPivots(bars, decisionDate) {
  const months = periods(bars, 'month', decisionDate);
  const m = months[months.length - 1];
  if (!m) return null;
  const p = (m.h + m.l + m.c) / 3;
  return { p, s1: 2 * p - m.h, s2: p - (m.h - m.l), known_from: m.known_from };
}
