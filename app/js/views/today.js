/**
 * Today: the decision in a few words with the buying window under it. When a buy is due, the orders with
 * their total and one button. Once the month is done, the next buy: its day and the orders it would place at today's
 * prices (B, 16 Dec 2026). Always: the portfolio's value with today's move and the gain overall as two tiles, at the
 * live prices while they count (B, 17 Dec 2026), its mix by family against the targets, and the open dips: on a buying
 * day the mix first, in a done month the dips' cards first.
 *
 * @module app/views/today
 */
import { h } from '../dom.js';
import { usd, shares, percent, day, dayShort } from '../format.js';
import { buyingWindow, sessionNote } from '../window.js';
import { decisionHeader } from './header.js';
import { figure } from './figure.js';
import { roll } from './roll.js';
import { arrow } from './icons.js';
import { sparkline, chartSpan, VALUE_LINE_DAYS } from './charts.js';
import { dipCard } from './gauge.js';
import { fundId } from './pill.js';
import { familyRows, mixCard } from './families.js';
import { liveTime } from '../live.js';
import { priceStamp } from './stamp.js';
import { isTradingDay } from '../../../engine/index.js';
import { previousTradingDay } from '../../../job/calendar.js';

/** @import { Result, Action, Order, OrderTotal, SleeveLabel } from '../../../engine/types.js' */
/** @import { LiveView } from '../../../engine/live-value.js' */
/** @import { LivePrice } from '../live.js' */
/** @import { Behind } from './figure.js' */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MINUS = '\u2212';
/** Said under the next buy's inputs. */
const NEXT_NOTE = 'At today\u2019s prices, on today\u2019s holdings. The orders can change until the window opens, as prices move.';

/** A date with its weekday: "Tuesday, 02 Feb 2027". @param {string} iso YYYY-MM-DD */
export const weekdayDate = (iso) => `${WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]}, ${day(iso)}`;

/** @param {string} ym YYYY-MM @returns {string} the month after */
export const monthAfter = (ym) => {
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
};

/** @param {string} iso YYYY-MM-DD @returns {string} the day after */
const dayAfter = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);

/** The first day London trades after a date. @param {string} iso YYYY-MM-DD @param {string[]} holidays */
export function nextSession(iso, holidays) {
  let d = dayAfter(iso);
  while (!isTradingDay(d, holidays)) d = dayAfter(d);
  return d;
}

/**
 * The decision, in words. A month that is done looks ahead: the next buying day, and the orders it would place at
 * today's prices when they are given. Any other state shows this month's own.
 *
 * @param {Action} action
 * @param {Order[]} orders
 * @param {OrderTotal | undefined} total
 * @param {string[]} holidays
 * @param {{ orders: Order[] } | null} [next]  the next buy at today's prices, once the month is done
 * @returns {{ decision: string, detail: string, month: string, buy: boolean }}
 */
export function decide(action, orders, total, holidays, next = null) {
  const name = MONTHS[Number(action.ym.slice(5, 7)) - 1];
  if (action.state === 'done') {
    const month = monthAfter(action.ym), w = buyingWindow(action.today_iso, holidays, month);
    if (!w.nextDay || !w.nextDate) return { decision: `Done for ${name}`, detail: '', month, buy: false };
    const n = next?.orders.length ?? 0;
    const sized = !next ? '' : n > 0
      ? ` At today\u2019s prices, ${n} ${n === 1 ? 'order' : 'orders'} to the ${n === 1 ? 'fund' : 'funds'} furthest under target.`
      : ' No order fits the monthly amount at today\u2019s prices.';
    return { decision: `Buy on ${dayShort(w.nextDate)}`, detail: `${w.nextDay}.${sized}`, month, buy: false };
  }
  const decision = action.state === 'partial' ? 'Buy the rest' : 'Buy now';
  // A day London is closed inside the window (B, 16 Dec 2026): the buy is still due, on the next session.
  if (action.state !== 'late' && Number(action.today_iso.slice(8, 10)) <= 7 && !isTradingDay(action.today_iso, holidays)) {
    return { decision, detail: `London is closed today. Next session ${weekdayDate(nextSession(action.today_iso, holidays))}.`, month: action.ym, buy: true };
  }
  const sized = total && orders.length > 0
    ? `${orders.length} ${orders.length === 1 ? 'order' : 'orders'}, ${usd(total.spend + total.fees, 0)} with fees.`
    : 'No order fits the amount left.';
  const lead = action.state === 'late' ? 'The window closed on the 7th. ' : action.state === 'first' ? 'First purchase. ' : action.state === 'partial' ? `${usd(action.amount_usd, 0)} left. ` : '';
  return { decision, detail: `${lead}${sized}`, month: action.ym, buy: true };
}

