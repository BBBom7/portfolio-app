/**
 * Demo mode: made-up funds, purchases and prices, built into the app. Every test, screenshot and Lighthouse
 * run uses it, so nothing real is ever shown in public. The demo is worked out from the moment it is opened:
 * its prices end at the last London close before then, and the same moment always gives the same demo.
 *
 * @module app/demo
 */
import { isTradingDay, RULES_VERSION } from '../../engine/index.js';
import { expectedCloseDate, addDays } from '../../job/calendar.js';
import calendar from '../../job/holidays-london.json' with { type: 'json' };
import { COMMIT } from './build.js';

const HOLIDAYS = /** @type {string[]} */ (calendar.holidays);
const DAYS = 150;
/** Trading days of prices before those: with them the record is longer than a year, as the real one is. */
const EARLIER = 115;

/**
 * The made-up funds: ticker, name, sleeve, target, label, starting price, daily drift, and the fall over the
 * last month that makes two of them show on Dip watch.
 * @type {Array<[string, string, string, number, string, number, number, number]>}
 */
const FUNDS = [
  ['DEMA', 'Demo Wide Market Fund', 'Core', 40, 'Wide market', 88, 0.0006, 0],
  ['DEMB', 'Demo Home Market Fund', 'Core', 20, 'Home market', 39.5, 0.0004, 0],
  ['DEMC', 'Demo Software Fund', 'Growth', 15, 'Software', 236, 0.0007, 0.17],
  ['DEMD', 'Demo Water Fund', 'Theme', 10, 'Water', 17.6, 0.0003, 0],
  ['DEME', 'Demo Timber Fund', 'Theme', 8, 'Timber', 10.4, 0.0002, 0.14],
  ['DEMF', 'Demo Robots Fund', 'Theme', 7, 'Robots', 58, 0.0005, 0],
];

export const DEMO_TICKERS = FUNDS.map((f) => f[0]);

/**
 * A small repeatable random source, so the demo never changes from one run to the next.
 * @param {number} seed
 */
