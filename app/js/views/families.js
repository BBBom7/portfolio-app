/**
 * Families: the three sleeves, each with a color of its own (B, 13 Dec 2026). On Portfolio (B, 18 Dec 2026, draft G)
 * a family is a heading with a dot in its color, its share, target and gap, over its funds' cards, and the mix is two
 * bars of the families' colors. A family's color follows its sleeve key, never its place or its label, so a renamed
 * sleeve keeps its color. In a fund's card the family's color is its bar; the fund's own color stays in its tile.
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
/** @import { PriceNow } from '../prices.js' */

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

/** A move in percent with its sign, and whether it is a gain, a loss or neither (one that shows as 0.0%). @param {number} n */
const moveTone = (n) => (Math.abs(n) < 0.05 ? '' : n < 0 ? 'loss' : 'gain');

/**
 * One fund on Portfolio (B, 18 Dec 2026, draft G): its tile, ticker and name, and what it is worth; its shares at the
 * price now, and the price's move; a bar in its family's color with its target as a mark across it; its share of the
 * portfolio against its target, and its gap. A fund not bought yet says so, with its price, its target and its gap,
 * and no bar. The card opens the fund's own page.
 * @param {object} o
 * @param {Position} o.p
 * @param {Node | null} o.tile
 * @param {number} o.scale  the weight a full bar stands for, the same for every fund
 * @param {() => void} o.onOpen  opens the fund's own page
 * @param {PriceNow | null} [o.now]  the fund's price now and its move: live while it counts, else the last close
 * @returns {HTMLElement}
 */
export function fundCard({ p, tile, scale, onOpen, now = null }) {
  const gap = gapText(p.gap_usd), owned = p.shares > 0;
  const price = now?.price ?? p.price;
  const held = owned ? `${shares(p.shares)} ${p.shares === 1 ? 'share' : 'shares'} at ${usd(price)}` : usd(price);
  const move = now?.change ?? null, over = now ? (now.source === 'live' ? 'today' : `on ${dayShort(now.date)}`) : '';
  return h('li', { class: 'fund-card', 'data-row': p.ticker, 'data-holding': p.ticker, 'data-family': familyName(p.sleeve), 'data-owned': owned ? '' : null, vars: familyVars(p.sleeve) },
    h('button', { type: 'button', class: 'fund-button', onclick: () => onOpen() },
      h('span', { class: 'fund-top' }, tile,
        h('span', { class: 'fund-names' }, h('strong', { class: 'ticker', 'data-ticker': p.ticker, text: p.ticker }), p.label ? h('span', { class: 'fund-label', text: p.label }) : null),
        owned ? h('strong', { class: 'fund-value', 'data-value': '', text: usd(p.value) }) : h('span', { class: 'fund-value quiet', 'data-extra': '', text: 'Not bought yet' })),
      h('span', { class: 'fund-held', 'data-price': '' },
        h('span', { 'data-held': '', text: held }),
        move != null && h('span', { class: `fund-move ${moveTone(move)}`.trim(), 'data-move': '' }, moveTone(move) && arrow(move < 0 ? 'down' : 'up'), `${Math.abs(move) < 0.05 ? '0.0%' : percent(move)} ${over}`)),
      owned && bar(p.weight, p.target, scale),
      h('span', { class: 'fund-foot' },
        h('span', { class: 'fund-weight' }, owned && h('strong', { text: weight(p.weight) }), h('small', { text: `Target ${weight(p.target)}` })),
        gap && h('span', { class: 'fund-gap', 'data-gap': gapSide(p.gap_usd), text: gap }))));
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
