/**
 * Portfolio: the value since the first purchase, with a mark on every purchase; the mix by sleeve against its
 * targets; each fund's weight against its target, with its gain; and the projection as a band of outcomes.
 *
 * @module app/views/portfolio
 */
import { h } from '../dom.js';
import { usd, shares, percent, weight, day } from '../format.js';
import { figure, explain } from './figure.js';
import { roll } from './roll.js';
import { arrow } from './icons.js';
import { valueLine, projectionBand, chartSpan, VALUE_LINE_DAYS } from './charts.js';
import { barScale, gapText } from './bars.js';
import { familyHead, fundCard, familyRows } from './families.js';
import { priceNow, priceText, rangeRows, rangeStats, seriesGaps } from '../prices.js';
import { priceLead } from './pricechart.js';
import { liveTime } from '../live.js';
import { priceStamp } from './stamp.js';

/** @import { Result, Position, SleeveLabel } from '../../../engine/types.js' */
/** @import { LiveView, LiveFund } from '../../../engine/live-value.js' */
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

const MINUS = '\u2212';

/** @param {number | null} n a gain or a loss, with its sign */
const signed = (n) => (n == null ? usd(n) : `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`);
/** A gain with its percent, when there is something invested to take a percent of. @param {number | null} gain @param {number | null} pct */
const gainText = (gain, pct) => (pct == null ? signed(gain) : `${signed(gain)} (${percent(pct)})`);

/**
 * Everything about one fund: its price chart first (B, 16 Dec 2026), then its figures. Its value and gain are at its
 * price now, live while it counts; its weight, target and gap stay on the closes (B, 17 Dec 2026, J1).
 * @param {Position} p
 * @param {string | null} asOf
 * @param {PriceData | null} prices
 * @param {LiveFund | undefined} f  the fund at its price now
 * @returns {Behind}
 */
export const fundBehind = (p, asOf, prices, f) => {
  const rows = prices?.funds[p.ticker] ?? [], now = priceNow({ rows, live: prices?.live[p.ticker], after: asOf }), year = rangeStats(rangeRows(rows, 366));
  return {
  title: p.label ? `${p.ticker} ${p.label}` : p.ticker,
  lead: prices && rows.length ? priceLead({ name: p.ticker, rows, now, when: now ? whenText(now, prices.now) : '', buys: prices.buys, ticker: p.ticker, average: p.shares > 0 ? p.avg_price : null, holidays: prices.holidays ?? [] }) : null,
  inputs: /** @type {Array<[string, string] | false>} */ ([
    year != null && ['1-year high', usd(year.high)], year != null && ['1-year low', usd(year.low)],
    ['Shares', shares(p.shares)], [`Price on ${day(asOf)}`, usd(p.price, 4)],
    f?.live && prices && [`Live at ${liveTime(prices.live[p.ticker]?.at ?? 0, prices.now)}`, usd(f.price)],
    ['Value', usd(f?.value ?? p.value)],
    ['Invested', usd(p.invested)], p.shares > 0 && ['Average cost', usd(p.avg_price, 4)], p.shares > 0 && ['Gain', gainText(f?.gain ?? p.gain, f?.gainPct ?? p.gain_pct)],
    ['Weight', weight(p.weight)], ['Target', weight(p.target)], ['Gap', gapText(p.gap_usd)],
    p.month != null && ['One-month change', percent(p.month)], p.quarter != null && ['Three-month change', percent(p.quarter)], ['Status', p.status],
  ]),
  rule: 'funds',
  };
};

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @param {string | null} o.asOf
 * @param {LiveView | null} o.figures  the value, the gain overall and each fund's value at the live prices that count
 * @param {(ticker: string) => Node | null} o.pill
 * @param {SleeveLabel[] | null} [o.families]  the sleeves' keys and labels, in the order the result gives them
 * @param {PriceData | null} [o.prices]  for the price lines, the charts and the S&P 500 card
 * @returns {HTMLElement}
 */
