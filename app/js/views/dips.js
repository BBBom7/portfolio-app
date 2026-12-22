/**
 * Dips: one card for each fund that has dropped enough to be worth optional extra cash, with the drop that
 * set its level and the three levels as steps. In the look of 18 Dec 2026 (draft G): the drop large, the steps, one
 * line on what is next, the suggested extra, and "I Bought Some". Once the month's dip bonus is used (B, 22 Dec 2026) the
 * funds still at a dip level are named in short rows, with the day the next bonus opens; and while no dip is open, the
 * funds closest to one are listed with how far each has come.
 *
 * @module app/views/dips
 */
import { h } from '../dom.js';
import { usd, shares, percent, weight, day, dayShort } from '../format.js';
import { gauge } from '../chart.js';
import { dipSteps, stepsLine, noExtraReason } from './gauge.js';
import { fundId } from './tile.js';
import { figure } from './figure.js';
import { icon } from './icons.js';
import { hiddenDips, nearestDips, bonusMonth } from '../figures.js';
import { THRESHOLDS, QUARTER_MULTIPLIER } from '../../../engine/dips.js';

/** @import { Result, Dip } from '../../../engine/types.js' */

const MINUS = '\u2212';
/** @param {number} n */
const pct = (n) => `${Number(n.toFixed(1))}%`;
/** @param {number} a @param {number} b @param {(n: number) => string} f */
const range = (a, b, f) => (a === b ? f(a) : `${f(a)} to ${f(b)}`);

/**
 * Why the jobs send no alert for a fund, when they hold one back. Only the cross-check stops an alert (decided in
 * Phase 5, rule 11): a revised bar names a past day, so it says nothing here, as in the jobs' `alertBlocked`.
 * @param {string} ticker
 * @param {{ stale?: string[], held?: Array<{ symbol: string }>, review?: Array<{ symbol: string, reason?: string }> } | null | undefined} status  data/status.json
 * @returns {string | null}
 */
export function heldBack(ticker, status) {
  if (!status) return null;
  if ((status.stale ?? []).includes(ticker)) return 'No alert is sent for this fund: its price is stale.';
  if ((status.held ?? []).some((x) => x.symbol === ticker)) return 'No alert is sent for this fund: a large move in its price waits for a second reading.';
  if ((status.review ?? []).some((x) => x.symbol === ticker && x.reason === 'cross-check')) return 'No alert is sent for this fund: its two price sources differ.';
  return null;
}

/**
 * Which dip is the ink card as the page scrolls (B, 13 Dec 2026): the one under a line 40% down the screen, or the
 * nearest to it when the line falls between two cards. At the top of the page it is the first, the deepest dip,
 * and at the foot the last, so that every dip can be reached however short it is.
 * @param {Array<{ top: number, bottom: number }>} cards  each card's top and bottom edge, from the top of the screen
 * @param {{ height: number, atTop: boolean, atFoot: boolean }} view  the screen's height, and where the page is
 * @returns {number} the card's place in the list, or -1 when there is none
 */
export function focusAt(cards, { height, atTop, atFoot }) {
  if (cards.length === 0) return -1;
  if (atTop) return 0;
  if (atFoot) return cards.length - 1;
  const line = height * 0.4;
  let at = 0, nearest = Infinity;
  cards.forEach((c, i) => {
    const off = line < c.top ? c.top - line : line > c.bottom ? line - c.bottom : 0;
    if (off < nearest) { at = i; nearest = off; }
  });
  return at;
}

/**
 * Moves the ink card to the dip in view as the page scrolls, once a frame at most. It stops when the list leaves
 * the page.
 * @param {HTMLElement} list
 */
function followScroll(list) {
  let frame = 0, seen = false;
  const update = () => {
    frame = 0;
    if (!list.isConnected) {
      if (seen) { removeEventListener('scroll', schedule); removeEventListener('resize', schedule); }
      return;
    }
    seen = true;
    const cards = /** @type {HTMLElement[]} */ ([...list.children]), page = document.documentElement;
    const at = focusAt(cards.map((c) => c.getBoundingClientRect()), { height: innerHeight, atTop: scrollY <= 4, atFoot: scrollY + innerHeight >= page.scrollHeight - 4 });
    cards.forEach((c, i) => c.classList.toggle('ink-card', i === at));
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule, { passive: true });
  schedule();
}

/** The extra a dip suggests, as a range. @param {Dip} d */
const extra = (d) => range(d.range_low, d.range_high, (n) => usd(n, 0));

