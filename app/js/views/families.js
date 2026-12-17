/**
 * Families (B, 13 Dec 2026): the three sleeves, each a band in a color of its own at the head of its funds. A
 * family's color follows its sleeve key, never its place or its label, so a renamed sleeve keeps its color. In a
 * fund's card the family's color is its bar and, under its target, its gap; the fund's own color stays in its pill.
 * Today's mix draws the same families as two bars and three tiles.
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
 * lists the family's funds. Portfolio's bands and Today's mix both draw from these, so the two always agree.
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
 * A gap as a tile says it: the amount, then its side of the target in words under it, so a gap of thousands still
 * fits a tile on a narrow phone. On its target, "On target" on the amount's line.
 * @param {number | null} gapUsd
 * @returns {Node | null}
 */
export function tileGap(gapUsd) {
  const side = gapSide(gapUsd);
  if (side === null) return null;
  if (side === 'on') return h('span', { class: 'family-gap', 'data-gap': 'on' }, h('strong', { class: 'gap-amount', text: 'On target' }));
  return h('span', { class: 'family-gap', 'data-gap': side },
    h('strong', { class: 'gap-amount', text: usd(Math.abs(/** @type {number} */ (gapUsd)), 0) }),
    h('span', { class: 'gap-side', text: `${side} target` }));
}

/**
 * A percent with its sign set smaller than its figure, as a tile shows it, so "100.0%" still fits a narrow tile.
 * @param {string} text  "63.7%"
 * @returns {Array<string | Node>}
 */
const percentParts = (text) => (text.endsWith('%') ? [text.slice(0, -1), h('span', { class: 'unit', text: '%' })] : [text]);

/** The mix last drawn, so the bars grow in only when it is new or has changed, not each time Today is drawn again. */
let lastMix = '';

/**
 * The mix (B, 13 Dec 2026): where the money is and where it is meant to be, as two bars split by family, over a
 * tile for each family with its weight, its target and its gap. A gap under its target, where the monthly money
 * goes, is a chip in the family's deep shade; a gap over it stays quiet. A tile opens its family's sheet.
 * @param {FamilyRow[]} rows
 * @param {{ weight: number, target: number } | null} other  the funds in none of the families
 * @returns {HTMLElement}
 */
export function mixCard(rows, other) {
  const parts = [...rows.map((r) => ({ key: r.key, label: r.label, weight: r.weight, target: r.target })), ...(other ? [{ key: '', label: 'Other funds', ...other }] : [])];
  /** @param {'weight' | 'target'} field */
  const bar = (field) => h('span', { class: 'mix-bar', 'data-mix': field },
    parts.filter((p) => p[field] > 0).map((p) => h('span', { class: 'mix-part', 'data-family': familyName(p.key), vars: { ...familyVars(p.key), '--share': String(p[field]) } })));
  /** @param {'weight' | 'target'} field */
  const said = (field) => parts.map((p) => `${p.label} ${weight(p[field])}`).join(', ');
  const shape = parts.map((p) => `${p.key}:${p.weight}:${p.target}`).join('|'), grow = shape !== lastMix;
  lastMix = shape;
  return h('section', { class: 'card mix-card', 'aria-label': 'Portfolio mix' },
    h('div', { class: 'mix', role: 'img', 'aria-label': `Now: ${said('weight')}. Target: ${said('target')}.`, 'data-grow': grow ? '' : null },
      h('span', { class: 'mix-label', text: 'Now' }), bar('weight'),
      h('span', { class: 'mix-label', text: 'Target' }), bar('target')),
    h('ul', { class: 'family-tiles' }, rows.map((r) => {
      const gap = gapText(r.gapUsd);
      return h('li', { 'data-family': familyName(r.key), vars: familyVars(r.key) },
        h('button', { type: 'button', class: 'family-tile', 'data-row': `mix-${r.label}`, 'aria-haspopup': 'dialog', 'aria-label': `${r.label}: ${weight(r.weight)}, target ${weight(r.target)}${gap ? `, ${gap}` : ''}`, onclick: opens(r.behind) },
          h('span', { class: 'family-name' }, h('span', { class: 'family-swatch' }), h('span', { text: r.label })),
          h('strong', { class: 'family-weight' }, ...percentParts(weight(r.weight))),
          h('span', { class: 'family-target', text: `Target ${weight(r.target)}` }),
          tileGap(r.gapUsd) ?? h('span', { class: 'family-gap' })));
    })),
    other && h('p', { class: 'mix-other', 'data-family': 'other', vars: familyVars('') },
      h('span', { class: 'family-swatch' }), h('span', { text: `Other funds ${weight(other.weight)}, target ${weight(other.target)}` })));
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
 * One fund: who it is and its shares, what it is worth and its gain; then its weight against its target with its
 * gap, over a bar in its family's color. A fund not bought yet says so, with its target and its gap, and no bar.
 * The one fund of a family is its head alone, without its family's name: the family's band above it says the rest.
 * @param {object} o
 * @param {Position} o.p
 * @param {Node | null} o.pill
 * @param {number} o.scale
 * @param {() => Behind} o.behind
 * @param {string} [o.alone]  the family's name, when this is its one fund
 * @param {string} [o.price]  the fund's price now and its change, in words (B, 16 Dec 2026)
 * @returns {HTMLElement}
 */
export function fundCard({ p, pill, scale, behind, alone, price }) {
  const gap = gapText(p.gap_usd), owned = p.shares > 0, up = (p.gain ?? 0) >= 0, whole = alone === undefined;
  const label = p.label && (whole || p.label.trim().toLowerCase() !== alone.trim().toLowerCase()) ? p.label : null;
  return h('li', { class: 'fund-card', 'data-row': p.ticker, 'data-holding': p.ticker, 'data-family': familyName(p.sleeve), 'data-owned': owned ? '' : null, 'data-alone': whole ? null : '', vars: familyVars(p.sleeve) },
    h('button', { type: 'button', class: 'fund-button', 'aria-haspopup': 'dialog', onclick: opens(behind) },
      h('span', { class: 'fund-head' },
        h('span', { class: 'fund-id' }, pill,
          h('span', { class: 'fund-names' },
            label ? h('span', { class: 'fund-label', text: label }) : null,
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
