/**
 * Alert text: the notification and the logged full text for a dip alert, and the buy-day reminder, built from one
 * engine result, with the monthly no-repeat filter. The Dips screen and the alert read the same result, so they can't
 * disagree. The words say what happened and what to do with it, in that order (B, 17 Dec 2026).
 *
 * @module engine/alert-text
 * @import { Result, Dip } from './types.js'
 */
import { isTradingDay } from './performance.js';

/** Shown in Info. Since 17 Dec 2026 (B) the alerts no longer carry it. */
export const DISCLAIMER = 'General information, not financial advice.';

/** The app's name: the title of a notification that has no title of its own. */
export const TITLE = 'CapitalOS';

/** An alert names at most this many funds. */
export const MAX_FUNDS = 2;

/** What the level adds before the action, for the two rarer levels. A good price says nothing more. */
const RARITY = ['', '', 'A very good price. ', 'An exceptional price, rare for this fund. '];
const MARKET_RANK = /** @type {Record<string, number>} */ ({ dip: 1, deep: 2 });

/**
 * What was already alerted this month, as stored between runs.
 * @typedef {object} AlertState
 * @property {string} [month]                    the Muscat month it covers, YYYY-MM
 * @property {Record<string, number>} [levels]   each fund's highest alerted level this month
 * @property {'dip' | 'deep' | null} [market]    the deepest market level alerted this month
 * @property {string} [engineVersion]            the rules version that wrote it
 * @property {string} [reminded]                 the last day the buy-day reminder went out, YYYY-MM-DD in Muscat
 */

/**
 * @typedef {object} Alert
 * @property {boolean} send                      false when nothing is new this month
 * @property {string | null} full                the full text, kept in the alert log
 * @property {{ title: string, body: string } | null} short  the notification
 * @property {Dip[]} funds                       the one or two funds named, strongest first
 * @property {'dip' | 'deep' | null} market      the market level this alert reports as new
 * @property {AlertState | null} state           the state to store after sending; null when nothing is sent
 */

/** @param {string} digits */
const grouped = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** @param {number} n whole dollars */
const usd = (n) => '$' + grouped(String(n));
/** @param {number} n a price */
const price = (n) => { const [whole, cents] = n.toFixed(2).split('.'); return '$' + grouped(whole) + '.' + cents; };
/** @param {Dip} r  "DEMA dipped 13% in a month": the drop that set the level, in whole percent */
const dipped = (r) => `${r.ticker} dipped ${Math.round(r.set_drop)}% in ${r.set_by === '1m' ? 'a month' : '3 months'}`;
/** @param {number} n */
const shareWord = (n) => (n === 1 ? '1 share' : `${n} shares`);
/** @param {Dip} r  how many shares the suggested extra buys, as a count or a range */
const shareWords = (r) => (r.shares_low === r.shares ? shareWord(r.shares) : r.shares_low === 0 ? `up to ${shareWord(r.shares)}` : `${r.shares_low} to ${r.shares} shares`);

/** @param {Dip} r  what to do about one fund */
function action(r) {
  if (r.shares === 0) return `Optional extra buy: one share costs ${price(r.limit)}, more than the ${usd(r.range_high)} suggested.`;
  return r.on_orders
    ? `Optional: add ${shareWords(r)} to today's ${r.ticker} order, spare cash only.`
    : `Optional extra buy: ${shareWords(r)} at ${price(r.limit)} or less, spare cash only.`;
}

/**
 * Builds the alert for one engine result.
 *
 * - New or deeper only: within the stored month, a fund is named again only at a higher level than before.
 *   A new month starts fresh.
 * - Funds with no extra to suggest (the cap left under $150) are skipped.
 * - At most two funds: the engine lists dips strongest level first, then by the larger one-month drop.
 * - The S&P 500's level is kept in the state as context, so it is reported once a month. It never sends an alert
 *   without a fund, and the text no longer names it (17 Dec 2026).
 *
 * The notification: the title says what happened to the first fund, the body what to do about it, and a second fund
 * is named as the other choice. Example, made up: "DEMA dipped 13% in a month" / "Optional extra buy: 12 to 25 shares at
 * $20.00 or less, spare cash only. DEMB dipped too: buy one of the two at most."
 *
 * @param {Result} result  one engine run
 * @param {{ state?: AlertState | null, appUrl: string }} options  the stored alert state and the app's address
 * @returns {Alert}
 */