/**
 * The orders as rows: the fund, then its cost with the shares and the limit under it. Each cost opens its inputs.
 * @param {Order[]} orders
 * @param {(ticker: string) => Node | null} pill
 * @param {string | null} asOf
 * @param {{ note?: string, next?: boolean }} [o]  `note` is said under the inputs; `next` marks the next buy's rows
 *   apart from this month's
 */
function orderRows(orders, pill, asOf, { note, next = false } = {}) {
  return h('ul', { class: 'order-rows' }, orders.map((o) => h('li', { [next ? 'data-next-order' : 'data-order']: o.ticker },
    fundId(pill(o.ticker), o.label),
    h('p', { class: 'order-sum' },
      figure(usd(o.cost), () => ({
        title: `${o.ticker} order`,
        inputs: [['Shares', shares(o.shares)], [`Price on ${day(asOf)}`, usd(o.price, 4)], ['Limit', usd(o.limit)], ['Cost', usd(o.cost)]],
        note,
        rule: 'orders',
      }), { class: 'strong' }),
      h('span', { class: 'quiet small', text: `${shares(o.shares)} \u00d7 ${usd(o.limit)}` })))));
}

/**
 * The orders' fees and total. The total opens its inputs.
 * @param {OrderTotal} total
 * @param {{ title: string, id: string, note?: string }} o
 */
function ordersFoot(total, { title, id, note }) {
  return h('p', { class: 'orders-foot' },
    h('span', { class: 'quiet', text: `Fees about ${usd(total.fees)}` }),
    h('span', null, h('span', { class: 'quiet', text: 'Total ' }), figure(usd(total.spend + total.fees), () => ({
      title,
      inputs: [['Amount to invest', usd(total.amount)], ['Cost of the orders', usd(total.spend)], ['Fees', usd(total.fees)], ['Total', usd(total.spend + total.fees)], ['Left over', usd(total.left)]],
      note,
      rule: 'orders',
    }), { id, class: 'strong' })));
}

/**
 * What a move is over, in the words after its amount. A move ends on the latest stored close, which is often not
 * today's and, in a month's first days, not this month's, so "today" and "this month" are said only while they are
 * true (rule 12; B, 16 Dec 2026).
 * @param {'day' | 'month'} span
 * @param {string} to     YYYY-MM-DD, the close the move ends on
 * @param {string} today  YYYY-MM-DD, the date the engine calls today
 * @returns {string} "today" or "on 15 Dec"; "this month" or "in December"
 */
export function moveOver(span, to, today) {
  if (span === 'day') return to === today ? 'today' : `on ${dayShort(to)}`;
  return to.slice(0, 7) === today.slice(0, 7) ? 'this month' : `in ${MONTHS[Number(to.slice(5, 7)) - 1]}`;
}

/**
 * The Today tile's title (B, 17 Dec 2026). With live prices that count, the move is over the live day's session:
 * "Today" while that day is the engine's today (Muscat), its date otherwise, and the close it is told against when that
 * close is older than the London session before it (a missed run). With no live day, rule 12's words for the last two
 * closes. Nothing to say without a move.
 * @param {{ day: string | null, move: { from: string, to: string } | null }} figures
 * @param {string} today      YYYY-MM-DD, the date the engine calls today
 * @param {string[]} holidays London market holidays
 * @returns {string}
 */
export function dayTitle(figures, today, holidays) {
  const move = figures.move;
  if (!move) return '';
  if (figures.day) {
    if (move.from !== previousTradingDay(figures.day, holidays)) return `Since the ${dayShort(move.from)} close`;
    return figures.day === today ? 'Today' : `On ${dayShort(figures.day)}`;
  }
  const over = moveOver('day', move.to, today);
  return over[0].toUpperCase() + over.slice(1);
}

/** An amount with its sign. @param {number} n */
const signedUsd = (n) => `${n >= 0 ? '+' : MINUS}${usd(Math.abs(n))}`;
/** A gain with its percent, when there is something invested to take a percent of. @param {number | null} gain @param {number | null} pct */
const gainText = (gain, pct) => (gain == null ? usd(gain) : pct == null ? signedUsd(gain) : `${signedUsd(gain)} (${percent(pct)})`);
/** @param {string} s */
const lower = (s) => s[0].toLowerCase() + s.slice(1);

/**
 * One of the value's two tiles (B, 17 Dec 2026, option C): what it is over, the amount with its arrow and sign in the
 * gain or loss color, and its percent under it. The amount rolls like the value; its plain words stay for screen
 * readers. A tile opens what is behind it.
 * @param {{ key: string, id: string, name: string, amount: number, pct: number | null, behind: () => Behind }} t
 */
