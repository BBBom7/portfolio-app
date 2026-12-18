/**
 * A fund's logo tile (B, 18 Dec 2026, in place of the ticker pill): a rounded square in the fund's own color, lit
 * from above, holding a white mark. The ticker is always written beside or under it, so no mark needs a key. The
 * colors and the marks are generic. Which fund gets which color is a data file (data/badges.json) and which mark is
 * in the owner's fund details, because a fund list is personal.
 *
 * @module app/views/tile
 */
import { h, s } from '../dom.js';
import { MARKS, markFor } from '../marks.js';

/** The fund colors, by name. Their values are tokens: css/tokens.css. */
export const HUES = ['blue', 'indigo', 'teal', 'green', 'cyan', 'purple', 'rose', 'amber', 'olive', 'emerald', 'red', 'magenta', 'violet'];

/**
 * A fund's color. A fund the file does not name, or one given a color the app cannot draw, gets none: its
 * tile is the plain one.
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
 * A mark as a drawing, in the color of the text around it.
 * @param {string} name  a name in MARKS
 * @returns {SVGElement}
 */
export function markDrawing(name) {
  return s('svg', { class: 'mark-art', viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
    MARKS[name].shapes.map(([tag, attrs, how]) => s(tag, { ...attrs, class: how === 'line' ? 'mark-line' : null, 'fill-rule': how === 'evenodd' ? 'evenodd' : null })));
}

/**
 * What a tile needs to know about the funds: their colors, their chosen marks and their groups.
 * @typedef {object} TileData
 * @property {Parameters<typeof hueFor>[1]} badges                      data/badges.json
 * @property {Record<string, { mark?: unknown }> | null} [details]      the fund details by ticker
 * @property {Array<{ ticker: string, sleeve?: string }> | null} [plan] for each fund's group
 */

/**
 * A fund's tile. The same on a light surface, on the ink card and in the dark color scheme. It is a picture beside
 * the fund's written ticker, so a screen reader skips it.
 *
 * @param {string} ticker
 * @param {TileData} data
 * @param {number} [size]  its side in pixels, from 28 to 48
 * @returns {HTMLElement}
 */
export function tile(ticker, data, size = 36) {
  const hue = hueFor(ticker, data.badges) ?? 'plain';
  const mark = markFor(ticker, data.details, data.plan?.find((p) => p.ticker === ticker)?.sleeve);
  return h('span', { class: 'tile', 'data-tile': ticker, 'data-hue': hue, 'data-mark': mark, 'aria-hidden': 'true', vars: { '--tile-color': `var(--fund-${hue})`, '--tile-size': `${size}px` } }, markDrawing(mark));
}

/**
 * A fund as it is named in a row: its tile, its ticker, then its name in the quiet color.
 *
 * @param {Node | null | undefined} mark   the fund's tile
 * @param {string} ticker
 * @param {string | null | undefined} [label]  the fund's name
 * @param {...(Node | null | false | undefined)} more  anything else on the same line
 * @returns {HTMLElement}
 */
export function fundId(mark, ticker, label, ...more) {
  return h('span', { class: 'fund-id' }, mark ?? null,
    h('span', { class: 'fund-names' }, h('strong', { class: 'ticker', 'data-ticker': ticker, text: ticker }), label ? h('span', { class: 'fund-label', text: label }) : null),
    ...more);
}
