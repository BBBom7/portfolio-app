/**
 * A figure that opens what is behind it: tapped, it shows its inputs in a sheet, the rule in a sentence, and
 * a link to that rule in RULES.md.
 *
 * @module app/views/figure
 */
import { h } from '../dom.js';
import { openSheet } from './sheet.js';

/**
 * The rules, by a short name: their number and heading in RULES.md, and each in a sentence.
 * @type {Record<string, { n: number, name: string, text: string }>}
 */
export const RULES = {
  funds: { n: 1, name: 'Your funds', text: 'A fund\u2019s value is its shares times the latest price. Its gain is that value less what was paid, fees included. Its gap is its target share of the total less its value.' },
  totals: { n: 2, name: 'Portfolio totals', text: 'The total is the sum of every fund\u2019s value. The gain is the total less the money invested, fees included.' },
  sleeves: { n: 3, name: 'Mix by sleeve', text: 'A sleeve\u2019s weight is its funds\u2019 share of the total, set against the sum of their targets.' },
  mood: { n: 4, name: 'Market mood', text: 'The S&P 500 against its record sets the market mood. It is context: it sizes no order.' },
  month: { n: 5, name: 'What to do now', text: 'A month is due through the 7th and late from the 8th. It is part done while at least the minimum order is left, and done below that.' },
  orders: { n: 6, name: 'Your orders', text: 'The money goes to the funds furthest below target, in as few orders as keep each at or above the minimum order, in whole shares. The limit is the latest price to the cent.' },
  dips: { n: 7, name: 'Dip watch', text: 'A drop over one month, or 1.5 times as far over three, sets a dip\u2019s level. The extra it suggests is a share of the monthly amount, capped so the fund stays under twice its target.' },
  projection: { n: 8, name: 'Projection', text: 'An illustration, not a forecast: three steady yearly returns, 3 points apart, 4%, 7% and 10% unless another middle return is chosen, with the monthly amount added each month.' },
  performance: { n: 9, name: 'Performance math', text: 'A change over a period compares the latest close with the open of the trading day nearest the start of the period.' },
  moves: { n: 12, name: 'Value moves', text: 'A move over a day, a week or a month is the change in value between two stored closes, or between the last close and the live prices, less what was paid in for purchases since the first of them.' },
  planner: { n: 14, name: 'Investment planner', text: 'An illustration, not a forecast: the same return every year, compounded monthly, before taxes and order fees. A monthly amount is rounded up to the dollar, and a time to the month.' },
  prices: { n: 11, name: 'Prices and validation', text: 'Prices are London closes stored by the price jobs. A fund whose price is stale, held or marked by the cross-check sends no alert.' },
};

/** A heading as GitHub turns it into an address within the page. @param {{ n: number, name: string }} rule */
export const ruleAnchor = (rule) => `${rule.n}-${rule.name.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/ /g, '-')}`;

/**
 * Where a rule is written. On the published site that is RULES.md in the app's own repository, whose
 * organization is the first part of the site's name; nothing here names it.
 *
 * @param {keyof typeof RULES | string} rule
 * @param {string} [host]  the site's host name
 * @returns {string}
 */
export function rulesUrl(rule, host = location.hostname) {
  const anchor = ruleAnchor(RULES[rule]);
  const org = /^([a-z0-9-]+)\.github\.io$/.exec(host)?.[1];
  return org ? `https://github.com/${org}/portfolio-app/blob/main/RULES.md#${anchor}` : `RULES.md#${anchor}`;
}

/** @param {string} rule */
export const ruleLink = (rule) => h('a', { class: 'rule-link', href: rulesUrl(rule), target: '_blank', rel: 'noopener noreferrer', 'data-rule': rule, text: `Rule ${RULES[rule].n}: ${RULES[rule].name}` });

/**
 * @typedef {object} Behind
 * @property {string} title
 * @property {Array<[string, string, string?] | null | false | undefined>} inputs   label and value, in the order they make the figure, and "gain" or "loss" for a value that is one
 * @property {string} rule            a name from RULES
 * @property {string} [note]          one more sentence, when the figure needs it
 * @property {Node | null} [more]     anything else to show: a list of records, an action
 * @property {Node | null} [lead]     what opens the sheet, above the facts: a fund's price chart
 * @property {boolean} [sum]          the facts add up to the last of them: drawn as one card with a line over the last
 */

/**
 * Opens the sheet behind a figure.
 * @param {Behind} b
 * @param {HTMLElement | null} [opener]
 */
export function explain(b, opener = null) {
  return openSheet({
    title: b.title, opener, id: 'figure',
    content: h('div', { class: 'behind' },
      b.lead ?? null,
      h('dl', { class: b.sum ? 'facts sum' : 'facts' }, b.inputs.map((row) => row && h('div', { class: 'fact' }, h('dt', { text: row[0] }), h('dd', { class: row[2] || null, text: row[1] })))),
      b.note && h('p', { class: 'behind-note', text: b.note }),
      b.more ?? null,
      h('p', { class: 'behind-rule', text: RULES[b.rule].text }),
      ruleLink(b.rule)),
  });
}

/**
 * A figure as a button.
 * @param {string | Node | Array<string | Node | null | false>} shown   the figure, as text or as drawn
 * @param {() => Behind} behind              worked out when the figure is tapped
 * @param {{ id?: string, class?: string, label?: string }} [o]  `id` names the figure for the tests; `label` says what it is when the figure alone would not
 * @returns {HTMLElement}
 */
export function figure(shown, behind, { id, class: cls, label } = {}) {
  return h('button', {
    type: 'button', class: `figure-button${cls ? ` ${cls}` : ''}`, 'data-fact': id, 'aria-haspopup': 'dialog', 'aria-label': label,
    onclick: (/** @type {Event} */ e) => explain(behind(), /** @type {HTMLElement} */ (e.currentTarget)),
  }, shown);
}
