// Golden cases for the whole engine, on made-up funds, amounts and dates.
// The expected results in results.json come from the answer key kept outside this repo; see RULES.md.

/** @import { Inputs, Params, PlanRow, Quote, Buy } from '../../types.js' */

/** @type {PlanRow[]} */
const plan = [
  { ticker: 'DEMA', name: 'Demo Wide Market Fund', sleeve: 'Core', target: 40, role: 'The foundation', label: 'Wide market' },
  { ticker: 'DEMB', name: 'Demo Home Market Fund', sleeve: 'Core', target: 20, role: 'Home market', label: 'Home market' },
  { ticker: 'DEMC', name: 'Demo Software Fund', sleeve: 'Growth', target: 15, role: 'Software', label: 'Software' },
  { ticker: 'DEMD', name: 'Demo Water Fund', sleeve: 'Theme', target: 10, role: 'Water', label: 'Water' },
  { ticker: 'DEME', name: 'Demo Timber Fund', sleeve: 'Theme', target: 8, role: 'Timber', label: 'Timber' },
  { ticker: 'DEMF', name: 'Demo Robots Fund', sleeve: 'Theme', target: 7, role: 'Robots' },
];

const settings = { first_buy_usd: 5000, monthly_usd: 1000, min_order_usd: 200, fee_per_order_usd: 2, buffer_pct: 0.5 };

const sleeves = [
  { key: 'Core', label: 'Wide and home' },
  { key: 'Growth', label: 'Software' },
  { key: 'Theme', label: 'Ideas' },
];

const holdings = plan.map((p) => ({ ticker: p.ticker, shares: 0 }));

/**
 * @param {Record<string, Partial<Quote>>} [changes] per-ticker overrides
 * @returns {Quote[]}
 */
function quotes(changes = {}) {
  /** @type {[string, number, number, number][]} */
  const base = [
    ['DEMA', 95.2, -1.2, -3.4],
    ['DEMB', 41.87, 0.8, 2.1],
    ['DEMC', 212.4, -4.5, -9.75],
    ['DEMD', 18.255, -2.25, -6.5],
    ['DEME', 9.4, -3.1, -8.2],
    ['DEMF', 63.019, 1.4, -2.6],
  ];
  return base.map(([ticker, close, month, quarter]) => ({
    ticker, close, change: null, week: null, month, quarter, mode: null, ...(changes[ticker] || {}),
  }));
}

/**
 * The S&P 500 against a made-up record of 6,400 points.
 * @param {number} close
 */
const market = (close) => [
  { ticker: 'SPX', close, high_all: 6400 },
  { ticker: 'VIX', close: 17.5, high_all: null },
];

/** @type {Buy[]} */
const february = [
  { date: '2027-02-02', ticker: 'DEMA', shares: 20, price: 94, fee: 2, how: 'filled' },
  { date: '2027-02-02', ticker: 'DEMB', shares: 24, price: 41, fee: 2, how: 'filled' },
  { date: '2027-02-03', ticker: 'DEMC', shares: 3, price: 208, fee: 2, how: 'manual' },
  { date: '2027-02-03', ticker: 'DEMD', shares: 27, price: 18.4, fee: 2, how: 'filled' },
  { date: '2027-02-04', ticker: 'DEME', shares: 40, price: 9.9, fee: 2, how: 'filled' },
  { date: '2027-02-04', ticker: 'DEMF', shares: 5, price: 64, fee: 2, how: 'manual' },
];

const dipQuotes = () => quotes({
  DEMC: { month: -15.5, quarter: -18 },     // Growth, very good on the one-month drop
  DEMD: { month: -13, quarter: -14 },       // Theme, good on the one-month drop
  DEME: { month: -6, quarter: -31 },        // Theme, very good on the three-month drop
});

/**
 * @typedef {object} GoldenCase
 * @property {string} name
 * @property {string} now
 * @property {Params | null} params
 * @property {Inputs} inputs
 */

/** @type {GoldenCase[]} */
export const cases = [
  {
    name: 'first month, nothing owned',
    now: '2027-03-03T10:00:00Z',
    params: { amt: null, proj_monthly: null, proj_step: 0, proj_years: 20 },
    inputs: { plan, settings, holdings, buys: [], prefs: { monthly_usd: null }, quotes: quotes(), market: market(6080), sleeves },
  },
  {
    name: 'later month, buy due, three dips',
    now: '2027-03-03T10:00:00Z',
    params: {},
    inputs: { plan, settings, holdings, buys: february, prefs: null, quotes: dipQuotes(), market: market(6080), sleeves },
  },
  {
    name: 'late in the month with a typed amount',
    now: '2027-03-15T06:00:00Z',
    params: { amt: 650 },
    inputs: { plan, settings, holdings, buys: february, prefs: null, quotes: dipQuotes(), market: market(6080), sleeves },
  },
  {
    name: 'part done',
    now: '2027-03-04T09:00:00Z',
    params: null,
    inputs: {
      plan, settings, holdings, prefs: null, quotes: dipQuotes(), market: market(6080), sleeves,
      buys: [...february, { date: '2027-03-02', ticker: 'DEMA', shares: 4, price: 95, fee: 2, how: 'filled' }],
    },
  },
  {
    name: 'done, bonus used, market dip, one exceptional dip',
    now: '2027-03-20T12:00:00Z',
    params: {},
    inputs: {
      plan, settings, holdings, prefs: null, market: market(5632), sleeves,
      quotes: quotes({ DEMD: { month: -13, quarter: -14 }, DEME: { month: -31, quarter: -35 } }),
      buys: [
        ...february,
        { date: '2027-03-02', ticker: 'DEMA', shares: 6, price: 95, fee: 2, how: 'filled' },
        { date: '2027-03-02', ticker: 'DEMB', shares: 7, price: 42, fee: 2, how: 'filled' },
        { date: '2027-03-11', ticker: 'DEMD', shares: 10, price: 18, fee: 2, how: 'bonus' },
      ],
    },
  },
  {
    name: 'deep market lifts the top of the range',
    now: '2027-03-09T05:00:00Z',
    params: {},
    inputs: { plan, settings, holdings, buys: february, prefs: null, quotes: dipQuotes(), market: market(4928), sleeves },
  },
  {
    name: 'half past midnight in Muscat on the first of the month',
    now: '2027-04-30T20:30:00Z',
    params: {},
    inputs: { plan, settings, holdings, buys: february, prefs: null, quotes: quotes(), market: market(6080), sleeves },
  },
  {
    name: 'missing prices, own monthly amount, longer projection',
    now: '2027-03-05T15:00:00Z',
    params: { amt: null, proj_monthly: 1200, proj_step: 3, proj_years: 30 },
    inputs: {
      plan, settings, holdings, buys: february, prefs: { monthly_usd: 1500 }, market: [{ ticker: 'SPX', close: null, high_all: 6400 }], sleeves,
      quotes: quotes({ DEMA: { mode: 'streaming', change: 0.4, week: -1.1 }, DEMB: { mode: 'streaming', change: -0.2, week: 0.6 }, DEMF: { close: null } }).filter((q) => q.ticker !== 'DEME'),
    },
  },
];