function tile({ key, id, name, amount, pct, behind }) {
  const up = amount >= 0, figureText = h('span', { class: 'tile-figure' });
  roll(figureText, signedUsd(amount));
  figureText.querySelector(':scope > .roll-text')?.setAttribute('data-tile-text', '');
  return h('li', { 'data-tile': key },
    figure([
      h('span', { class: 'tile-name', 'data-tile-name': '', text: name }),
      h('strong', { class: `tile-amount ${up ? 'gain' : 'loss'}`, 'data-tile-amount': '' }, arrow(up ? 'up' : 'down'), figureText),
      pct != null && h('span', { class: 'tile-pct', 'data-tile-pct': '', text: percent(pct) }),
    ], behind, { id, class: 'result-tile', label: `${name}: ${signedUsd(amount)}${pct != null ? `, ${percent(pct)}` : ''}` }));
}

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @param {string | null} o.asOf  the close date of the prices
 * @param {string[]} o.holidays   London market holidays
 * @param {Date | string | number} o.now  the moment, for today's buying session and the live prices' times
 * @param {LiveView | null} o.figures  the value, the gain overall and the moves, at the live prices that count
 * @param {Record<string, LivePrice>} [o.livePrices]  the sheet's rows, for each live price's time
 * @param {(ticker: string) => Node | null} o.pill
 * @param {(opener: HTMLElement) => void} o.onSeeOrders
 * @param {SleeveLabel[] | null} [o.families]  the sleeves' keys and labels, in the order the result gives them
 * @param {Node | null} [o.live]  the live prices block, or null when no sheet is set (and in the demo)
 * @param {{ orders: Order[], total: OrderTotal } | null} [o.next]  once the month is done, the next buy at today's
 *   prices: the orders rule 6 places for next month's amount on today's holdings
 * @returns {HTMLElement}
 */
