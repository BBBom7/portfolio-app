/**
 * How amounts, share counts, percentages and dates are written on every screen. Dates read DD MMM YYYY.
 *
 * @module app/format
 */

export const MISSING = 'Not available';
const MINUS = '\u2212';

/** @param {unknown} n @returns {n is number} */
const usable = (n) => typeof n === 'number' && Number.isFinite(n);

/**
 * @param {number | null | undefined} n
 * @param {number} [digits]
 */
export function usd(n, digits = 2) {
  if (!usable(n)) return MISSING;
  const rounded = Number(n.toFixed(digits));
  const text = Math.abs(rounded).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits });
  return rounded < 0 ? MINUS + text : text;
}

/** @param {number | null | undefined} n */
export const shares = (n) => (usable(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 4 }) : MISSING);

/**
 * A change in percent, always with its sign.
 * @param {number | null | undefined} n
 */
export function percent(n) {
  if (!usable(n)) return MISSING;
  const rounded = Number(n.toFixed(1));
  return `${rounded < 0 ? MINUS : '+'}${Math.abs(rounded).toFixed(1)}%`;
}

/**
 * A share of the whole in percent, without a sign.
 * @param {number | null | undefined} n
 */
export const weight = (n) => (usable(n) ? `${n.toFixed(1)}%` : MISSING);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * @param {string | null | undefined} iso  YYYY-MM-DD
 * @returns {string} DD MMM YYYY
 */
export function day(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m && MONTHS[Number(m[2]) - 1] ? `${m[3]} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : MISSING;
}

/**
 * A day under a heading that already names its month and year.
 * @param {string | null | undefined} iso  YYYY-MM-DD
 * @returns {string} DD MMM
 */
export function dayShort(iso) {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m && MONTHS[Number(m[1]) - 1] ? `${m[2]} ${MONTHS[Number(m[1]) - 1]}` : MISSING;
}

/**
 * The first and last day of a span, as two labels: with the year when the two fall in different years, so a year's
 * span does not read "16 Dec" to "17 Dec" (B, 18 Dec 2026).
 * @param {string} from  YYYY-MM-DD
 * @param {string} to    YYYY-MM-DD
 * @returns {[string, string]}
 */
export function daySpan(from, to) {
  return from.slice(0, 4) === to.slice(0, 4) ? [dayShort(from), dayShort(to)] : [day(from), day(to)];
}

/**
 * @param {string | null | undefined} iso  a moment, ISO 8601
 * @param {string} [zone]  defaults to the phone's own time zone
 * @returns {string} DD MMM YYYY, HH:MM
 */
export function dayTime(iso, zone) {
  const at = new Date(iso ?? NaN);
  if (Number.isNaN(at.getTime())) return MISSING;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at);
  /** @param {string} type */
  const p = (type) => parts.find((x) => x.type === type)?.value ?? '';
  return `${day(`${p('year')}-${p('month')}-${p('day')}`)}, ${p('hour')}:${p('minute')}`;
}
