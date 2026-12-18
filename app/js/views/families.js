/**
 * Families (B, 13 Dec 2026): the three sleeves, each a band in a color of its own at the head of its funds. A
 * family's color follows its sleeve key, never its place or its label, so a renamed sleeve keeps its color. In a
 * fund's card the family's color is its bar and, under its target, its gap; the fund's own color stays in its pill.
 * Today's "Portfolio mix" row names the family furthest under its target from the same rows.
 *
 * @module app/views/families
 */
import { h } from '../dom.js';
import { usd, shares, percent, weight, dayShort } from '../format.js';
import { targetBar } from '../chart.js';
import { gapText, gapSide } from './bars.js';
import { explain } from './figure.js';
import { arrow } from './icons.js';
import { SLEEVES } from '../../../engine/sleeves.js';

/** @import { Behind } from './figure.js' */
/** @import { Position, Result, SleeveLabel } from '../../../engine/types.js' */

const MINUS = '−';

/** The color of each family, by its sleeve key. A fund whose sleeve is none of these is drawn in the plain color. */
export const FAMILY = /** @type {Record<string, string>} */ ({ Core: 'core', Growth: 'growth', Theme: 'theme' });

/** @param {string} key a sleeve key */
export const familyName = (key) => (Object.hasOwn(FAMILY, key) ? FAMILY[key] : 'other');

/** The custom properties that color one family's parts. @param {string} key */
export function familyVars(key) {
  const f = familyName(key);
  return { '--family': `var(--family-${f})`, '--family-deep': `var(--family-${f}-deep)`, '--family-tint': `var(--family-${f}-tint)`, '--family-ink': `var(--family-${f}-ink)` };
}

/** @param {number | null} n */
const signed = (n) => (n == null ? usd(n) : `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`);
/** @param {number | null} gain @param {number | null} pct */
const gainText = (gain, pct) => (pct == null ? signed(gain) : `${signed(gain)} (${percent(pct)})`);
/** @param {() => Behind} behind */
const opens = (behind) => (/** @type {Event} */ e) => explain(behind(), /** @type {HTMLElement} */ (e.currentTarget));

/**
 * A weight against its target as a bar, the target a line across it.
 * @param {number} w @param {number} target @param {number} scale
 */
function bar(w, target, scale) {
  const b = targetBar({ weight: w, target }, scale);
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
 * A family's band, at the head of its funds: its name and its gap, then its weight against its target.
 * @param {FamilyRow} r
 * @param {number} scale  the weight a full bar stands for, the same for every family
 * @returns {HTMLElement}
 */
export function familyHead(r, scale) {
  const gap = gapText(r.gapUsd);
  return h('button', { type: 'button', class: 'family-head', 'data-family': familyName(r.key), 'data-row': `sleeve-${r.label}`, 'aria-haspopup': 'dialog', vars: familyVars(r.key), onclick: opens(r.behind) },
    h('span', { class: 'family-head-top' },
      h('strong', { class: 'family-head-name', text: r.label }),
      gap && h('span', { class: 'family-gap', 'data-gap': gapSide(r.gapUsd), text: gap })),
    h('span', { class: 'family-head-figures' }, h('strong', { text: weight(r.weight) }), h('span', { text: `Target ${weight(r.target)}` })),
    bar(r.weight, r.target, scale));
}

/**
 * One fund: its tile, ticker, name and shares, what it is worth and its gain; then its weight against its target
 * with its gap, over a bar in its family's color. A fund not bought yet says so, with its target and its gap, and no
 * bar. The card opens the fund's own page.
 * The one fund of a family is its head alone, without its family's name: the family's band above it says the rest.
 * @param {object} o
 * @param {Position} o.p
 * @param {Node | null} o.tile
 * @param {number} o.scale
 * @param {() => void} o.onOpen  opens the fund's own page
 * @param {string} [o.alone]  the family's name, when this is its one fund
 * @param {string} [o.price]  the fund's price now and its change, in words (B, 16 Dec 2026)
 * @returns {HTMLElement}
 */
export function fundCard({ p, tile, scale, onOpen, alone, price }) {
  const gap = gapText(p.gap_usd), owned = p.shares > 0, up = (p.gain ?? 0) >= 0, whole = alone === undefined;
  const label = p.label && (whole || p.label.trim().toLowerCase() !== alone.trim().toLowerCase()) ? p.label : null;
  return h('li', { class: 'fund-card', 'data-row': p.ticker, 'data-holding': p.ticker, 'data-family': familyName(p.sleeve), 'data-owned': owned ? '' : null, 'data-alone': whole ? null : '', vars: familyVars(p.sleeve) },
    h('button', { type: 'button', class: 'fund-button', onclick: () => onOpen() },
      h('span', { class: 'fund-head' },
        h('span', { class: 'fund-id' }, tile,
          h('span', { class: 'fund-names' },
            h('span', { class: 'fund-title' }, h('strong', { class: 'ticker', 'data-ticker': p.ticker, text: p.ticker }), label ? h('span', { class: 'fund-label', text: label }) : null),
            owned && h('span', { class: 'fund-shares', 'data-extra': '', text: `${shares(p.shares)} ${p.shares === 1 ? 'share' : 'shares'}` }),
            price && h('span', { class: 'fund-price', 'data-price': '', text: price }))),
        h('span', { class: 'fund-money' },
          owned ? h('strong', { 'data-value': '', text: usd(p.value) }) : h('span', { class: 'quiet', 'data-extra': '', text: 'Not bought yet' }),
          owned && p.gain != null && h('span', { class: up ? 'move gain' : 'move loss', 'data-gain': '' }, arrow(up ? 'up' : 'down'), gainText(p.gain, p.gain_pct)))),
      whole && h('span', { class: 'fund-alloc' },
        h('span', { class: 'fund-weight' }, owned && h('strong', { text: weight(p.weight) }), h('span', { class: 'quiet', text: `Target ${weight(p.target)}` })),
        gap && h('span', { class: 'gap-tag', 'data-gap': gapSide(p.gap_usd), text: gap })),
      whole && owned && bar(p.weight, p.target, scale)));
}
