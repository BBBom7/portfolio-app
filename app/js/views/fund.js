/**
 * A fund's own page (B, 18 Dec 2026, draft H): a full page, opened from a column on Today or a fund's card on
 * Portfolio. Top to bottom: the fund's tile, ticker and name; its price, live while that counts, with its last move
 * and what London's buying session is doing; the price line over a chosen range, read by touch, with its high and
 * low, each purchase marked and the average cost dashed; the dip it is on, if any; the position (value, gain, share
 * against the target, shares, average cost, money paid in); key figures; the price change over each period; the
 * fund's details (its logo and its yearly cost); and its purchases. Every figure opens what is behind it.
 *
 * The engine's figures are shown as they are. The year's range, the periods and the buying session are read off the
 * stored closes and the clock (figures.js), and decide nothing.
 *
 * @module app/views/fund
 */
import { h, fill } from '../dom.js';
import { usd, shares, percent, weight, day, dayShort } from '../format.js';
import { figure, explain } from './figure.js';
import { arrow, icon } from './icons.js';
import { fundChart } from './pricechart.js';
import { familyVars } from './families.js';
import { gapText, shareScale } from './bars.js';
import { purchaseLines } from './activity.js';
import { targetBar } from '../chart.js';
import { priceNow } from '../prices.js';
import { fundRanges, yearRange, sessionWords, costText, hiddenDips, bonusMonth } from '../figures.js';
import { liveTime } from '../live.js';
import { EXCHANGE_NAME, CURRENCY } from './tickets.js';

/** @import { Result } from '../../../engine/types.js' */
/** @import { LiveView } from '../../../engine/live-value.js' */
/** @import { PriceData } from './portfolio.js' */
/** @import { PriceRow } from '../prices.js' */
/** @import { FundDetail } from '../figures.js' */
/** @import { StoredBuy } from '../merge.js' */
/** @import { Behind } from './figure.js' */

const MINUS = '−';
/** @param {number} n */
const signedUsd = (n) => `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`;
/** A percent that shows as 0.0% is neither a rise nor a fall: no sign, no color, no arrow. @param {number} n */
const flat = (n) => Math.abs(n) < 0.05;
/** @param {number} n */
const percentWords = (n) => (flat(n) ? '0.0%' : percent(n));
/** @param {number} n */
const tone = (n) => (flat(n) ? '' : n < 0 ? 'loss' : 'gain');
/** What a purchase cost, fee included. @param {StoredBuy} b */
const cost = (b) => (Number(b.shares) || 0) * (Number(b.price) || 0) + (Number(b.fee) || 0);

/**
 * What a fund's page remembers between two drawings: the price line's range.
 * @typedef {{ range: string }} FundChoice
 */

/**
 * @param {object} o
 * @param {string} o.ticker
 * @param {Result | null} o.result
 * @param {LiveView | null} o.figures  each fund's value and gain at its price now
 * @param {string | null} o.asOf       the close date of the prices
 * @param {PriceData | null} o.prices  the stored closes, the live prices and the purchases
 * @param {Array<{ ticker: string, name?: string, label?: string }>} o.plan
 * @param {(ticker: string, size?: number) => Node | null} o.tile
 * @param {FundDetail} [o.detail]      the fund's yearly cost, when the owner has entered it
 * @param {Date | string | number} o.now
 * @param {string[]} o.holidays        London market holidays
 * @param {Set<string>} [o.waiting]    ids of purchases not yet stored on GitHub
 * @param {FundChoice} [o.choice]      kept by the app from one drawing to the next
 * @param {(opener: HTMLElement) => void} o.onDetails  opens the fund's details
 * @returns {HTMLElement}
 */
