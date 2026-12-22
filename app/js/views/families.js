/**
 * Families: the three sleeves, each with a color of its own (B, 13 Dec 2026). On Portfolio (B, 18 Dec 2026, draft G)
 * a family is a heading with a dot in its color, its share, target and gap, over its funds' cards, and the mix is two
 * bars of the families' colors. A family's color follows its sleeve key, never its place or its label, so a renamed
 * sleeve keeps its color. In a fund's card the family's color is its tile and its bar.
 * Today's "Portfolio mix" row names the family furthest under its target from the same rows.
 *
 * @module app/views/families
 */
import { h } from '../dom.js';
import { usd, percent, weight, dayShort } from '../format.js';
import { targetBar } from '../chart.js';
import { gapText, gapSide, shareScale } from './bars.js';
import { explain } from './figure.js';
import { SLEEVES } from '../../../engine/sleeves.js';

/** @import { Behind } from './figure.js' */
/** @import { Position, Result, SleeveLabel } from '../../../engine/types.js' */

/** The color of each family, by its sleeve key. A fund whose sleeve is none of these is drawn in the plain color. */
export const FAMILY = /** @type {Record<string, string>} */ ({ Core: 'core', Growth: 'growth', Theme: 'theme' });

/** @param {string} key a sleeve key */
export const familyName = (key) => (Object.hasOwn(FAMILY, key) ? FAMILY[key] : 'other');

/** The custom properties that color one family's parts. @param {string} key */
export function familyVars(key) {
  const f = familyName(key);
  return { '--family': `var(--family-${f})` };
}

/** @param {() => Behind} behind */
const opens = (behind) => (/** @type {Event} */ e) => explain(behind(), /** @type {HTMLElement} */ (e.currentTarget));

/**
 * A weight against its target as a bar, the target a line across it, on the scale every share is drawn to.
 * @param {number} w @param {number} target
 */
function bar(w, target) {
  const b = targetBar({ weight: w, target }, shareScale({ weight: w, target }));
  return h('span', { class: 'target-bar', role: 'img', 'aria-label': `${weight(w)} of the portfolio, against a target of ${weight(target)}.`, vars: { '--fill': `${b.fill}%`, '--mark': `${b.mark}%` } },
    h('span', { class: 'bar-track' }), h('span', { class: 'bar-fill' }), h('span', { class: 'bar-mark' }));
}

/**
 * @typedef {object} FamilyRow
 * @property {string} key      the sleeve key: Core, Growth or Theme
 * @property {string} label    the owner's name for it
 * @property {number} weight   percent of the portfolio
 * @property {number} target   percent of the portfolio
 * @property {number | null} gapUsd  dollars under (positive) or over (negative) the target
 * @property {number} count    funds in it
 * @property {() => Behind} behind
 */

/**
 * The families, as the result gives them: each sleeve's weight, target and gap, and the sheet behind it, which
 * lists the family's funds. Portfolio's bands and Today's mix row both read these, so the two always agree.
 * @param {Result} result
 * @param {SleeveLabel[] | null} [families]  the sleeves' keys and labels, in the order the result gives them
 * @param {string | null} [asOf]  the close the result's money is at: named in the sheet, beside fund cards at the live
 *   prices (17 Dec 2026)
 * @returns {{ rows: FamilyRow[], other: { weight: number, target: number } | null }} `other`: the funds in none of the families, when there are any
 */
export function familyRows(result, families, asOf = null) {
  const total = result.summary[0].total, keys = (families ?? SLEEVES).map((f) => f.key);
  const rows = result.sleeves.map((s, i) => {
    const key = keys[i] ?? '', gap = total > 0 ? (s.target - s.weight) / 100 * total : null;
    const funds = result.positions.filter((p) => p.sleeve === key);
    return { key, label: s.sleeve, weight: s.weight, target: s.target, gapUsd: gap, count: funds.length,
      behind: () => ({ title: s.sleeve, inputs: /** @type {Array<[string, string]>} */ ([
        [asOf ? `Value at the ${dayShort(asOf)} close` : 'Value', usd(s.value)], ['Weight', weight(s.weight)], ['Target', weight(s.target)], ['Gap', gapText(gap)],
        ...funds.map((p) => /** @type {[string, string]} */ ([p.label ? `${p.ticker} ${p.label}` : p.ticker, `${usd(p.value)}, ${weight(p.weight)}`])),
      ]), note: asOf ? `Values, weights and gaps at the ${dayShort(asOf)} close, as the orders use them.` : undefined, rule: 'sleeves' }) };
  });
  const grouped = new Set(keys), loose = result.positions.filter((p) => !grouped.has(p.sleeve));
  const other = loose.length > 0 ? { weight: loose.reduce((s, p) => s + p.weight, 0), target: loose.reduce((s, p) => s + p.target, 0) } : null;
  return { rows, other };
}