export function buildAlert(result, options) {
  const { state, appUrl } = options;
  const month = result.action[0].ym;
  const prev = state && state.month === month ? state : null;
  const seen = (prev && prev.levels) || {};
  const seenMarket = (prev && prev.market) || null;

  const funds = result.dips.filter((r) => !r.no_extra && r.level > (Number(seen[r.ticker]) || 0)).slice(0, MAX_FUNDS);
  if (!funds.length) return { send: false, full: null, short: null, funds: [], market: null, state: null };

  const mood = result.temp[0];
  const now = mood.state === 'dip' || mood.state === 'deep' ? mood.state : null;
  const market = now && MARKET_RANK[now] > (seenMarket ? MARKET_RANK[seenMarket] : 0) ? now : null;

  const [first, second] = funds;
  const choose = second ? `${second.ticker} dipped too: buy one of the two at most.` : '';
  const short = { title: dipped(first), body: [RARITY[first.level] + action(first), choose].filter(Boolean).join(' ') };
  const full = [...funds.map((r) => `${dipped(r)}. ${RARITY[r.level]}${action(r)}`), ...(second ? ['Buy one of the two at most.'] : []), '', appUrl].join('\n');

  /** @type {Record<string, number>} */
  const levels = { ...seen };
  for (const r of funds) levels[r.ticker] = r.level;
  return {
    send: true, full, short, funds, market,
    state: { month, levels, market: market || seenMarket, engineVersion: result.rules_version, ...(state?.reminded ? { reminded: state.reminded } : {}) },
  };
}

/** @param {number} n */
const orderCount = (n) => (n === 1 ? '1 order' : `${n} orders`);

/**
 * The buy-day reminder: one short notification on a day London trades, while the month's buy is still to do (the
 * first purchase, a month that is due, or one part done) and none went out today. It names the planned total, the
 * number of orders and today's buying session in Muscat time, and no fund, price or limit: the order tickets are in
 * the app. Example: "Buy day: 2 orders, $800" / "Place them in IBKR between 18:30 and 20:15 today. The order tickets
 * are in the app."
 *
 * @param {Result} result  one engine run
 * @param {{ state?: AlertState | null, appUrl: string, holidays: string[], session: { opens: string, closes: string }, force?: boolean }} options
 *   the stored alert state, the app's address, London's market holidays, and today's buying session on Muscat's
 *   clock; `force` builds the text whatever the day and the month's state, for a test send, and uses nothing up
 * @returns {{ send: boolean, full: string | null, short: { title: string, body: string } | null, state: AlertState | null }}
 *   `state` is the stored state with today's date added; null when nothing is sent, and when the text was forced
 */
export function buildReminder(result, options) {
  const { state, appUrl, holidays, session, force } = options;
  const a = result.action[0];
  const none = { send: false, full: null, short: null, state: null };
  if (!force && (!['first', 'due', 'partial'].includes(a.state) || !(a.amount_usd > 0))) return none;
  if (!force && (!isTradingDay(a.today_iso, holidays) || state?.reminded === a.today_iso)) return none;

  const total = usd(Math.round(a.amount_usd));
  const orders = result.buy_plan.length;
  const part = a.state === 'partial';
  const title = part ? `Buy day: ${total} still to place` : `Buy day: ${orders ? `${orderCount(orders)}, ` : ''}${total}`;
  const what = part ? 'the rest' : orders === 1 ? 'it' : 'them';
  const body = `Place ${what} in IBKR between ${session.opens} and ${session.closes} today. The order tickets are in the app.`;
  return { send: true, full: [title, body, '', appUrl].join('\n'), short: { title, body }, state: force ? null : { ...state, reminded: a.today_iso } };
}
