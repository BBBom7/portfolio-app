/**
 * Portfolio (B, 18 Dec 2026, draft G in draft H's look): what is held, against the target. The value and the money
 * put in, with the mix now against the target as two bars of the families' colors; each family as a heading with its
 * share, target and gap, over a two-line card for each fund held (B, 22 Dec 2026); the S&P 500 as one row; and the projection as a card that
 * opens the planner. In the light scheme the value and the mix are the screen's one ink card.
 *
 * @module app/views/portfolio
 */
import { h } from '../dom.js';
import { usd, percent, day, dayShort } from '../format.js';
import { figure, explain } from './figure.js';
import { roll } from './roll.js';
import { icon } from './icons.js';
import { gapText } from './bars.js';
import { familyHead, fundCard, waitingCard, familyRows, mixParts, mixLines } from './families.js';
import { priceNow, seriesGaps } from '../prices.js';
import { marketLead } from './pricechart.js';
import { liveTime } from '../live.js';
import { priceStamp } from './stamp.js';
import { projectionCard } from './projection.js';

/** @import { Result, SleeveLabel } from '../../../engine/types.js' */
/** @import { LiveView } from '../../../engine/live-value.js' */
/** @import { LivePrice } from '../live.js' */
/** @import { PriceRow, PriceNow } from '../prices.js' */
/** @import { Behind } from './figure.js' */

/**
 * What the price lines and charts read (B, 16 Dec 2026).
 * @typedef {object} PriceData
 * @property {Record<string, PriceRow[]>} funds      the stored closes by ticker
 * @property {{ series: PriceRow[], record: number } | null} spx
 * @property {Record<string, LivePrice>} live        the owner's live prices, by ticker; SPX for the index
 * @property {Array<{ ticker: string, date?: unknown, price?: unknown }>} buys
 * @property {number} now                            the moment, for live prices' times on the phone's clock
 * @property {string[]} [holidays]                   London market holidays, for each chart range's change by rule 9
 */

/** When a price is from, in words. @param {PriceNow} now @param {number} clock */
const whenText = (now, clock) => (now.source === 'live' ? `Live, ${liveTime(Number(now.at), clock)}, delayed up to 20 minutes` : `Close on ${day(now.date)}`);

const MINUS = '−';

/** @param {number | null} n a gain or a loss, with its sign */
const signed = (n) => (n == null ? usd(n) : `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`);
/** A gain with its percent, when there is something invested to take a percent of. @param {number | null} gain @param {number | null} pct */
const gainText = (gain, pct) => (pct == null ? signed(gain) : `${signed(gain)} (${percent(pct)})`);

/**
 * What is behind the portfolio's value: the total, what was invested, the gain and the prices. The value opens it,
 * and so does the value pinned in the top bar.
 * @param {LiveView} figures
 * @param {string} stamp  which prices the value is at
 * @returns {Behind}
 */
export const valueBehind = (figures, stamp) => ({
  title: 'Portfolio value',
  inputs: [['Total', usd(figures.value)], ['Invested', usd(figures.invested)], figures.gain != null && ['Gain', gainText(figures.gain, figures.gainPct)], ['Funds owned', String(figures.funds.filter((f) => f.shares > 0).length)], ['Prices', stamp]],
  rule: 'totals',
});

/**
 * The portfolio's value as the top bar pins it on Portfolio, once the value has passed out of sight. Nothing while
 * nothing is owned.
 * @param {LiveView | null} figures
 * @returns {string | null}
 */
export const pinnedValue = (figures) => (figures && figures.funds.some((f) => f.shares > 0) ? usd(figures.value, 0) : null);

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @param {string | null} o.asOf
 * @param {LiveView | null} o.figures  the value, the gain overall and each fund's value at the live prices that count
 * @param {(ticker: string, size?: number) => Node | null} o.tile
 * @param {(ticker: string) => void} o.onFund  opens a fund's own page
 * @param {SleeveLabel[] | null} [o.families]  the sleeves' keys and labels, in the order the result gives them
 * @param {PriceData | null} [o.prices]  for each fund's price now, and the S&P 500's row and sheet
 * @param {() => void} o.onPlanner  opens the planner, from the projection's card
 * @returns {HTMLElement}
 */