/**
 * A family's heading on Portfolio (B, 18 Dec 2026, draft G): a dot in its color and its name, its share against its
 * target, and its gap in dollars under them. A gap under the target is in the text color, because that is where the
 * monthly money goes; over or on it, quiet. It opens the family's sheet.
 * @param {FamilyRow} r
 * @returns {HTMLElement}
 */
export function familyHead(r) {
  const gap = gapText(r.gapUsd);
  return h('button', { type: 'button', class: 'family-head', 'data-family': familyName(r.key), 'data-row': `sleeve-${r.label}`, 'aria-haspopup': 'dialog', vars: familyVars(r.key), onclick: opens(r.behind) },
    h('span', { class: 'family-head-top' },
      h('span', { class: 'family-title' }, h('i', { class: 'family-dot', 'aria-hidden': 'true' }), h('strong', { class: 'family-head-name', text: r.label })),
      h('span', { class: 'family-share' }, h('strong', { text: weight(r.weight) }), h('small', { text: `Target ${weight(r.target)}` }))),
    gap && h('span', { class: 'family-gap', 'data-gap': gapSide(r.gapUsd), text: gap }));
}

const MINUS = '\u2212';
/** A share against its target, in words. @param {{ weight: number, target: number }} p */
const shareWords = (p) => (p.target > 0 ? `${weight(p.weight)} of ${weight(p.target)}` : `${weight(p.weight)}, no target`);
/** The gap on the right of a card: its dollars over which side of the target it is on. @param {number | null | undefined} gapUsd */
function gapSideLines(gapUsd) {
  const side = gapSide(gapUsd);
  if (side === null) return null;
  return h('span', { class: 'fund-side', 'data-gap': side }, side === 'on' ? h('small', { text: 'On target' }) : [h('strong', { text: usd(Math.abs(Number(gapUsd)), 0) }), h('small', { text: `${side} target` })]);
}

/**
 * One fund on Portfolio, on two lines (B, 22 Dec 2026): its tile; its ticker and name over its share as a bar against
 * the target; its value over its gain. A fund not bought yet says so, with its target and its gap, and no bar. The card
 * opens the fund's own page, which has its shares, its price and its gap.
 * @param {object} o
 * @param {Position} o.p
 * @param {Node | null} o.tile
 * @param {() => void} o.onOpen  opens the fund's own page
 * @returns {HTMLElement}
 */
export function fundCard({ p, tile, onOpen }) {
  const owned = p.shares > 0, gain = p.gain ?? null, none = gain == null || Math.abs(gain) < 0.005;
  return h('li', { class: 'fund-card', 'data-row': p.ticker, 'data-holding': p.ticker, 'data-family': familyName(p.sleeve), 'data-owned': owned ? '' : null, vars: familyVars(p.sleeve) },
    h('button', { type: 'button', class: 'fund-button', onclick: () => onOpen() }, tile,
      h('span', { class: 'fund-lines' },
        h('span', { class: 'fund-names' }, h('strong', { class: 'ticker', 'data-ticker': p.ticker, text: p.ticker }), p.label ? h('span', { class: 'fund-label', text: p.label }) : null),
        owned
          ? h('span', { class: 'fund-share' }, bar(p.weight, p.target), h('small', { class: 'fund-weight', text: shareWords(p) }))
          : h('small', { 'data-extra': '', text: `Not bought yet, target ${weight(p.target)}` })),
      owned
        ? h('span', { class: 'fund-side' }, h('strong', { 'data-value': '', text: usd(p.value) }), gain != null && h('small', { class: none ? null : gain < 0 ? 'loss' : 'gain', 'data-gain': '', text: none ? usd(0) : `${gain < 0 ? MINUS : '+'}${usd(Math.abs(gain))}` }))
        : gapSideLines(p.gap_usd)));
}

