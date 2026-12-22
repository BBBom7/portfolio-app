/**
 * Today (B, 18 Dec 2026): what the money is doing, first. The overall gain or loss as the headline, with its percent
 * and the money put in; the portfolio's value and the move on the last close; the gain line against the money put in,
 * with its ranges; each fund's gain as a column; and rows that open Dips and Portfolio. Every figure is at the live
 * prices while they count (B, 17 Dec 2026), and each opens what is behind it. Buying is a quiet notice beside the
 * name, which opens the orders sheet: the day-marks and the orders are there, not here.
 *
 * @module app/views/today
 */
import { h } from '../dom.js';
import { usd, shares, percent, day, dayShort } from '../format.js';
import { buyingWindow } from '../window.js';
import { figure, explain } from './figure.js';
import { roll } from './roll.js';
import { arrow, icon } from './icons.js';
import { gainChart, VALUE_LINE_DAYS } from './charts.js';
import { familyRows, familyName, familyVars, mixParts, mixLines } from './families.js';
import { gapText, gapSide } from './bars.js';
import { columns, bestAndWorst } from '../chart.js';
import { priceNow } from '../prices.js';
import { dayReading, feeParts, hiddenDips, bonusMonth } from '../figures.js';
import { liveTime } from '../live.js';
import { priceStamp } from './stamp.js';
import { isTradingDay } from '../../../engine/index.js';
import { previousTradingDay } from '../../../job/calendar.js';

/** @import { Result, Action, Order, OrderTotal, SleeveLabel } from '../../../engine/types.js' */
/** @import { LiveView, LiveFund } from '../../../engine/live-value.js' */
/** @import { LivePrice } from '../live.js' */
/** @import { PriceData } from './portfolio.js' */
/** @import { Behind } from './figure.js' */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MINUS = '\u2212';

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
  const decision = action.state === 'partial' ? 'Buy the rest' : 'Buy now', note = dueNote(action, holidays);
  // A day London is closed inside the window (B, 16 Dec 2026): the buy is still due, on the next session.
  if (closedToday(action, holidays)) return { decision, detail: note, month: action.ym, buy: true };
  const sized = total && orders.length > 0
    ? `${orders.length} ${orders.length === 1 ? 'order' : 'orders'}, ${usd(total.spend + total.fees, 0)} with fees.`
    : NO_ORDER;
  return { decision, detail: `${note}${note ? ' ' : ''}${sized}`, month: action.ym, buy: true };
}

/** Said when the amount left buys no whole share of any fund under its target. */
export const NO_ORDER = 'No order fits the amount left.';

/** A buy is due inside the window on a day London does not trade. @param {Action} action @param {string[]} holidays */
const closedToday = (action, holidays) => action.state !== 'done' && action.state !== 'late' && Number(action.today_iso.slice(8, 10)) <= 7 && !isTradingDay(action.today_iso, holidays);

/**
 * What stands out about a buy that is due, in one sentence; nothing on an ordinary buying day or once the month is
 * done. Said at the top of the orders sheet, and the first words of the decision.
 *
 * @param {Action} action
 * @param {string[]} holidays
 * @returns {string}
 */
export function dueNote(action, holidays) {
  if (action.state === 'done') return '';
  if (closedToday(action, holidays)) return `London is closed today. Next session ${weekdayDate(nextSession(action.today_iso, holidays))}.`;
  return action.state === 'late' ? 'The window closed on the 7th.' : action.state === 'first' ? 'First purchase.' : action.state === 'partial' ? `${usd(action.amount_usd, 0)} left.` : '';
}

/**
 * The buying notice beside the name (B, 18 Dec 2026): a quiet pill that opens the orders. While a buy is due and the
 * window (the 1st to the 7th) is open it says so, with a brass dot; a buy still due after the 7th says "Buy now" or
 * "Buy the rest" without one, because brass marks the open window alone; once the month is done it names the next
 * buying day.
 *
 * @param {Action} action
 * @param {string[]} holidays
 * @returns {{ text: string, open: boolean }}
 */