export function todayView({ result, asOf, holidays, now, figures, livePrices = {}, pill, onSeeOrders, families, live = null, next = null }) {
  if (!result || !figures) return h('section', { 'data-view': 'today' }, h('h2', { class: 'screen-title', text: 'Today' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const action = result.action[0], summary = result.summary[0], total = result.order_total[0], orders = result.buy_plan;
  const d = decide(action, orders, total, holidays, next);
  const ahead = !d.buy && next && next.orders.length > 0 && next.total
    ? [orderRows(next.orders, pill, asOf, { note: NEXT_NOTE, next: true }), ordersFoot(next.total, { title: 'Next buy total', id: 'next-total', note: NEXT_NOTE })]
    : null;
  const today = action.today_iso, clock = new Date(now);

  // The value at the prices now (B, 17 Dec 2026): live while London trades, and the stamp says which prices they are.
  const owned = figures.funds.filter((f) => f.shares > 0);
  const { text: stamp, latest } = priceStamp(figures, livePrices, clock, asOf);
  /** @param {(typeof owned)[number]} f */
  const source = (f) => (f.live ? `live ${liveTime(livePrices[f.ticker]?.at ?? latest ?? 0, clock)}` : `close ${dayShort(f.date)}`);
  const hero = h('span', { class: d.buy ? 't-hero compact' : 't-hero' });
  roll(hero, usd(figures.value, 0), 'value');   // whole dollars; the sheet behind the figure has the cents
  const month = figures.month, monthOver = month ? moveOver('month', month.to, today) : '';
  const valueFigure = figure(hero, () => ({
    title: 'Portfolio value',
    inputs: [
      ...owned.map((f) => /** @type {[string, string]} */ ([`${f.ticker}: ${shares(f.shares)} \u00d7 ${usd(f.price, f.live ? 2 : 4)}, ${source(f)}`, usd(f.value)])),
      ['Total', usd(figures.value)], ['Invested', usd(figures.invested)],
      figures.gain != null && ['Gain overall', gainText(figures.gain, figures.gainPct)],
      month && [monthOver[0].toUpperCase() + monthOver.slice(1), signedUsd(month.usd)],
      month && month.paidIn > 0 && [`Purchases ${monthOver}`, usd(month.paidIn)],
      ['Prices', stamp],
    ],
    rule: 'totals',
  }), { class: 'hero-button', label: `Portfolio value, ${usd(figures.value, 0)}` });

  const move = owned.length > 0 ? figures.move : null, title = move ? dayTitle(figures, today, holidays) : '';
  const tiles = [
    move && tile({ key: 'today', id: 'move-day', name: title, amount: move.usd, pct: move.fromValue > 0 ? move.usd / move.fromValue * 100 : null, behind: () => ({
      title: `Move ${lower(title)}`,
      inputs: [
        ...owned.map((f) => /** @type {[string, string]} */ ([f.ticker, signedUsd(f.move)])),
        [figures.day ? 'Value now' : `Value on ${day(move.to)}`, usd(move.toValue)], [`Value on ${day(move.from)}`, usd(move.fromValue)],
        ['Paid in since then', usd(move.paidIn)], ['Move', signedUsd(move.usd)],
      ],
      note: figures.day
        ? `The change in value since the ${dayShort(move.from)} close, at the live prices, less what was paid in for purchases since then.`
        : 'The change in value between the two closes, less what was paid in for purchases since the first of them.',
      rule: 'moves',
    }) }),
    owned.length > 0 && figures.gain != null && tile({ key: 'overall', id: 'gain-overall', name: 'Overall', amount: figures.gain, pct: figures.gainPct, behind: () => ({
      title: 'Gain overall',
      inputs: [
        ...owned.filter((f) => f.gain != null).map((f) => /** @type {[string, string]} */ ([`${f.ticker}: ${usd(f.value)} on ${usd(f.invested)} put in`, gainText(f.gain, f.gainPct)])),
        ['Value', usd(figures.value)], ['Invested, fees included', usd(figures.invested)], ['Gain overall', gainText(figures.gain, figures.gainPct)],
      ],
      rule: 'totals',
    }) }),
  ].filter(Boolean);
  const points = figures.series.points.slice(-30), mix = summary.total > 0 ? familyRows(result, families, asOf) : null;

  // The mix (B, 13 Dec 2026): once something is bought, where the money is against where it is meant to be.
  const mixBlock = mix && h('section', { class: 'mix-block' },
    h('div', { class: 'block-head' },
      h('h3', { text: 'Portfolio mix' }),
      h('a', { class: 'pill', href: '#portfolio', text: 'See Portfolio' })),
    mixCard(mix.rows, mix.other));
  const dipsBlock = result.dips.length > 0 && h('section', { class: 'dips-block' },
    h('div', { class: 'block-head' },
      h('h3', { text: `${result.dips.length} ${result.dips.length === 1 ? 'dip' : 'dips'} open` }),
      h('a', { class: 'pill', href: '#dips', text: 'See Dips' })),
    !d.buy && h('div', { class: 'dip-cards' }, result.dips.slice(0, 2).map((dip) => dipCard(dip, { href: '#dips', pill: pill(dip.ticker) }))));

  const valueBlock = h('section', { class: 'value-block' },
    h('div', { class: 'value-head' },
      h('p', { class: 'quiet label', text: 'Portfolio value' }),
      owned.length > 0 && h('span', { class: 'value-stamp', 'data-stamp': '', text: stamp })),
    h('div', { class: 'value-row' }, valueFigure),
    tiles.length > 0 && h('ul', { class: 'result-tiles' }, tiles),
    // the line waits for a week of prices, as Portfolio's does (B, 12 Dec 2026)
    !d.buy && points.length >= VALUE_LINE_DAYS && sparkline(points.map((p) => p.value), `Portfolio value from ${day(points[0].date)} to ${figures.day ? 'now' : day(points[points.length - 1].date)}`),
    !d.buy && points.length >= VALUE_LINE_DAYS && chartSpan(day(points[0].date), figures.day ? 'Now' : day(points[points.length - 1].date)));

  return h('section', { 'data-view': 'today' },
    decisionHeader({ date: weekdayDate(today), pricesFrom: asOf ? day(asOf) : '', decision: d.decision, detail: d.detail, today, holidays, month: d.month, session: d.buy ? sessionNote(now, holidays) : null, ink: !d.buy, body: ahead }),

    d.buy && orders.length > 0 && h('section', { class: 'card orders-card', 'aria-label': 'Orders' },
      orderRows(orders, pill, asOf),
      total && ordersFoot(total, { title: 'Order total', id: 'orders-total' }),
      h('button', { type: 'button', class: 'primary', 'data-open': 'orders', text: 'See Orders', onclick: (/** @type {Event} */ e) => onSeeOrders(/** @type {HTMLElement} */ (e.currentTarget)) })),

    // A buying day keeps the day's prices beside the orders (B, 16 Dec 2026); a done month shows how the portfolio is
    // doing first, under the decision (B, 17 Dec 2026).
    d.buy ? [live, valueBlock] : [valueBlock, live],

    // What can be acted on comes first (B, 13 Dec 2026): on a buying day the dips are one line, under the mix;
    // in a done month their cards are the day's only action, so they come before it.
    d.buy ? [mixBlock, dipsBlock] : [dipsBlock, mixBlock]);
}