function repeatable(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** @param {number} n */
const cents = (n) => Math.round(n * 100) / 100;

/**
 * @param {string[]} dates
 * @param {number} start
 * @param {number} drift  average daily change
 * @param {number} fall   share lost over the last 22 trading days
 * @param {number} seed
 * @returns {Array<[string, number, number, string]>} date, open, close, source
 */
function series(dates, start, drift, fall, seed) {
  const random = repeatable(seed);
  const slide = 22;
  let close = start;
  return dates.map((date, i) => {
    const open = close;
    const fromEnd = dates.length - 1 - i;
    const step = fall && fromEnd < slide ? Math.pow(1 - fall, 1 / slide) - 1 : drift;
    close = open * (1 + step + (random() - 0.5) * 0.006);
    return [date, cents(open), cents(close), 'demo'];
  });
}

/**
 * The days before a series, walked back from its first open, so that the series itself stays as it was.
 * @param {string[]} dates  oldest first
 * @param {number} end      the open of the day after the last of them
 * @param {number} drift    average daily change
 * @param {number} seed
 * @returns {Array<[string, number, number, string]>} date, open, close, source
 */
function before(dates, end, drift, seed) {
  const random = repeatable(seed);
  /** @type {Array<[string, number, number, string]>} */
  const rows = [];
  let close = end;
  for (let i = dates.length - 1; i >= 0; i--) {
    const open = close / (1 + drift + (random() - 0.5) * 0.012);
    rows.unshift([dates[i], cents(open), cents(close), 'demo']);
    close = open;
  }
  return rows;
}

/**
 * @param {Date | string | number} now
 * @returns {Record<string, any>} the demo's data files by name, in the same shape as the real ones
 */
export function demoFiles(now) {
  const asOf = expectedCloseDate(now, HOLIDAYS);
  /** @type {string[]} */
  const dates = [];
  for (let d = asOf; dates.length < DAYS; d = addDays(d, -1)) if (isTradingDay(d, HOLIDAYS)) dates.unshift(d);
  /** @type {string[]} */
  const past = [];
  for (let d = addDays(dates[0], -1); past.length < EARLIER; d = addDays(d, -1)) if (isTradingDay(d, HOLIDAYS)) past.unshift(d);

  /** @type {Record<string, Array<[string, number, number, string]>>} */
  const funds = {};
  FUNDS.forEach(([ticker, , , , , start, drift, fall], i) => { funds[ticker] = [...before(past, start, drift, 301 + i), ...series(dates, start, drift, fall, 101 + i)]; });
  const spx = [...before(past, 5950, 0.0003, 207), ...series(dates, 5950, 0.0003, 0, 7)];

  /** @param {string} ticker @param {number} back trading days before the last close */
  const closeOn = (ticker, back) => funds[ticker][funds[ticker].length - 1 - back];
  /** @type {Array<[string, number, number, string]>} ticker, trading days back, shares, how */
  const bought = [
    ['DEMA', 60, 22, 'filled'], ['DEMB', 60, 25, 'filled'], ['DEMC', 60, 3, 'filled'], ['DEMD', 59, 28, 'manual'], ['DEME', 59, 40, 'filled'],
    ['DEMA', 30, 5, 'filled'], ['DEMF', 30, 6, 'filled'], ['DEMD', 29, 10, 'manual'],
  ];
  const buys = bought.map(([ticker, back, shares, how], i) => {
    const [date, , close] = closeOn(ticker, back);
    return { id: `demopurchase${String(i + 1).padStart(8, '0')}`, date, ticker, shares, price: close, fee: 2, how };
  });

  const ranAt = new Date(new Date(now).getTime() - 2 * 3600e3).toISOString();
  const last = closeOn('DEMF', 0);
  return {
    plan: FUNDS.map(([ticker, name, sleeve, target, label]) => ({ ticker, name, sleeve, target, role: label, label })),
    settings: { first_buy_usd: 5000, monthly_usd: 1000, min_order_usd: 200, fee_per_order_usd: 2, buffer_pct: 0.5 },
    holdings: FUNDS.map(([ticker]) => ({ ticker, shares: 0 })),
    buys,
    // each fund's mark and its yearly cost, as made up as the funds are; the last has no cost entered
    prefs: { monthly_usd: null, fundDetails: {
      DEMA: { mark: 'globe', cost: 0.12 }, DEMB: { mark: 'house', cost: 0.2 }, DEMC: { mark: 'code', cost: 0.15 },
      DEMD: { mark: 'drop', cost: 0.35 }, DEME: { mark: 'tree', cost: 0.4 }, DEMF: { mark: 'robot' },
    } },
    sleeves: [{ key: 'Core', label: 'Wide and home' }, { key: 'Growth', label: 'Software' }, { key: 'Theme', label: 'Ideas' }],
    // alerts are never sent from the demo: the job's state is empty and no phone is subscribed
    alerts: { month: asOf.slice(0, 7), levels: {}, market: null, engineVersion: RULES_VERSION },
    push: { subscription: null, savedAt: ranAt },
    // each fund's color
    badges: { funds: { DEMA: { color: 'blue' }, DEMB: { color: 'indigo' }, DEMC: { color: 'teal' }, DEMD: { color: 'cyan' }, DEME: { color: 'green' }, DEMF: { color: 'violet' } } },
    prices: { asOf, currency: 'USD', funds, spx: { series: spx, record: 6400 }, crossCheck: {} },
    status: {
      lastRun: ranAt, plannedStart: ranAt, actualStart: ranAt,
      providers: { eodhd: { failed: [], currency: {} }, alphavantage: { ran: true, failed: [], missing: [] } },
      callsUsed: { date: ranAt.slice(0, 10), eodhd: 7, alphavantage: 6 },
      engineVersion: RULES_VERSION, appCommit: COMMIT || null,
      stale: [], held: [],
      review: [{ symbol: 'DEMF', date: asOf, reason: 'cross-check', close: last[2], closeB: cents(last[2] * 1.008) }],
    },
  };
}
