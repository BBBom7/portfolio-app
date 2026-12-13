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
import { targetRow, barScale, gapText } from './bars.js';

/** @import { Result, Position } from '../../../engine/types.js' */
/** @import { valueSeries } from '../chart.js' */

const MINUS = '\u2212';

/** @param {number | null} n a gain or a loss, with its sign */
const signed = (n) => (n == null ? usd(n) : `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`);
/** A gain with its percent, when there is something invested to take a percent of. @param {number | null} gain @param {number | null} pct */
const gainText = (gain, pct) => (pct == null ? signed(gain) : `${signed(gain)} (${percent(pct)})`);

/**
 * Everything about one fund.
 * @param {Position} p
 * @param {string | null} asOf
 */
const fundBehind = (p, asOf) => ({
  title: p.label ? `${p.ticker} ${p.label}` : p.ticker,
  inputs: /** @type {Array<[string, string] | false>} */ ([
    ['Shares', shares(p.shares)], [`Price on ${day(asOf)}`, usd(p.price, 4)], ['Value', usd(p.value)],
    ['Invested', usd(p.invested)], p.shares > 0 && ['Average cost', usd(p.avg_price, 4)], p.shares > 0 && ['Gain', gainText(p.gain, p.gain_pct)],
    ['Weight', weight(p.weight)], ['Target', weight(p.target)], ['Gap', gapText(p.gap_usd)],
    p.month != null && ['One-month change', percent(p.month)], p.quarter != null && ['Three-month change', percent(p.quarter)], ['Status', p.status],
  ]),
  rule: 'funds',
});

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @param {string | null} o.asOf
 * @param {ReturnType<typeof valueSeries>} o.series
 * @param {(ticker: string) => Node | null} o.pill
 * @returns {HTMLElement}
 */
export function portfolioView({ result, asOf, series, pill }) {
  if (!result) return h('section', { 'data-view': 'portfolio' }, h('h2', { class: 'screen-title', text: 'Portfolio' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const summary = result.summary[0], facts = result.proj_facts[0], up = summary.gain >= 0;
  const hero = h('span', { class: 't-hero' });
  roll(hero, usd(summary.total, 0), 'value');   // whole dollars; the sheet behind the figure has the cents
  const scale = barScale(result.positions), sleeveScale = barScale(result.sleeves);
  const first = series.points[0], lastPoint = series.points[series.points.length - 1];

  return h('section', { 'data-view': 'portfolio' },
    h('h2', { class: 'screen-title', text: 'Portfolio' }),
    // The value and its line are the screen's card: ink in the light scheme, the one dark object on the page.
    h('section', { class: 'card value-card ink-card' },
      h('p', { class: 'quiet label', text: 'Portfolio value' }),
      figure(hero, () => ({
        title: 'Portfolio value',
        inputs: [['Total', usd(summary.total)], ['Invested', usd(summary.invested)], ['Gain', gainText(summary.gain, summary.gain_pct)], ['Funds owned', String(summary.owned)], ['Prices from', day(asOf)]],
        rule: 'totals',
      }), { class: 'hero-button', label: `Portfolio value, ${usd(summary.total, 0)}` }),
      summary.invested > 0 && h('p', { class: 'moves' }, figure([arrow(up ? 'up' : 'down'), `${gainText(summary.gain, summary.gain_pct)} overall`], () => ({
        title: 'Gain',
        inputs: [['Value', usd(summary.total)], ['Invested, fees included', usd(summary.invested)], ['Gain', gainText(summary.gain, summary.gain_pct)]],
        rule: 'totals',
      }), { id: 'gain', class: up ? 'move gain' : 'move loss' })),

    series.points.length >= VALUE_LINE_DAYS && h('div', { class: 'chart-block' },
      h('p', { class: 'quiet label chart-title', text: 'Value since the first purchase' }),
      h('button', { type: 'button', class: 'chart-button', 'aria-haspopup': 'dialog', 'aria-label': 'Value since the first purchase. Show the purchases.', onclick: (/** @type {Event} */ e) => explain({
        title: 'Purchases on the line',
        inputs: [...series.purchases.map((b) => /** @type {[string, string]} */ ([day(b.date), usd(b.usd)])), ['Put in', usd(lastPoint.putIn)], ['Value', usd(lastPoint.value)]],
        note: 'Each mark on the line is a day with a purchase, at its cost with fees. The dashed line adds them up.',
        rule: 'totals',
      }, /** @type {HTMLElement} */ (e.currentTarget)) }, valueLine(series, `Portfolio value from ${day(first.date)} to ${day(lastPoint.date)}, now ${usd(lastPoint.value)} against ${usd(lastPoint.putIn)} put in, with a mark on each of ${series.purchases.length} purchase days`)),
      chartSpan(day(first.date), day(lastPoint.date)),
      h('p', { class: 'quiet small', text: `A mark for each purchase. The dashed line is the ${usd(lastPoint.putIn, 0)} put in.` }))),

    // The lists (B, 13 Dec 2026, "cards"): the title on the page, and each sleeve and each fund a card of its own.
    h('section', { class: 'list-block' },
      h('h3', { text: 'Mix by sleeve' }),
      h('ul', { class: 'targets' }, result.sleeves.map((s) => {
        const gap = (s.target - s.weight) / 100 * summary.total;
        return targetRow({ name: s.sleeve, weight: s.weight, target: s.target, gapUsd: summary.total > 0 ? gap : null, scale: sleeveScale, id: `sleeve-${s.sleeve}`,
          behind: () => ({ title: s.sleeve, inputs: [['Value', usd(s.value)], ['Weight', weight(s.weight)], ['Target', weight(s.target)], ['Gap', gapText(summary.total > 0 ? gap : null)]], rule: 'sleeves' }) });
      }))),

    h('section', { class: 'list-block' },
      h('h3', { text: 'Funds' }),
      h('ul', { class: 'targets' }, result.positions.map((p) => targetRow({
        name: p.ticker, detail: p.label, weight: p.weight, target: p.target, gapUsd: p.gap_usd, scale, pill: pill(p.ticker), id: p.ticker, holding: true,
        extra: p.shares > 0 ? `${shares(p.shares)} shares, ${usd(p.value)}. Gain ${gainText(p.gain, p.gain_pct)}.` : 'Not bought yet.',
        behind: () => fundBehind(p, asOf),
      })))),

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