export function portfolioView({ result, asOf, figures, pill, families, prices = null }) {
  if (!result || !figures) return h('section', { 'data-view': 'portfolio' }, h('h2', { class: 'screen-title', text: 'Portfolio' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const summary = result.summary[0], facts = result.proj_facts[0], series = figures.series;
  const gain = figures.gain ?? 0, up = gain >= 0, owned = figures.funds.some((f) => f.shares > 0);
  const stamp = priceStamp(figures, prices?.live ?? {}, prices?.now ?? Date.now(), asOf).text;
  /** @param {string} t */
  const fundNow = (t) => figures.funds.find((f) => f.ticker === t);
  const hero = h('span', { class: 't-hero' });
  roll(hero, usd(figures.value, 0), 'value');   // whole dollars; the sheet behind the figure has the cents
  const scale = barScale(result.positions), sleeveScale = barScale(result.sleeves);
  const first = series.points[0], lastPoint = series.points[series.points.length - 1];
  const { rows } = familyRows(result, families, asOf);
  /** @param {Position} p @param {string} [alone] the family's name, when this is its one fund */
  const card = (p, alone) => {
    const f = fundNow(p.ticker);
    return fundCard({
    p: f ? { ...p, value: f.value, gain: f.gain, gain_pct: f.gainPct } : p, pill: pill(p.ticker), scale, behind: () => fundBehind(p, asOf, prices, f), alone,
    price: prices ? priceText(priceNow({ rows: prices.funds[p.ticker] ?? [], live: prices.live[p.ticker], after: figures.last }), prices.now) : undefined,
    });
  };
  const spxRows = prices?.spx?.series ?? [], spxNow = prices ? priceNow({ rows: spxRows, live: prices.live.SPX }) : null;
  const record = prices?.spx?.record ?? null, below = spxNow && record ? (spxNow.price / record - 1) * 100 : null;
  const spxCard = prices && spxNow && h('section', { class: 'card market-card', 'data-market': 'spx', 'aria-label': 'S&P 500' },
    figure([h('span', { class: 'market-name', text: 'S&P 500' }), h('strong', { class: 'market-price', text: usd(spxNow.price) }),
      h('span', { class: 'quiet small', text: [spxNow.change != null && `${percent(spxNow.change)} ${spxNow.source === 'live' ? 'today' : 'on the day'}`, below != null && below < 0 && `${Math.abs(below).toFixed(1)}% below its record`].filter(Boolean).join(' · ') })],
    () => ({
      title: 'S&P 500',
      lead: priceLead({ name: 'S&P 500', rows: spxRows, now: spxNow, when: whenText(spxNow, prices.now), holidays: seriesGaps(spxRows) }),
      inputs: [[spxNow.source === 'live' ? 'Live price' : `Close on ${day(spxNow.date)}`, usd(spxNow.price)], record != null && ['Record', usd(record)], below != null && ['Against its record', percent(below)]],
      rule: 'mood',
    }), { class: 'market-button', label: `S&P 500, ${usd(spxNow.price)}` }));
  // The families (B, 13 Dec 2026): each sleeve a band in its own color, with its funds under it; a fund whose sleeve
  // is none of the three comes after them.
  const grouped = new Set(rows.map((r) => r.key)), loose = result.positions.filter((p) => !grouped.has(p.sleeve));
  const lists = [
    ...rows.map((r) => h('section', { class: 'family-block', 'aria-label': r.label, 'data-family-block': r.key }, familyHead(r, sleeveScale),
      h('ul', { class: 'fund-list' }, result.positions.filter((p) => p.sleeve === r.key).map((p) => card(p, r.count === 1 ? r.label : undefined))))),
    loose.length > 0 && h('section', { class: 'family-block', 'aria-label': 'Other funds' }, h('ul', { class: 'fund-list' }, loose.map((p) => card(p)))),
  ];

  return h('section', { 'data-view': 'portfolio' },
    h('h2', { class: 'screen-title', text: 'Portfolio' }),
    // The value and its line are the screen's card: ink in the light scheme, the one dark object on the page.
    h('section', { class: 'card value-card ink-card' },
      h('div', { class: 'value-head' },
        h('p', { class: 'quiet label', text: 'Portfolio value' }),
        owned && h('span', { class: 'value-stamp', 'data-stamp': '', text: stamp })),
      figure(hero, () => ({
        title: 'Portfolio value',
        inputs: [['Total', usd(figures.value)], ['Invested', usd(figures.invested)], figures.gain != null && ['Gain', gainText(figures.gain, figures.gainPct)], ['Funds owned', String(summary.owned)], owned && ['Prices', stamp]],
        rule: 'totals',
      }), { class: 'hero-button', label: `Portfolio value, ${usd(figures.value, 0)}` }),
      figures.invested > 0 && h('p', { class: 'moves' }, figure([arrow(up ? 'up' : 'down'), `${gainText(figures.gain, figures.gainPct)} overall`], () => ({
        title: 'Gain',
        inputs: [['Value', usd(figures.value)], ['Invested, fees included', usd(figures.invested)], ['Gain', gainText(figures.gain, figures.gainPct)], ['Prices', stamp]],
        rule: 'totals',
      }), { id: 'gain', class: up ? 'move gain' : 'move loss' })),

    series.points.length >= VALUE_LINE_DAYS && h('div', { class: 'chart-block' },
      h('p', { class: 'quiet label chart-title', text: 'Value since the first purchase' }),
      h('button', { type: 'button', class: 'chart-button', 'aria-haspopup': 'dialog', 'aria-label': 'Value since the first purchase. Show the purchases.', onclick: (/** @type {Event} */ e) => explain({
        title: 'Purchases on the line',
        inputs: [...series.purchases.map((b) => /** @type {[string, string]} */ ([day(b.date), usd(b.usd)])), ['Put in', usd(lastPoint.putIn)], ['Value', usd(lastPoint.value)], ['Prices', stamp]],
        note: 'Each mark on the line is a day with a purchase, at its cost with fees. The dashed line adds them up.',
        rule: 'totals',
      }, /** @type {HTMLElement} */ (e.currentTarget)) }, valueLine(series, `Portfolio value from ${day(first.date)} to ${day(lastPoint.date)}, now ${usd(lastPoint.value)} against ${usd(lastPoint.putIn)} put in, with a mark on each of ${series.purchases.length} purchase days`)),
      chartSpan(day(first.date), figures.day ? 'Now' : day(lastPoint.date)),
      h('p', { class: 'quiet small', text: `A mark for each purchase. The dashed line is the ${usd(lastPoint.putIn, 0)} put in.` }))),

    lists,

    spxCard,

    result.projection.length > 1 && facts && h('section', { class: 'card chart-block' },
      h('h3', { text: `${facts.years}-year projection` }),
      projectionBand(result.projection, `Projected value over ${facts.years} years: from ${usd(facts.end_low, 0)} to ${usd(facts.end_high, 0)}, around ${usd(facts.end_mid, 0)}`),
      h('dl', { class: 'trio' }, [['Low', facts.end_low, '4% a year'], ['Middle', facts.end_mid, '7% a year'], ['High', facts.end_high, '10% a year']].map(([label, value, rate]) => h('div', null,
        h('dt', { text: String(label) }),
        h('dd', null, figure(usd(Number(value), 0), () => ({
          title: `${label} outcome`,
          inputs: [['Growth', String(rate)], ['Years', String(facts.years)], ['Monthly amount', usd(facts.monthly, 0)], ['Put in', usd(facts.put_in, 0)], ['Value at the end', usd(Number(value), 0)]],
          note: 'An illustration of steady investing, not a forecast.',
          rule: 'projection',
        }), { id: `projection-${String(label).toLowerCase()}`, class: 'strong' }))))),
      h('p', { class: 'quiet small', text: `An illustration, not a forecast. The dashed line is the ${usd(facts.put_in, 0)} put in.` })));
}
