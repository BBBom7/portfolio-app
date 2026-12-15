/**
 * Alert text: the full text and the short notification for a dip alert, built from one engine result, with
 * the monthly no-repeat filter. The Dips screen and the alert read the same result, so they can't disagree.
 *
 * @module engine/alert-text
 * @import { Result, Dip } from './types.js'
 */
import { isTradingDay } from './performance.js';

/** Carried by every alert, in the full and the short text. */
export const DISCLAIMER = 'General information, not financial advice.';

/** The notification's title. */
export const TITLE = 'CapitalOS';

/** An alert names at most this many funds. */
export const MAX_FUNDS = 2;

const CLOSING = 'Spare cash only, never borrowed. After it fills, open CapitalOS, tap "I bought some" under Dips and enter what you paid.';
const HEADLINE = ['', 'Good price', 'VERY GOOD PRICE', 'EXCEPTIONAL PRICE'];
const LEVEL = ['', 'Good price', 'Very good price', 'Exceptional price'];
const ALSO = ['', 'good', 'very good', 'exceptional'];
/** The word for each kind of fund, by sleeve. Any other sleeve reads as a theme fund, as in Dip watch. */
const KIND = /** @type {Record<string, string>} */ ({ Core: 'broad', Growth: 'tech', Theme: 'theme' });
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
 * @property {string | null} full                the full text, shown in the app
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
/** @param {Dip} r */
const drop = (r) => `${r.set_drop.toFixed(1)}% ${r.set_by === '1m' ? 'in a month' : 'over 3 months'}`;
/** @param {Dip} r */
const money = (r) => (r.range_low === r.range_high ? usd(r.range_high) : `${usd(r.range_low)}–${usd(r.range_high)}`);
/** @param {Dip} r  one count when both ends buy the same number of shares */
const shareCount = (r) => (r.shares_low !== r.shares ? `${r.shares_low}–${r.shares} shares` : r.shares === 1 ? '1 share' : `${r.shares} shares`);
/** @param {Dip} r */
const amount = (r) => `${money(r)} (${shareCount(r)})`;

/** @param {Dip} r */
function headline(r) {
  const kind = KIND[r.sleeve] || KIND.Theme;
  const start = `${HEADLINE[r.level]}: ${r.ticker}${r.label ? ` (${r.label})` : ''} is down ${drop(r)}`;
  if (r.level === 3) return `${start}, a rare drop for a ${kind} fund. If you have spare cash, consider acting this week.`;
  if (r.level === 2) return `${start}, an unusually big drop for a ${kind} fund.`;
  return `${start}.`;
}

/** @param {Dip} r */
function detail(r) {
  return r.on_orders
    ? `It's also on today's orders: consider adding ${amount(r)} to that order.`
    : `It's below its target, so new money buys more of it cheaply. Optional extra: ${amount(r)} at a limit price of ${price(r.limit)}, on top of your monthly buy.`;
}

/**
 * Builds the alert for one engine result.
 *
 * - New or deeper only: within the stored month, a fund is named again only at a higher level than before.
 *   A new month starts fresh.
 * - Funds with no extra to suggest (the cap left under $150) are skipped.
 * - At most two funds: the engine lists dips strongest level first, then by the larger one-month drop.
 * - The S&P 500 line is context. It is added when the market is in a dip or deep dip and this month's alerts
 *   haven't reported that level yet. It never sends an alert without a fund.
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

  const closing = [
    funds.length > 1 ? 'Pick one of the two, not both.' : '',
    CLOSING,
    market ? `The S&P 500 is ${(-(/** @type {number} */ (mood.spx_off_high))).toFixed(1)}% below its record.` : '',
  ].filter(Boolean).join(' ');
  const full = [...funds.map((r) => headline(r) + '\n' + detail(r)), closing, appUrl + '\n' + DISCLAIMER].join('\n\n');

  const [first, second] = funds;
  const body = `${LEVEL[first.level]}: ${first.ticker} down ${drop(first)}. Extra ${money(first)} at ${price(first.limit)}.`
    + (second ? ` Also ${ALSO[second.level]}: ${second.ticker}.` : '')
    + ` ${DISCLAIMER}`;

  /** @type {Record<string, number>} */
  const levels = { ...seen };
  for (const r of funds) levels[r.ticker] = r.level;
  return {
    send: true, full, short: { title: TITLE, body }, funds, market,
    state: { month, levels, market: market || seenMarket, engineVersion: result.rules_version, ...(state?.reminded ? { reminded: state.reminded } : {}) },
  };
}

/** When the buying window opens and closes, in London time (decided in Phase 0 with the old tracker). */
const WINDOW = 'the buying window opens at 14:30 London time';

/** @param {number} n */
const orderCount = (n) => (n === 1 ? '1 order' : `${n} orders`);

/**
 * The buy-day reminder: one short notification on a day London trades, while the month's buy is still to do (the
 * first purchase, a month that is due, or one part done) and none went out today. It names the planned total and
 * no fund, price or limit: the order tickets are in the app.
 *
 * @param {Result} result  one engine run
 * @param {{ state?: AlertState | null, appUrl: string, holidays: string[], force?: boolean }} options  the stored alert state, the app's address and London's market holidays; `force` builds the text whatever the day and the month's state, for a test send, and uses nothing up
 * @returns {{ send: boolean, full: string | null, short: { title: string, body: string } | null, state: AlertState | null }}
 *   `state` is the stored state with today's date added; null when nothing is sent, and when the text was forced
 */
export function buildReminder(result, options) {
  const { state, appUrl, holidays, force } = options;
  const a = result.action[0];
  const none = { send: false, full: null, short: null, state: null };
  if (!force && (!['first', 'due', 'partial'].includes(a.state) || !(a.amount_usd > 0))) return none;
  if (!force && (!isTradingDay(a.today_iso, holidays) || state?.reminded === a.today_iso)) return none;

  const total = usd(Math.round(a.amount_usd));
  const orders = result.buy_plan.length;
  const part = a.state === 'partial';
  const plan = part ? `${total} still to place of this month's plan.` : `Planned for this month: ${total}${orders ? ` in ${orderCount(orders)}` : ''}.`;
  const full = [`Buy day: ${WINDOW} and closes at 16:15.`, `${plan} Open CapitalOS for the order tickets.`, '', appUrl, DISCLAIMER].join('\n');
  const lead = part ? `Buy day: ${total} still to place this month. The buying window opens at 14:30 London time.`
    : `Buy day: ${WINDOW}. Planned ${total}${orders ? ` in ${orderCount(orders)}` : ''}.`;
  return { send: true, full, short: { title: TITLE, body: `${lead} ${DISCLAIMER}` }, state: force ? null : { ...state, reminded: a.today_iso } };
}