export function portfolioView({ result, asOf, figures, tile, onFund, families, prices = null, onPlanner }) {
  if (!result || !figures) return h('section', { 'data-view': 'portfolio' }, h('h2', { class: 'screen-title', text: 'Portfolio' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const series = figures.series, owned = figures.funds.some((f) => f.shares > 0);
  const clock = prices?.now ?? Date.now();
  const { text: stamp, latest } = priceStamp(figures, prices?.live ?? {}, clock, asOf);
  const at = latest !== null ? `live at ${liveTime(latest, clock)}` : `at the ${dayShort(figures.last ?? asOf)} close`;
  /** @param {string} t */
  const fundNow = (t) => figures.funds.find((f) => f.ticker === t);
  const { rows } = familyRows(result, families, asOf);

  // The value, the money put in, and the mix: the screen's ink card in the light scheme.
  const hero = h('span', { class: 'lead-figure value-figure' });
  roll(hero, usd(figures.value, 0), 'value');   // whole dollars; the sheet behind the figure has the cents
  const first = series.points[0];
  const putIn = figures.invested > 0 && figure(`${usd(figures.invested, 0)} put in${first ? ` since ${day(first.date)}` : ''}`, () => ({
    title: 'Gain',
    inputs: [['Value', usd(figures.value)], ['Invested, fees included', usd(figures.invested)], ['Gain', gainText(figures.gain, figures.gainPct)], ['Prices', stamp]],
    rule: 'totals',
  }), { id: 'gain', class: 'lead-line' });
  // The mix now against the target: the three families, then any fund in none of them, as one plain part.
  const parts = mixParts(result, families), loose = result.positions.filter((p) => !rows.some((r) => r.key === p.sleeve));
  const mix = h('button', {
    type: 'button', class: 'mix', 'data-mix-open': '', 'aria-haspopup': 'dialog',
    'aria-label': `Mix now against the target: ${parts.map((p) => `${p.label} ${p.weight.toFixed(1)}% now, ${p.target.toFixed(1)}% target`).join('; ')}`,
    onclick: (/** @type {Event} */ e) => explain({
      title: 'Portfolio mix',
      inputs: parts.map((p) => /** @type {[string, string]} */ ([p.label, `${p.weight.toFixed(1)}% now, target ${p.target.toFixed(1)}%${p.gap != null ? `, ${gapText(p.gap).toLowerCase()}` : ''}`])),
      note: asOf ? `Shares of the value at the ${day(asOf)} close, as the orders use them.` : undefined,
      rule: 'sleeves',
    }, /** @type {HTMLElement} */ (e.currentTarget)),
  },
  mixLines(parts, owned));

  const valueCard = h('section', { class: 'hero value-card ink-card', 'data-hero': '' },
    h('p', { class: 'lead-label', 'data-stamp': '', text: owned ? `Portfolio value, ${at}` : 'Portfolio value' }),
    h('div', { class: 'lead-slot', 'data-pin-after': '' }, figure(hero, () => valueBehind(figures, stamp), { class: 'lead-button', label: `Portfolio value, ${usd(figures.value, 0)}` })),
    putIn, mix);

  // Each family: its heading, then one card for each of its funds, the largest first. Once anything is held, the funds
  // of a family not bought yet share one card (B, 22 Dec 2026); before that each has its own, with its target.
  /** @param {typeof result.positions} list @param {string} family */
  const cards = (list, family) => {
    const ordered = [...list].sort((a, b) => b.value - a.value || b.target - a.target), waiting = ordered.filter((p) => !(p.shares > 0)), shared = owned && waiting.length > 1;
    return h('ul', { class: 'fund-list' },
      ordered.filter((p) => !shared || p.shares > 0).map((p) => {
        const f = fundNow(p.ticker);
        return fundCard({ p: f ? { ...p, value: f.value, gain: f.gain, gain_pct: f.gainPct } : p, tile: tile(p.ticker, 40), onOpen: () => onFund(p.ticker) });
      }),
      shared && waitingCard({ funds: waiting, family, tile, onFund }));
  };
  const groups = [
    ...rows.map((r) => h('section', { class: 'family-block', 'aria-label': r.label, 'data-family-block': r.key }, familyHead(r), cards(result.positions.filter((p) => p.sleeve === r.key), r.key))),
    loose.length > 0 && h('section', { class: 'family-block', 'aria-label': 'Other funds' }, cards(loose, '')),
  ];

  // The S&P 500 as one row (draft G), which opens its price sheet.
  const spxRows = prices?.spx?.series ?? [], spxNow = prices ? priceNow({ rows: spxRows, live: prices.live.SPX }) : null;
  const record = prices?.spx?.record ?? null, below = spxNow && record ? (spxNow.price / record - 1) * 100 : null;
  const spx = prices && spxNow && h('section', { class: 'market-block', 'data-market': 'spx', 'aria-label': 'S&P 500' },
    figure([
      h('span', { class: 'market-top' }, h('b', { class: 'market-name', text: 'S&P 500' }), h('b', { class: 'market-price', text: usd(spxNow.price) })),
      h('small', { text: [spxNow.change != null && `${percent(spxNow.change)} ${spxNow.source === 'live' ? 'today' : 'on the day'}`, below != null && below < 0 && `${Math.abs(below).toFixed(1)}% below its record`].filter(Boolean).join(' · ') }),
      h('span', { class: 'go' }, icon('chevron', 18))],
    () => ({
      title: 'S&P 500',
      lead: marketLead({ name: 'S&P 500', rows: spxRows, now: spxNow, when: whenText(spxNow, prices.now), holidays: seriesGaps(spxRows) }),
      inputs: [[spxNow.source === 'live' ? 'Live price' : `Close on ${day(spxNow.date)}`, usd(spxNow.price)], record != null && ['Record', usd(record)], below != null && ['Against its record', percent(below)]],
      rule: 'mood',
    }), { class: 'row market-row', label: `S&P 500, ${usd(spxNow.price)}` }));

  return h('section', { 'data-view': 'portfolio' }, valueCard, groups, spx, projectionCard(result, onPlanner));
}