/**
 * What is behind a dip.
 * @param {Dip} d
 * @param {string | null} asOf
 * @param {ReturnType<typeof bonusMonth> | null} [next]  the month's bonus is used: when the next one opens
 */
const dipBehind = (d, asOf, next = null) => {
  const g = gauge(d);
  return {
    title: `${d.ticker} ${d.level_name}`,
    inputs: /** @type {Array<[string, string] | false>} */ ([
      ['One-month change', percent(d.month)], ['Three-month change', percent(d.quarter)],
      [`Thresholds over ${g.period === '1 month' ? 'one month' : 'three months'}`, g.thresholds.map(pct).join(', ')],
      ['Level set by', `${g.period === '1 month' ? 'One-month' : 'Three-month'} drop of ${pct(d.set_drop)}`],
      ['Monthly amount', usd(d.monthly, 0)], ['Range before the cap', range(d.base_low, d.base_high, (n) => usd(n, 0))],
      ['Cap', d.cap_usd == null ? 'None' : usd(d.cap_usd, 0)], [next ? `Extra from ${next.next}` : 'Suggested extra', d.no_extra ? `None: ${noExtraReason(d)}` : extra(d)],
      [`Limit, from the ${day(asOf)} close`, usd(d.limit)], ['Weight', `${weight(d.weight)} of a ${weight(d.target)} target`],
    ]),
    note: next ? `These figures are at today\u2019s prices. An extra counts only if the fund is still in a dip when the next bonus opens on ${dayShort(next.opens)}.` : undefined,
    rule: 'dips',
  };
};

/**
 * A fund at a dip level while the month's bonus is used, in a short row: its drop and period, its level as three
 * marks and in words, and the extra it would suggest next month. It opens what is behind the dip.
 * @param {Dip} d
 * @param {string | null} asOf
 * @param {ReturnType<typeof bonusMonth>} next
 * @param {Node | null} mark  the fund's tile
 */
const dipRow = (d, asOf, next, mark) => h('li', { 'data-dip-row': d.ticker }, figure([
  mark,
  h('span', { class: 'dip-row-name' }, h('b', { 'data-ticker': d.ticker, text: d.ticker }), h('small', { text: d.label })),
  h('span', { class: 'dip-row-side' }, h('b', { text: percent(-d.set_drop) }), h('small', { text: gauge(d).period })),
  h('span', { class: 'dip-pips', 'aria-hidden': 'true' }, [1, 2, 3].map((n) => h('i', { 'data-on': n <= d.level ? '' : null }))),
  h('span', { class: 'dip-row-foot' }, h('b', { text: d.level_name }), h('span', { text: d.no_extra ? `No extra: ${noExtraReason(d)}` : `Extra from ${next.next}: ${extra(d)}` })),
], () => dipBehind(d, asOf, next), { class: 'dip-row' }));

/**
 * A fund closest to a dip: its drop so far, how far of the way to its first level that is, and where that level starts.
 * @param {ReturnType<typeof nearestDips>[number]} x
 * @param {Result} result
 * @param {Node | null} mark  the fund's tile
 */
function nearRow(x, result, mark) {
  const p = result.positions.find((q) => q.ticker === x.ticker), first = (THRESHOLDS[p?.sleeve ?? ''] ?? THRESHOLDS.Theme)[0];
  return h('li', { 'data-near': x.ticker }, figure([
    mark,
    h('span', { class: 'near-body' },
      h('span', { class: 'near-top' }, h('b', { 'data-ticker': x.ticker, text: x.ticker }), h('span', { text: `${percent(x.drop)} in ${x.period}` })),
      h('span', { class: 'near-bar', 'aria-hidden': 'true', vars: { '--fill': `${(x.share * 100).toFixed(1)}%` } }, h('i')),
      h('small', { text: `Good price from ${MINUS}${pct(x.from)}` })),
  ], () => ({
    title: `${x.ticker}, closest to a dip`,
    inputs: [
      ['One-month change', x.month == null ? 'None yet' : percent(x.month)], ['Three-month change', x.quarter == null ? 'None yet' : percent(x.quarter)],
      ['Good price over one month', `${MINUS}${pct(first)}`], ['Good price over three months', `${MINUS}${pct(first * QUARTER_MULTIPLIER)}`],
      ['Share of the way there', `${Math.floor(x.share * 100)}%`], ['Weight', `${weight(p?.weight)} of a ${weight(p?.target)} target`],
    ],
    rule: 'dips',
  }), { class: 'near-row' }));
}

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @param {string | null} o.asOf
 * @param {Parameters<typeof heldBack>[1]} o.status
 * @param {(ticker: string, size?: number) => Node | null} o.tile
 * @param {(ticker: string) => void} o.onBought   "I Bought Some": opens a purchase for this fund
 * @returns {HTMLElement}
 */