export function buyNotice(action, holidays) {
  if (action.state === 'done') {
    const w = buyingWindow(action.today_iso, holidays, monthAfter(action.ym));
    return { text: w.nextDate ? `Next buy on ${dayShort(w.nextDate)}` : `Done for ${MONTHS[Number(action.ym.slice(5, 7)) - 1]}`, open: false };
  }
  if (Number(action.today_iso.slice(8, 10)) <= 7) return { text: 'Buying window open', open: true };
  return { text: action.state === 'partial' ? 'Buy the rest' : 'Buy now', open: false };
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
/** @param {string[]} parts */
const list = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`);

/** An amount that shows as $0.00, and a percent that shows as 0.0%: neither is a gain or a loss, so neither has an arrow or a color. */
const noMoney = (/** @type {number} */ n) => Math.abs(n) < 0.005, noPercent = (/** @type {number} */ n) => Math.abs(n) < 0.05;
/** The class that colors a gain or a loss. @param {number} n @param {boolean} [none] */
const tone = (n, none = noMoney(n)) => (none ? '' : n < 0 ? 'loss' : 'gain');
/** An amount of money with its sign, but for one that shows as nothing. @param {number} n */
const moneyWords = (n) => (noMoney(n) ? usd(0) : signedUsd(n));
/** A percent with its sign, but for one that shows as nothing. @param {number} n */
const percentWords = (n) => (noPercent(n) ? '0.0%' : percent(n));

/** The columns last drawn, so that they grow in only when they are new or have changed. */
let drawnColumns = '';

/**
 * What Today remembers between two drawings: the gain line's range and which gain the columns show.
 * @typedef {{ range: string, shown: 'overall' | 'day' }} TodayChoice
 */

/**
 * What the ranked list of funds needs from the app: a fund's tile, and its page.
 * @typedef {object} RankParts
 * @property {(ticker: string, size?: number) => Node | null} tile
 * @property {(ticker: string) => void} onFund  opens a fund's own page
 */

/**
 * Every fund from the best to the worst (B, 22 Dec 2026): its tile and ticker with what it is worth, its part as a bar
 * from one line in the middle, and the part in words. Each opens the fund's own page.
 * @param {Array<{ ticker: string, value: number, size: number, main: string, tone: string, side: string }>} rows
 *   `size`: what the bar shows and the rows are ranked by; `main` and `side`: the part in words
 * @param {string} head  what the list ranks
 * @param {RankParts} parts
 * @returns {HTMLElement}
 */
function rankList(rows, head, { tile, onFund }) {
  const far = Math.max(0, ...rows.map((r) => Math.abs(r.size)));
  return h('div', null,
    h('p', { class: 'rank-head', text: head }),
    h('ul', { class: 'rank' }, [...rows].sort((a, b) => b.size - a.size).map((r) => h('li', { 'data-rank': r.ticker }, h('button', { type: 'button', onclick: () => onFund(r.ticker) },
      tile(r.ticker, 32),
      h('span', { class: 'rank-name' }, h('b', { 'data-ticker': r.ticker, text: r.ticker }), h('small', { text: `${usd(r.value, 0)} now` })),
      h('span', { class: 'rank-bar', 'data-way': r.size < 0 ? 'down' : 'up', 'aria-hidden': 'true', vars: { '--w': `${far > 0 ? (Math.abs(r.size) / far * 50).toFixed(2) : 0}%` } }, h('i')),
      h('span', { class: 'rank-sum' }, h('b', { class: r.tone, text: r.main }), h('small', { text: r.side })))))));
}

/**
 * What is behind the overall gain (B, 22 Dec 2026): what the prices made and what the order fees took, then every fund
 * from the best to the worst. The headline opens it, and so does the gain pinned in the top bar.
 * @param {LiveView} figures
 * @param {RankParts & { buys: Array<{ ticker: string, fee?: unknown }> }} o
 * @returns {Behind}
 */
export function overallBehind(figures, { buys, ...parts }) {
  const fees = feeParts(figures, buys);
  return {
    title: 'Gain overall', sum: true,
    inputs: [
      ...(fees
        ? /** @type {Array<[string, string, string?]>} */ ([['Price gain', moneyWords(fees.before), tone(fees.before)], [fees.orders === 1 ? 'Fee on 1 order' : `Fees on ${fees.orders} orders`, signedUsd(-fees.fees)]])
        : /** @type {Array<[string, string, string?]>} */ ([['Value', usd(figures.value)], ['Put in', usd(figures.invested)]])),
      ['Gain overall', gainText(figures.gain, figures.gainPct), figures.gain == null ? '' : tone(figures.gain)],
    ],
    more: rankList(figures.funds.flatMap((f) => (f.shares > 0 && f.gain != null
      ? [{ ticker: f.ticker, value: f.value, size: f.gain, main: moneyWords(f.gain), tone: tone(f.gain), side: f.gainPct == null ? '' : percentWords(f.gainPct) }] : [])), fees ? 'By fund, after fees' : 'By fund', parts),
    rule: 'totals',
  };
}

/**
 * The overall gain as the top bar pins it: its amount with its sign, and whether it is a gain or a loss. Nothing
 * while nothing is owned.
 * @param {LiveView | null} figures
 * @returns {{ text: string, tone: string } | null}
 */
export function pinnedGain(figures) {
  if (!figures || figures.gain == null || !figures.funds.some((f) => f.shares > 0)) return null;
  return { text: moneyWords(figures.gain), tone: tone(figures.gain) };
}

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @param {string | null} o.asOf  the close date of the prices
 * @param {string[]} o.holidays   London market holidays
 * @param {Date | string | number} o.now  the moment, for the live prices' times
 * @param {LiveView | null} o.figures  the value, the gain overall and the moves, at the live prices that count
 * @param {Record<string, LivePrice>} [o.livePrices]  the sheet's rows, for each live price's time
 * @param {(ticker: string, size?: number) => Node | null} o.tile  a fund's tile
 * @param {(opener: HTMLElement) => void} o.onOrders  opens the orders sheet
 * @param {(ticker: string) => void} o.onFund  opens a fund's own page
 * @param {SleeveLabel[] | null} [o.families]  the sleeves' keys and labels, in the order the result gives them
 * @param {Node | null} [o.live]  the live prices block, or null when no sheet is set (and in the demo)
 * @param {PriceData | null} [o.prices]  the stored closes and the live prices, for each fund's move
 * @param {TodayChoice} [o.choice]  kept by the app from one drawing to the next
 * @returns {HTMLElement}
 */
export function todayView({ result, asOf, holidays, now, figures, livePrices = {}, tile, onOrders, onFund, families, live = null, prices = null, choice = { range: 'All', shown: 'overall' } }) {
  if (!result || !figures) return h('section', { 'data-view': 'today' }, h('h2', { class: 'screen-title', text: 'Today' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const action = result.action[0], summary = result.summary[0];
  const today = action.today_iso, clock = new Date(now);

  // The figures at the prices now (B, 17 Dec 2026): live while London trades, and the label says which prices they are.
  const owned = figures.funds.filter((f) => f.shares > 0), points = figures.series.points;
  const { text: stamp, latest } = priceStamp(figures, livePrices, clock, asOf);
  const at = latest !== null ? `live at ${liveTime(latest, clock)}` : `at the ${dayShort(figures.last ?? asOf)} close`;
  /** @param {LiveFund} f */
  const source = (f) => (f.live ? `live ${liveTime(livePrices[f.ticker]?.at ?? latest ?? 0, clock)}` : `close ${dayShort(f.date)}`);
  const month = figures.month, monthOver = month ? moveOver('month', month.to, today) : '';
  const gain = owned.length > 0 ? figures.gain : null;
  const since = points.length > 0 ? ` since ${day(points[0].date)}` : '';

  const value = h('span', { class: 'value-figure' });
  const valueFigure = figure(value, () => ({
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
  }), { class: gain == null ? 'lead-button' : 'pair-figure', label: `Portfolio value, ${usd(figures.value, 0)}` });

  // The headline: the overall gain or loss, with its percent and the money put in. With nothing bought there is no
  // gain to say, and the value is the headline.
  const lead = h('span', { class: 'lead-figure' }), overall = () => overallBehind(figures, { buys: prices?.buys ?? [], tile, onFund });
  const leadFigure = gain != null && figure(lead, overall, { id: 'gain-overall', class: 'lead-button', label: `Overall: ${moneyWords(gain)}${figures.gainPct != null ? `, ${percentWords(figures.gainPct)}` : ''}` });

  const move = owned.length > 0 ? figures.move : null, title = move ? dayTitle(figures, today, holidays) : '';
  const movePct = move && move.fromValue > 0 ? move.usd / move.fromValue * 100 : null;
  const moveArrow = h('span', { class: 'arrow-slot' }), moveAmount = h('span', { 'data-day-amount': '' }), movePercent = h('small', { 'data-day-pct': '' });
  /** What is behind the move: the two values and what was paid in, then every fund by its price's move. */
  const moveBehind = () => (!move ? overall() : {
    title: `Move ${lower(title)}`, sum: true,
    inputs: /** @type {Array<[string, string, string?]>} */ ([
      [figures.day ? 'Value now' : `Value on ${day(move.to)}`, usd(move.toValue)], [`Value on ${day(move.from)}`, usd(move.fromValue)],
      ['Paid in since then', usd(move.paidIn)], ['Move', moneyWords(move.usd), tone(move.usd)],
    ]),
    note: figures.day
      ? `The change in value since the ${dayShort(move.from)} close, at the live prices, less what was paid in for purchases since then.`
      : 'The change in value between the two closes, less what was paid in for purchases since the first of them.',
    more: rankList(funds.map(({ f, day: pct }) => ({ ticker: f.ticker, value: f.value, size: pct ?? 0, main: pct == null ? 'No move yet' : percentWords(pct), tone: pct == null ? '' : tone(pct, noPercent(pct)), side: moneyWords(f.move) })), 'By fund, price move', { tile, onFund }),
    rule: 'moves',
  });
  const moveFigure = move && figure([moveArrow, moveAmount, movePercent], moveBehind, { id: 'move-day', class: 'pair-figure', label: `${title}: ${moneyWords(move.usd)}${movePct != null ? `, ${percentWords(movePct)}` : ''}` });

  const label = h('p', { class: 'lead-label', 'data-stamp': '' });
  const leadPct = h('b', { 'data-gain-pct': '' }), leadRest = h('span'), dayTitleEl = h('dt', { 'data-day-title': '' });
  const view = h('section', { 'data-view': 'today' });

  /**
   * Writes the headline and the figures under it: as they stand now, or, while a finger holds a day on the line,
   * as they stood at that day's close.
   * @param {ReturnType<typeof dayReading>} held
   */
  function show(held) {
    const fig = /** @type {LiveView} */ (figures);
    const g = held ? held.gain : gain, pct = held ? held.gainPct : fig.gainPct;
    label.textContent = owned.length === 0 ? 'First buy' : held ? `Overall, at the ${dayShort(held.date)} close` : `${gain == null ? 'Portfolio value' : 'Overall'}, ${at}`;
    roll(value, usd(held ? held.value : fig.value, 0), 'value');   // whole dollars; the sheet behind the figure has the cents
    if (g != null) {
      const words = moneyWords(g);
      lead.className = `lead-figure ${tone(g)}`;
      lead.style.setProperty('--chars', String(words.length));
      roll(lead, words, 'gain');
      leadPct.className = pct == null ? '' : tone(pct, noPercent(pct));
      leadPct.textContent = pct == null ? '' : percentWords(pct);
      leadRest.textContent = `${pct != null ? ' on ' : ''}${usd(held ? held.putIn : fig.invested, 0)} put in${since}`;
    }
    if (moveFigure && move) {
      const usdMove = held ? held.move : move.usd, pctMove = held ? held.movePct : movePct;
      dayTitleEl.textContent = held ? `On ${dayShort(held.date)}` : title;
      moveFigure.className = `figure-button pair-figure ${tone(usdMove)}`;
      moveArrow.replaceChildren(...(noMoney(usdMove) ? [] : [arrow(usdMove < 0 ? 'down' : 'up')]));
      roll(moveAmount, moneyWords(usdMove), 'day-move');
      movePercent.textContent = pctMove == null ? '' : percentWords(pctMove);
    }
    hero.dataset.tone = g == null ? '' : g < 0 ? 'loss' : 'gain';
    // while a day is held, the columns and rows under the line step back, and the figures change without rolling
    view.toggleAttribute('data-touch', held !== null);
  }

  // Nothing bought yet (Q5, B, 18 Dec 2026: draft G's "First buy"): buying is the one thing to say, so the headline is
  // the first month's amount, with its orders, the target mix, and the one button that opens them.
  const first = owned.length === 0 ? firstBuy(result, families, holidays, onOrders) : null;
  const hero = h('div', { class: 'hero ink-card', 'data-hero': '', 'data-first-buy': first ? '' : null },
    h('span', { class: 'aura', 'aria-hidden': 'true' }),
    label,
    first ?? (gain == null ? valueFigure : h('div', { class: 'lead-slot', 'data-pin-after': '' }, leadFigure)),
    gain != null && h('p', { class: 'lead-line', 'data-lead-line': '' }, leadPct, leadRest),
    (gain != null || moveFigure) && h('dl', { class: 'pair' },
      gain != null && h('div', null, h('dt', { text: 'Portfolio value' }), h('dd', null, valueFigure)),
      moveFigure && h('div', null, dayTitleEl, h('dd', null, moveFigure))),
    // the line waits for a week of prices (B, 12 Dec 2026): fewer would say little, and say it loudly
    gain != null && points.length >= VALUE_LINE_DAYS && gainChart({
      points, range: choice.range, live: figures.day !== null, onRange: (range) => { choice.range = range; },
      // the live day is not a close: held, it reads as the screen already does
      onRead: (index) => show(index === null || (figures.day !== null && index === points.length - 1) ? null : dayReading(points, index)),
    }));
  show(null);

  // Gain by fund: one column a fund, overall in dollars or the move on the last close in percent. Every amount stands on
  // one line over the columns (B, 18 Dec 2026: at a column's free end they sat at six heights).
  const funds = owned.map((f) => {
    const p = result.positions.find((x) => x.ticker === f.ticker);
    return { f, p, overall: f.gain, day: priceNow({ rows: prices?.funds[f.ticker] ?? [], live: prices?.live[f.ticker], after: asOf })?.change ?? null };
  });
  const overallRows = funds.filter((r) => r.overall != null), dayRows = funds.filter((r) => r.day != null);
  const dayName = figures.day ? (figures.day === today ? 'Today' : dayShort(figures.day)) : dayShort(figures.last ?? asOf);
  const strip = h('ul', { class: 'cols', 'data-cols': '' }), measure = h('p', { class: 'head-line', 'data-cols-line': '' });
  const picks = /** @type {const} */ ([['overall', 'Overall'], ['day', dayName]]).map(([key, text]) => h('button', { type: 'button', 'data-show': key, text, onclick: () => { choice.shown = key; drawColumns(); } }));
  // With more funds than fit one screen, the best three and the worst three, and a button that opens them all.
  const all = h('button', { type: 'button', class: 'quiet-button all-funds', 'data-all-funds': '', 'aria-haspopup': 'dialog', onclick: () => explain(strip.dataset.shown === 'day' ? moveBehind() : overall(), all) });
  function drawColumns() {
    const shown = choice.shown === 'day' && dayRows.length > 0 ? 'day' : overallRows.length > 0 ? 'overall' : 'day';
    const from = shown === 'day' ? dayRows : overallRows, pick = bestAndWorst(from.map((r) => ({ ...r, amount: /** @type {number} */ (shown === 'day' ? r.day : r.overall) })));
    const c = columns(pick.rows, { room: 80 });
    strip.toggleAttribute('data-cut', pick.cut);
    all.hidden = !pick.cut;
    all.textContent = `All ${from.length} Funds`;
    // small gains keep their cents, so the columns add up to the headline; larger ones are whole dollars
    const cents = Math.max(c.top, c.deep) < 100;
    /** @param {number} n */
    const words = (n) => (shown === 'day' ? percentWords(n) : noMoney(n) ? usd(0) : cents ? signedUsd(n) : `${n < 0 ? MINUS : '+'}${usd(Math.abs(n), 0)}`);
    for (const b of picks) b.setAttribute('aria-pressed', String(b.dataset.show === shown));
    // what the columns measure, said under the heading
    measure.textContent = pick.cut ? 'Best three, worst three' : shown === 'overall' ? 'Since first bought' : `Price move ${dayName === 'Today' ? 'today' : `on ${dayName}`}`;
    const signature = `${shown} ${c.cols.map((r) => `${r.f.ticker}:${words(r.amount)}`).join(' ')}`;
    strip.toggleAttribute('data-grow', signature !== drawnColumns);
    drawnColumns = signature;
    strip.dataset.shown = shown;
    strip.style.setProperty('--up', `${c.up}px`);
    strip.replaceChildren(...c.cols.map((r) => {
      const amount = h('b', { class: `col-amount ${tone(r.amount, shown === 'day' ? noPercent(r.amount) : noMoney(r.amount))}`, 'data-col-amount': '', text: words(r.amount) });
      const bar = h('i', { class: 'col-bar', vars: { '--h': `${r.height}px` } });
      return h('li', { 'data-col': r.f.ticker, },
        h('button', {
          type: 'button', class: 'col', 'aria-label': `${r.p?.label ?? r.f.ticker}, ${words(r.amount)}`, vars: { '--up': `${c.up}px`, '--down': `${c.down}px` },
          onclick: () => onFund(r.f.ticker),
        },
        amount,
        h('span', { class: 'col-up' }, r.way === 'up' && bar),
        h('span', { class: 'col-down' }, r.way === 'down' && bar),
        tile(r.f.ticker, 36),
        h('small', { class: 'col-ticker', 'data-ticker': r.f.ticker, text: r.f.ticker })));
    }));
  }
  const byFund = (overallRows.length > 0 || dayRows.length > 0) && h('section', { class: 'by-fund', 'data-by-fund': '' },
    h('div', { class: 'head-split' },
      h('div', null, h('h2', { text: 'Gain by fund' }), measure),
      overallRows.length > 0 && dayRows.length > 0 && h('div', { class: 'pick', role: 'group', 'aria-label': 'Gain shown' }, picks)),
    strip, all);
  if (byFund) drawColumns();

  // Rows that open their screens: the open dips, with their funds' tiles, and the family furthest under its target,
  // with the mix as a small bar of the groups.
  const go = () => h('span', { class: 'go' }, icon('chevron', 20));
  const mix = summary.total > 0 ? familyRows(result, families, asOf).rows : [];
  const furthest = mix.reduce((best, r) => (r.gapUsd != null && (best == null || r.gapUsd > /** @type {number} */ (best.gapUsd)) ? r : best), /** @type {(typeof mix)[number] | null} */ (null));
  // Dips the used bonus hides (B, 22 Dec 2026): said, so that a fund at a dip level is never passed over in silence.
  const inDip = result.dips.length > 0 ? result.dips : hiddenDips(result);
  const rows = [
    // with nothing owned a dip suggests no extra, so its row would be one more thing beside the first purchase
    owned.length > 0 && inDip.length > 0 && h('a', { class: 'row', href: '#dips', 'data-row': 'dips' },
      result.dips.length > 0
        ? h('span', null, h('b', { text: `${inDip.length} ${inDip.length === 1 ? 'dip' : 'dips'} open` }), h('small', { text: list(inDip.map((x) => x.ticker)) }))
        : h('span', null, h('b', { text: `${inDip.length} ${inDip.length === 1 ? 'fund' : 'funds'} in a dip` }), h('small', { text: `${bonusMonth(action.ym).month} bonus used` })),
      h('span', { class: 'row-aside tiles', 'aria-hidden': 'true' }, inDip.slice(0, 4).map((x) => tile(x.ticker, 30))), go()),
    furthest && h('a', { class: 'row', href: '#portfolio', 'data-row': 'mix' },
      h('span', null, h('b', { text: 'Portfolio mix' }), h('small', { text: gapSide(furthest.gapUsd) === 'on' ? 'On target' : `${furthest.label} ${lower(gapText(furthest.gapUsd))}` })),
      h('span', { class: 'row-aside mini', 'data-mix-mini': '', 'aria-hidden': 'true' }, mix.filter((r) => r.weight > 0).map((r) => h('i', { 'data-family': familyName(r.key), vars: { ...familyVars(r.key), '--share': r.weight.toFixed(2) } }))), go()),
  ].filter(Boolean);

  view.append(...[hero, byFund, live, rows.length > 0 && h('section', { class: 'go-rows' }, rows)].filter((n) => n instanceof Node));
  return view;
}

/**
 * The first buy, on Today while nothing is bought (Q5, B, 18 Dec 2026; draft G): the month's amount as the headline,
 * which opens its orders; how many orders the plan's targets set; the target mix; and "See Orders", brass while the
 * buying window is open, as brass marks only that.
 * @param {Result} result
 * @param {SleeveLabel[] | null | undefined} families
 * @param {string[]} holidays
 * @param {(opener: HTMLElement) => void} onOrders
 * @returns {Node[]}
 */
function firstBuy(result, families, holidays, onOrders) {
  const action = result.action[0], orders = result.buy_plan, total = result.order_total[0];
  const amount = Number(action.amount_usd) || Number(total?.amount) || 0, open = buyNotice(action, holidays).open;
  const lead = figure(h('span', { class: 'lead-figure', 'data-first-amount': '', vars: { '--chars': String(usd(amount, 0).length) }, text: usd(amount, 0) }), () => ({
    title: 'First buy',
    inputs: [
      ...orders.map((o) => /** @type {[string, string]} */ ([`${o.ticker}: ${shares(o.shares)} \u00d7 ${usd(o.limit)}`, usd(o.cost)])),
      total && ['Orders', usd(total.spend)], total && ['Fees', usd(total.fees)], total && ['Left over', usd(total.left)], ['This month', usd(amount)],
    ],
    note: 'Each order goes to a fund by the plan\u2019s targets, at a limit from the latest close.',
    rule: 'orders',
  }), { id: 'first-buy', class: 'lead-button', label: `First buy: ${usd(amount, 0)}` });
  return [
    h('div', { class: 'lead-slot' }, lead),
    h('p', { class: 'lead-line', 'data-lead-line': '', text: orders.length > 0 ? `${orders.length} ${orders.length === 1 ? 'order' : 'orders'}, set by the plan\u2019s targets` : NO_ORDER }),
    h('div', { class: 'mix' }, mixLines(mixParts(result, families), false)),
    h('button', { type: 'button', class: open ? 'primary first-orders' : 'quiet-button first-orders', 'data-row': 'orders', 'aria-haspopup': 'dialog', text: 'See Orders', onclick: (/** @type {Event} */ e) => onOrders(/** @type {HTMLElement} */ (e.currentTarget)) }),
  ];
}