/**
 * The funds of a family not bought yet, as one card (B, 22 Dec 2026): their tiles and tickers, and how far under their
 * targets they are together. It opens the list of them, each opening its own page.
 * @param {object} o
 * @param {Position[]} o.funds
 * @param {string} o.family  a sleeve key
 * @param {(ticker: string, size?: number) => Node | null} o.tile
 * @param {(ticker: string) => void} o.onFund  opens a fund's own page
 * @returns {HTMLElement}
 */
export function waitingCard({ funds, family, tile, onFund }) {
  const under = funds.reduce((sum, p) => sum + Math.max(0, p.gap_usd ?? 0), 0), names = funds.map((p) => p.ticker).join(', ');
  return h('li', { class: 'fund-card', 'data-waiting': '', 'data-family': familyName(family) },
    h('button', {
      type: 'button', class: 'fund-button shared', 'aria-haspopup': 'dialog',
      onclick: (/** @type {Event} */ e) => explain({
        title: 'Not bought yet', inputs: [],
        more: h('ul', { class: 'fund-list on-sheet' }, funds.map((p) => h('li', { class: 'fund-card', 'data-waiting-fund': p.ticker },
          h('button', { type: 'button', class: 'fund-button', onclick: () => onFund(p.ticker) }, tile(p.ticker, 40),
            h('span', { class: 'fund-lines' },
              h('span', { class: 'fund-names' }, h('strong', { class: 'ticker', 'data-ticker': p.ticker, text: p.ticker }), p.label ? h('span', { class: 'fund-label', text: p.label }) : null),
              h('small', { text: `Target ${weight(p.target)}` })),
            gapSideLines(p.gap_usd))))),
        rule: 'funds',
      }, /** @type {HTMLElement} */ (e.currentTarget)),
    },
    h('span', { class: 'row-aside tiles', 'aria-hidden': 'true' }, funds.slice(0, 3).map((p) => tile(p.ticker, 34))),
    h('span', { class: 'fund-lines' }, h('strong', { class: 'ticker', text: 'Not bought yet' }), h('small', { class: 'tickers', text: names })),
    gapSideLines(under)));
}

/**
 * The mix's parts (B, 18 Dec 2026, draft G): each family's share now and its target, in the order the result gives
 * them, then the funds in none of the three as one plain part.
 * @param {Result} result
 * @param {SleeveLabel[] | null} [families]
 * @returns {Array<{ key: string, label: string, weight: number, target: number, gap: number | null }>}
 */
export function mixParts(result, families) {
  const { rows } = familyRows(result, families);
  const parts = rows.map((r) => ({ key: r.key, label: r.label, weight: r.weight, target: r.target, gap: r.gapUsd }));
  const loose = result.positions.filter((p) => !rows.some((r) => r.key === p.sleeve));
  if (loose.length) parts.push({ key: '', label: 'Other funds', weight: loose.reduce((n, p) => n + p.weight, 0), target: loose.reduce((n, p) => n + p.target, 0), gap: null });
  return parts;
}

/**
 * The mix as bars of the families' colors, each part as wide as its share: "Now" (when anything is held) over
 * "Target", and the families named under them with a dot of their color.
 * @param {ReturnType<typeof mixParts>} parts
 * @param {boolean} withNow
 * @returns {HTMLElement[]}
 */
export function mixLines(parts, withNow) {
  /** @param {'weight' | 'target'} field */
  const bar = (field) => h('span', { class: 'mix-bar', 'data-mix': field }, parts.filter((p) => p[field] > 0).map((p) => h('i', { 'data-family': familyName(p.key), vars: { ...familyVars(p.key), '--share': p[field].toFixed(2) } })));
  return [
    ...(withNow ? [h('span', { class: 'mix-line' }, h('span', { text: 'Now' }), bar('weight'))] : []),
    h('span', { class: 'mix-line' }, h('span', { text: 'Target' }), bar('target')),
    h('span', { class: 'mix-key' }, parts.map((p) => h('span', { vars: familyVars(p.key) }, h('i', { 'aria-hidden': 'true' }), p.label))),
  ];
}