export function dipsView({ result, asOf, status, tile, onBought }) {
  if (!result) return h('section', { 'data-view': 'dips' }, h('h2', { class: 'screen-title', text: 'Dips' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const dips = result.dips, used = Boolean(result.action[0]?.bonus_used), hidden = hiddenDips(result), next = bonusMonth(result.action[0].ym);
  const near = dips.length === 0 ? nearestDips(result, hidden) : [];
  const title = dips.length > 0 ? `${dips.length} ${dips.length === 1 ? 'dip' : 'dips'} open` : hidden.length > 0 ? `${hidden.length} ${hidden.length === 1 ? 'fund' : 'funds'} in a dip` : 'No dips open';
  const line = used && dips.length + hidden.length > 0
    ? `${next.month}\u2019s dip bonus is used. ${dips.length > 0 ? 'An exceptional dip stays open.' : `The next opens on ${dayShort(next.opens)}.`}`
    : dips.length > 0 ? 'Extra cash is optional. One dip bonus a month.' : '';
  const list = h('div', { class: 'dip-list' }, dips.map((d, i) => {
    const g = gauge(d), other = d.set_by === '1m' ? d.quarter : d.month, held = heldBack(d.ticker, status);
    // The ink card, in the light scheme: the deepest dip, first in the list, until the page scrolls.
    return h('article', { class: i === 0 ? 'card dip-full ink-card' : 'card dip-full', 'data-dip': d.ticker, 'aria-label': `${d.ticker} ${d.level_name}` },
      fundId(tile(d.ticker, 36), d.ticker, d.label, h('span', { class: 'dip-level', text: d.level_name })),
      h('p', { class: 'dip-drop' },
        figure(`${MINUS}${pct(d.set_drop)}`, () => dipBehind(d, asOf), { class: 'figure', id: `dip-${d.ticker}` }),
        h('span', { class: 'quiet', text: g.period })),
      dipSteps(d),
      h('p', { class: 'steps-line' }, h('span', { 'data-steps-line': '', text: stepsLine(d) }), other != null && ` ${d.set_by === '1m' ? 'Three months' : 'One month'}: ${percent(other)}.`),
      h('dl', { class: 'dip-extra' },
        h('dt', { text: 'Suggested extra' }),
        h('dd', null,
          h('strong', { 'data-extra': '', class: d.no_extra ? 'none' : null, text: d.no_extra ? `None: ${noExtraReason(d)}` : extra(d) }),
          !d.no_extra && h('small', { class: 'dip-shares', text: `${range(d.shares_low, d.shares, shares)} shares at a ${usd(d.limit)} limit` }))),
      d.capped && !d.no_extra && h('p', { class: 'quiet small', text: `Capped at ${usd(d.cap_usd, 0)}, so the fund stays under twice its target.` }),
      d.on_orders && h('p', { class: 'quiet small', text: d.no_extra ? 'Also on this month\u2019s orders.' : `Also on this month\u2019s orders: consider adding ${extra(d)} to that order.` }),
      held && h('p', { class: 'callout', 'data-held': '' }, icon('notice', 18), h('span', { text: held })),
      h('button', { type: 'button', class: 'card-action', text: 'I Bought Some', onclick: () => onBought(d.ticker) }));
  }));
  if (dips.length > 1) followScroll(list);
  return h('section', { 'data-view': 'dips' },
    h('header', { class: 'page-head' },
      h('h2', { class: 'page-title', 'data-fact': 'dips-state', text: title }),
      line !== '' && h('p', { class: 'page-line', text: line })),
    dips.length > 0 && list,
    hidden.length > 0 && h('section', { class: dips.length > 0 ? 'dip-more' : 'dip-more first' },
      dips.length > 0 && h('h3', { class: 'section-title', text: 'Also in a dip' }),
      h('ul', { class: 'dip-rows' }, hidden.map((d) => dipRow(d, asOf, next, tile(d.ticker, 40))))),
    near.length > 0 && h('section', { class: 'dip-more' },
      h('h3', { class: 'section-title', text: 'Closest to a dip' }),
      h('ul', { class: 'dip-rows' }, near.map((x) => nearRow(x, result, tile(x.ticker, 36))))));
}
