/**
 * The live value (display only; decided December 17, 2026): the owner's live prices that traded after the latest
 * stored close become one more day of the value series, so the portfolio's value, its gain overall and its moves read
 * them while London trades. Nothing else does: orders, the next buy, dips, alerts and the weekly summary keep the
 * stored closes. RULES.md, "Live prices and live value (display only)".
 *
 * @module engine/live-value
 */
import { valueSeries, moves } from './moves.js';
import { positions } from './positions.js';

/** @import { PlanRow, Holding, Buy } from './types.js' */
/** @import { Move } from './moves.js' */
/** @typedef {[string, number, number, ...unknown[]]} Row  date, open, close, then anything else */

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * One fund at its price now.
 * @typedef {object} LiveFund
 * @property {string} ticker
 * @property {number} shares
 * @property {number | null} price     the live price when it counts, otherwise the last close; null with neither
 * @property {string | null} date      the price's date: the live day, or the date of the fund's last close
 * @property {boolean} live            whether the price is the live one
 * @property {number} value
 * @property {number} invested
 * @property {number | null} gain      null when nothing of it was bought
 * @property {number | null} gainPct
 * @property {number} move             its part of the day's move; the parts add up to the move (0 with no move)
 */

/**
 * @typedef {object} LiveView
 * @property {string | null} day       the live day: the latest trade date among the live prices that count
 * @property {string | null} last      the latest stored close, over the plan's funds
 * @property {string[]} counted        the owned funds whose live price counts
 * @property {LiveFund[]} funds        every plan fund, in the plan's order
 * @property {number} value            the portfolio at the prices now
 * @property {number} invested         price paid plus fees, every purchase
 * @property {number | null} gain      value less invested; null when nothing was bought
 * @property {number | null} gainPct   in percent of invested
 * @property {ReturnType<typeof valueSeries>} series  the value day by day, with the live day last when there is one
 * @property {Move | null} move        rule 12's day move on that series: since the last stored close, with a live day
 * @property {Move | null} month       this month's move on that series
 */

/** @param {string[]} dates @returns {string | null} the latest */
const latest = (dates) => (dates.length ? dates.reduce((a, b) => (b > a ? b : a)) : null);

/**
 * @param {object} o
 * @param {PlanRow[]} o.plan
 * @param {{ funds: Record<string, Row[]> }} o.prices   the stored closes
 * @param {Holding[]} o.holdings
 * @param {Buy[]} o.buys
 * @param {Record<string, { price: number, date: string }>} o.live  live prices by ticker, each with the date it traded on
 *   its exchange's own clock
 * @returns {LiveView}
 */
export function liveView({ plan, prices, holdings, buys, live }) {
  const tickers = plan.map((p) => p.ticker);
  /** @param {string} t @returns {Row[]} */
  const stored = (t) => prices.funds[t] ?? [];
  const last = latest(tickers.map((t) => stored(t).at(-1)?.[0]).filter((d) => d !== undefined));
  /** @param {Record<string, Row[]>} funds */
  const at = (funds) => positions(plan, holdings, buys, tickers.map((t) => ({ ticker: t, close: funds[t]?.at(-1)?.[2] ?? null })));
  const counted = at(prices.funds)
    .filter((p) => p.shares > 0 && last !== null && (live[p.ticker]?.price ?? 0) > 0 && live[p.ticker].date > last)
    .map((p) => p.ticker);
  const day = latest(counted.map((t) => live[t].date));
  /** @type {Record<string, Row[]>} */
  const funds = day === null ? prices.funds
    : { ...prices.funds, ...Object.fromEntries(counted.map((t) => [t, [...stored(t), [day, live[t].price, live[t].price, 'live']]])) };
  // valueSeries reads a holding's shares with Number(), as positions() does, so a text count is read the same way
  const series = valueSeries({ plan, prices: { funds }, holdings: /** @type {Array<{ ticker: string, shares?: number }>} */ (holdings), buys });
  const { day: move, month } = moves(series);
  const now = at(funds);
  const value = now.reduce((s, p) => s + p.value, 0), invested = now.reduce((s, p) => s + p.invested, 0);
  return {
    day, last, counted, series, move, month, value, invested,
    gain: invested > 0 ? value - invested : null,
    gainPct: invested > 0 ? (value - invested) / invested * 100 : null,
    funds: now.map((p) => ({
      ticker: p.ticker, shares: p.shares, price: p.price, date: funds[p.ticker]?.at(-1)?.[0] ?? null, live: counted.includes(p.ticker), value: p.value, invested: p.invested,
      gain: p.gain, gainPct: p.gain_pct, move: move ? part(p.ticker, move, funds[p.ticker] ?? [], holdings, buys) : 0,
    })),
  };
}

/**
 * One fund's part of a move: its value on the move's last day less its value on the first, less what was paid for
 * it between them. Purchases are read as the value series reads them (a YYYY-MM-DD date and shares above zero), so
 * the parts add up to the move.
 * @param {string} ticker
 * @param {Move} move
 * @param {Row[]} rows  the fund's closes, the live day's last when there is one
 * @param {Holding[]} holdings
 * @param {Buy[]} buys
 */
function part(ticker, move, rows, holdings, buys) {
  const mine = buys.filter((b) => b.ticker === ticker && DATE.test(String(b.date ?? '')) && Number(b.shares) > 0);
  const start = holdings.filter((h) => h.ticker === ticker).reduce((s, h) => s + (Number(h.shares) || 0), 0);
  /** @param {string} date */
  const value = (date) => {
    const shares = start + mine.filter((b) => String(b.date) <= date).reduce((s, b) => s + Number(b.shares), 0);
    let close = 0;
    for (const r of rows) if (r[0] <= date) close = r[2];
    return shares * close;
  };
  const paid = mine.filter((b) => String(b.date) > move.from && String(b.date) <= move.to)
    .reduce((s, b) => s + Number(b.shares) * (Number(b.price) || 0) + (Number(b.fee) || 0), 0);
  return value(move.to) - value(move.from) - paid;
}