export function fundView({ ticker, result, figures, asOf, prices, plan, tile, detail = {}, now, holidays, waiting = new Set(), choice = { range: '3M' }, onDetails }) {
  const p = result?.positions.find((x) => x.ticker === ticker), f = figures?.funds.find((x) => x.ticker === ticker);
  if (!result || !figures || !p || !prices) {
    return h('section', { 'data-view': 'fund' }, h('h2', { class: 'screen-title', text: ticker }), h('p', { text: result && !p ? 'This fund is not in the plan.' : 'The data has not been loaded on this phone yet.' }));
  }
  const rows = prices.funds[ticker] ?? [], clock = new Date(now).getTime();
  // The price now, live when the live price is newer than the last close, as Today decides it.
  const price = priceNow({ rows, live: prices.live[ticker], after: figures.last ?? asOf });
  const liveAt = price?.source === 'live' ? `Live at ${liveTime(Number(price.at), clock)}` : '';
  const lineRows = /** @type {PriceRow[]} */ (price?.source === 'live' ? [...rows, [String(price.time).slice(0, 10), price.price, price.price, 'live']] : rows);
  const ranges = fundRanges(rows, holidays), year = yearRange(rows);
  const mine = /** @type {StoredBuy[]} */ (prices.buys.filter((b) => b.ticker === ticker)).sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  const owned = p.shares > 0, value = f?.value ?? p.value, gain = f?.gain ?? p.gain, gainPct = f?.gainPct ?? p.gain_pct;
  const name = plan.find((x) => x.ticker === ticker), label = p.label ?? name?.label ?? name?.name ?? '';
  const today = result.action[0].today_iso;

  const view = h('section', { 'data-view': 'fund', 'data-fund': ticker });
  // The price and its last move; while a finger holds a day on the line, that day's close, and what is under the line
  // steps back, as it still says today's figures.
  const priceEl = h('p', { class: 'page-price', 'data-fund-price': '' }), moveEl = h('p', { class: 'page-move', 'data-fund-move': '' });
  /** @param {PriceRow | null} held */
  function showPrice(held) {
    view.toggleAttribute('data-touch', held !== null);
    if (held) {
      priceEl.textContent = usd(held[2]);
      fill(moveEl, h('span', { class: 'state', 'data-read-day': '', text: held[3] === 'live' ? liveAt : `Close on ${day(held[0])}` }));
      return;
    }
    priceEl.textContent = price ? usd(price.price) : usd(p?.price ?? null);
    const session = sessionWords(now, holidays);
    const moved = price && price.base != null && price.change != null ? price.price - price.base : null;
    const when = price?.source === 'live' ? (String(price.time).slice(0, 10) === today ? 'today' : `on ${dayShort(String(price.time).slice(0, 10))}`) : `on ${dayShort(price?.date)}`;
    fill(moveEl,
      moved != null && price?.change != null && h('span', { class: `page-move-figure ${tone(price.change)}`, 'data-fund-change': '' },
        !flat(price.change) && arrow(moved < 0 ? 'down' : 'up'), `${Math.abs(moved) < 0.005 ? usd(0) : signedUsd(moved)} (${percentWords(price.change)}) ${when}`),
      liveAt && h('span', { class: 'state', 'data-live-at': '', text: liveAt }),
      h('span', { class: 'state', 'data-session': session.state, text: session.text }));
  }
  showPrice(null);

  const hero = h('div', { class: 'hero ink-card', 'data-hero': '' },
    h('div', { class: 'ident', 'data-pin-after': '' }, tile(ticker, 48),
      h('div', null, h('h2', { class: 'ident-ticker', 'data-ticker': ticker, text: ticker }), h('p', { class: 'ident-line', 'data-ident': '', text: [label, CURRENCY, EXCHANGE_NAME].filter(Boolean).join(' · ') }))),
    priceEl, moveEl,
    lineRows.length > 1 && fundChart({ ticker, rows: lineRows, ranges, range: choice.range, buys: prices.buys, average: owned ? p.avg_price : null, onRead: showPrice, onRange: (range) => { choice.range = range; } }));

  // The dip this fund is on: one row that opens Dips. It is said after the month's bonus is used too.
  const dip = result.dips.find((d) => d.ticker === ticker), waitingDip = dip ? null : hiddenDips(result).find((d) => d.ticker === ticker), anyDip = dip ?? waitingDip;
  const dipRow = anyDip && h('a', { class: 'row', href: '#dips', 'data-row': 'dip' },
    h('span', null, h('b', { text: anyDip.level_name }), h('small', { text: !dip ? `On Dips, ${bonusMonth(result.action[0].ym).month} bonus used` : dip.no_extra ? 'On Dips' : 'On Dips, with a suggested extra buy' })), h('span', { class: 'go' }, icon('chevron', 20)));

  // The position, for a fund that is held. Its value and gain are at the price now; its share, target and gap stay
  // on the closes, as the orders use them (B, 17 Dec 2026).
  const priceWords = f?.live ? liveAt.toLowerCase() : `close ${dayShort(f?.date ?? asOf)}`;
  const bar = targetBar({ weight: p.weight, target: p.target }, shareScale(p));
  const bought = mine.map((b) => /** @type {[string, string]} */ ([`${day(b.date)}: ${shares(Number(b.shares))} at ${usd(Number(b.price))}, fee ${usd(Number(b.fee) || 0)}`, usd(cost(b))]));
  /** A row of the position that opens its inputs. @param {string} key @param {string} shown @param {() => Behind} behind @param {string} id */
  const fact = (key, shown, behind, id) => h('div', null, h('dt', { text: key }), h('dd', null, figure(shown, behind, { id, label: `${key}: ${shown}` })));
  const position = owned && h('section', { class: 'position', 'data-position': '', 'aria-label': 'Your position', vars: familyVars(p.sleeve) },
    h('h3', { class: 'card-title', text: 'Your position' }),
    figure(usd(value), () => ({
      title: `${ticker} value`,
      inputs: [['Shares', shares(p.shares)], [`Price, ${priceWords}`, usd(f?.price ?? p.price, f?.live ? 2 : 4)], ['Value', usd(value)]],
      rule: 'funds',
    }), { id: 'fund-value', class: 'position-value', label: `Value, ${usd(value)}` }),
    gain != null && h('p', { class: 'position-gain' }, figure([!flat(gainPct ?? 0) && arrow(gain < 0 ? 'down' : 'up'), `${signedUsd(gain)}${gainPct == null ? '' : ` (${percentWords(gainPct)})`}`, h('span', { class: 'quiet', text: ' overall' })], () => ({
      title: `${ticker} gain`,
      inputs: [['Value', usd(value)], ['Paid in, with fees', usd(p.invested)], ['Gain', `${signedUsd(gain)}${gainPct == null ? '' : ` (${percentWords(gainPct)})`}`]],
      rule: 'funds',
    }), { id: 'fund-gain', class: `move ${tone(gainPct ?? gain)}` })),
    h('p', { class: 'meter-top', text: 'Share of the portfolio' }),
    h('span', { class: 'meter', role: 'img', 'aria-label': `${weight(p.weight)} of the portfolio, against a target of ${weight(p.target)}.`, vars: { '--fill': `${bar.fill}%`, '--mark': `${bar.mark}%` } }, h('span', { class: 'meter-fill' }), h('span', { class: 'meter-mark' })),
    figure([h('span', null, h('b', { 'data-share': '', text: weight(p.weight) }), h('small', { text: `Target ${weight(p.target)}` })), h('span', { 'data-gap': '', text: gapText(p.gap_usd) })], () => ({
      title: `${ticker} against its target`,
      inputs: [[`Value at the ${dayShort(asOf)} close`, usd(p.value)], ['Portfolio at that close', usd(result.summary[0].total)], ['Share', weight(p.weight)], ['Target', weight(p.target)], ['Gap', gapText(p.gap_usd)]],
      note: `The share, the target and the gap are at the ${dayShort(asOf)} close, as the orders use them.`,
      rule: 'funds',
    }), { id: 'fund-share', class: 'meter-foot', label: `${weight(p.weight)} of the portfolio, target ${weight(p.target)}, ${gapText(p.gap_usd)}` }),
    h('dl', { class: 'kv' },
      fact('Shares', shares(p.shares), () => ({ title: `${ticker} shares`, inputs: [...mine.map((b) => /** @type {[string, string]} */ ([day(b.date), shares(Number(b.shares))])), ['Shares held', shares(p.shares)]], rule: 'funds' }), 'fund-shares'),
      fact('Average cost, with fees', usd(p.avg_price), () => ({ title: `${ticker} average cost`, inputs: [['Paid in, with fees', usd(p.invested)], ['Shares bought', shares(mine.reduce((sum, b) => sum + (Number(b.shares) || 0), 0))], ['Average cost', usd(p.avg_price, 4)]], note: 'What was paid for the shares bought, fees included, for each share.', rule: 'funds' }), 'fund-average'),
      fact('Paid in, with fees', usd(p.invested), () => ({ title: `${ticker} paid in`, inputs: [...bought, ['Paid in, with fees', usd(p.invested)]], rule: 'funds' }), 'fund-paid')));

  // Key figures: the close before, the range over the last year with the last close marked on it, how far under the
  // year's high the last close is, and the fund's yearly cost when the owner has entered it.
  const lastClose = rows.at(-1), since = year?.whole ? null : rows[0]?.[0];
  /** @param {string} key @param {Node | string} shown @param {((e: Event) => void)} open @param {string} id @param {string} said */
  const stat = (key, shown, open, id, said) => h('div', { class: 'stat' }, h('dt', { text: key }), h('dd', null, h('button', { type: 'button', class: 'figure-button', 'data-fact': id, 'aria-haspopup': 'dialog', 'aria-label': `${key}: ${said}`, onclick: open }, shown)));
  /** @param {Behind} b */
  const opens = (b) => (/** @type {Event} */ e) => { explain(b, /** @type {HTMLElement} */ (e.currentTarget)); };
  const rangeName = year?.whole ? '52-week range' : 'Range since the record began';
  const stats = (price?.base != null || year) && h('section', { class: 'key-figures', 'data-key-figures': '' },
    h('h2', { class: 'section-title', text: 'Key figures' }),
    h('dl', { class: 'stats' },
      price?.base != null && stat('Previous close', h('b', { text: usd(price.base) }), opens({
        title: 'Previous close',
        inputs: [[price.source === 'live' ? `Close on ${day(lastClose?.[0])}` : `Close on ${day(rows.at(-2)?.[0])}`, usd(price.base, 4)], [price.source === 'live' ? liveAt : `Close on ${day(price.date)}`, usd(price.price, price.source === 'live' ? 2 : 4)]],
        note: 'The close the price’s last move is measured from.',
        rule: 'prices',
      }), 'fund-previous', usd(price.base)),
      year && stat(rangeName, h('span', { class: 'span', vars: { '--at': `${(year.at * 100).toFixed(1)}%` } },
        h('span', { class: 'span-ends' }, h('span', { 'data-low': '', text: usd(year.low) }), h('span', { 'data-high': '', text: usd(year.high) })),
        h('span', { class: 'span-track' }, h('span', { class: 'span-at' }))), opens({
        title: rangeName,
        inputs: [['Lowest close', usd(year.low)], ['Highest close', usd(year.high)], [`Close on ${day(lastClose?.[0])}`, usd(year.last)], since ? ['Record began', day(since)] : null],
        note: 'The lowest and the highest close of the last year of stored closes, with the last close marked between them.',
        rule: 'prices',
      }), 'fund-year', `${usd(year.low)} to ${usd(year.high)}`),
      year && stat(year.whole ? 'From the 52-week high' : 'From the high', h('b', { class: flat(year.fall) ? '' : 'loss', text: flat(year.fall) ? 'At the high' : percent(year.fall) }), opens({
        title: year.whole ? 'From the 52-week high' : 'From the high',
        inputs: [['Highest close', usd(year.high)], [`Close on ${day(lastClose?.[0])}`, usd(year.last)], ['From the high', flat(year.fall) ? 'At the high' : percent(year.fall)]],
        rule: 'prices',
      }), 'fund-fall', flat(year.fall) ? 'At the high' : percent(year.fall)),
      detail.cost != null && stat('Yearly cost of the fund', h('b', { text: costText(detail.cost) }), (e) => onDetails(/** @type {HTMLElement} */ (e.currentTarget)), 'fund-cost', costText(detail.cost))));

  // Performance: the price change over each period the record is long enough for, by rule 9.
  const performance = ranges.length > 0 && h('section', { class: 'performance', 'data-performance': '' },
    h('h2', { class: 'section-title', text: 'Performance' }),
    h('p', { class: 'section-line', text: 'Price change over each period' }),
    h('div', { class: 'perf', vars: { '--n': ranges.length } }, ranges.map((r) => figure([h('small', { text: r.name }), h('b', { class: tone(r.change), text: percentWords(r.change) })], () => ({
      title: `${ticker} over ${r.name}`,
      inputs: [[`Close on ${day(r.to)}`, usd(r.close, 4)], [`Open on ${day(r.from)}`, usd(r.open, 4)], ['Change', percentWords(r.change)]],
      rule: 'performance',
    }), { id: `perf-${r.name}`, class: 'perf-cell', label: `${r.name}: ${percentWords(r.change)}` }))));

  const details = h('button', { type: 'button', class: 'row', 'data-row': 'details', 'aria-haspopup': 'dialog', onclick: (/** @type {Event} */ e) => onDetails(/** @type {HTMLElement} */ (e.currentTarget)) },
    h('span', null, h('b', { text: 'Fund details' }), h('small', { text: 'Logo and yearly cost' })), h('span', { class: 'go' }, icon('chevron', 20)));

  const purchases = mine.length > 0 && h('section', { class: 'fund-purchases', 'data-fund-purchases': '' },
    h('h2', { class: 'section-title', text: 'Purchases' }),
    h('ul', { class: 'buys' }, mine.map((b) => {
      const inside = [
        h('span', { class: 'buy-main' }, h('b', { text: day(String(b.date ?? '')) }), h('small', { text: purchaseLines(b).detail })),
        h('span', { class: 'buy-side' }, h('b', { text: usd(cost(b)) }), b.id && waiting.has(b.id) && h('span', { class: 'mark', text: 'Waiting to sync' })),
      ];
      return h('li', { 'data-purchase': b.id ?? '' }, b.id ? h('a', { class: 'buy', href: `#purchase/${b.id}` }, inside) : h('div', { class: 'buy' }, inside));
    })));

  view.append(...[hero, dipRow, position, stats, performance, h('section', { class: 'go-rows' }, details), purchases].filter((n) => n instanceof Node));
  return view;
}
