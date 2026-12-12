/**
 * Ticker pills: a fund is shown as its ticker, in white, inside a pill of the fund's own color. The pill
 * identifies a fund and means nothing else. The colors are generic. Which fund gets which is a data file
 * (data/badges.json), because a fund list is personal.
 *
 * @module app/views/pill
 */
import { h } from '../dom.js';

/** The pill colors, by name. Their values are tokens: css/tokens.css. */
export const HUES = ['blue', 'indigo', 'teal', 'green', 'cyan', 'purple', 'rose', 'amber', 'olive', 'emerald', 'red', 'magenta', 'violet'];

/**
 * A fund's color. A fund the file does not name, or one given a color the app cannot draw, gets none: its
 * pill is the plain one.
 *
 * @param {string} ticker
 * @param {{ funds?: Record<string, { color?: string }> } | null | undefined} file  data/badges.json
 * @returns {string | null}
 */
export function hueFor(ticker, file) {
  const fund = file?.funds && Object.hasOwn(file.funds, ticker) ? file.funds[ticker] : null;
  return fund?.color && HUES.includes(fund.color) ? fund.color : null;
}

/**
 * A fund's pill. The same on a light surface, on Today's ink card and in the dark color scheme.
 *
 * @param {string} ticker
 * @param {Parameters<typeof hueFor>[1]} file  data/badges.json
 * @returns {HTMLElement} the ticker, as text a screen reader reads
 */
export function pill(ticker, file) {
  const hue = hueFor(ticker, file) ?? 'plain';
  return h('span', { class: 'ticker-pill', 'data-pill': ticker, 'data-hue': hue, text: ticker, vars: { '--pill-fill': `var(--pill-${hue})` } });
}

/**
 * A fund as it is named in a row: its pill, then its name in the quiet color.
 *
 * @param {Node | null | undefined} mark   the fund's pill
 * @param {string | null | undefined} [label]  the fund's name
 * @param {...(Node | null | false | undefined)} more  anything else on the same line
 * @returns {HTMLElement}
 */
export function fundId(mark, label, ...more) {
  return h('span', { class: 'fund-id' }, mark ?? null, label ? h('span', { class: 'fund-label', text: label }) : null, ...more);
}
