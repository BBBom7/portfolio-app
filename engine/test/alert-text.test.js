// Alert text: the full text, the short notification and the no-repeat filter. Made-up funds and amounts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAlert, DISCLAIMER } from '../alert-text.js';
import { run } from '../index.js';
import { cases } from './golden/cases.js';

const URL = 'https://example.test/app/';
const CLOSING = 'Spare cash only, never borrowed. After it fills, open CapitalOS, tap "I bought some" under Dips and enter what you paid.';
const USUAL = "It's below its target, so new money buys more of it cheaply.";

/**
 * A made-up dip row: a theme fund at a $20 limit, good price on the one-month drop, $250 to $500.
 * @param {string} ticker
 * @param {Partial<import('../types.js').Dip>} [over]
 * @returns {import('../types.js').Dip}
 */
const dip = (ticker, over = {}) => ({
  ticker, label: 'Label ' + ticker, sleeve: 'Theme', level: 1, level_name: 'Good price', month: -13, quarter: -5,
  t1: 12, t2: 20, t3: 30, weight: 4, target: 10, status: 'Needs more', limit: 20, range_low: 250, range_high: 500,
  shares_low: 12, shares: 25, monthly: 1000, base_low: 250, base_high: 500, cap_usd: 5000, capped: false, no_extra: false,
  on_orders: false, set_by: '1m', set_drop: 13, ...over,
});

/**
 * A made-up engine result holding only what the alert reads.
 * @param {import('../types.js').Dip[]} dips
 * @param {{ off?: number | null, state?: import('../types.js').MarketState | null, ym?: string }} [m]
 * @returns {import('../types.js').Result}
 */
const result = (dips, { off = -4, state = 'normal', ym = '2027-03' } = {}) => /** @type {any} */ ({
  rules_version: '2026-12-11', action: [{ ym }], temp: [{ spx_off_high: off, vix: null, state }], dips,
});

/**
 * @param {import('../types.js').Dip[]} dips
 * @param {import('../alert-text.js').AlertState | null} [state]
 * @param {Parameters<typeof result>[1]} [m]
 */
const alert = (dips, state, m) => buildAlert(result(dips, m), { state, appUrl: URL });

test('alert: a good price, in full and short', () => {
  const a = alert([dip('DEMA')]);
  assert.equal(a.send, true);
  assert.equal(a.full, [
    'Good price: DEMA (Label DEMA) is down 13.0% in a month.',
    `${USUAL} Optional extra: $250–$500 (12–25 shares) at a limit price of $20.00, on top of your monthly buy.`,
    '',
    CLOSING,
    '',
    URL,
    'General information, not financial advice.',
  ].join('\n'));
  assert.deepEqual(a.short, { title: 'CapitalOS', body: 'Good price: DEMA down 13.0% in a month. Extra $250–$500 at $20.00. General information, not financial advice.' });
  assert.equal(DISCLAIMER, 'General information, not financial advice.');
});

test('alert: the headline shows the drop that set the level', () => {
  const full = alert([dip('DEMA', { level: 2, set_by: '3m', set_drop: 31.44, month: -6, quarter: -31.44 })]).full || '';
  assert.equal(full.split('\n')[0], 'VERY GOOD PRICE: DEMA (Label DEMA) is down 31.4% over 3 months, an unusually big drop for a theme fund.');
  const short = alert([dip('DEMA', { level: 2, set_by: '3m', set_drop: 31.44 })]).short;
  assert.equal(short && short.body, 'Very good price: DEMA down 31.4% over 3 months. Extra $250–$500 at $20.00. General information, not financial advice.');
});

test('alert: headline wording by level and by kind of fund', () => {
  /** @param {Partial<import('../types.js').Dip>} over */
  const head = (over) => (alert([dip('DEMA', over)]).full || '').split('\n')[0];
  assert.equal(head({ level: 3, sleeve: 'Growth', set_drop: 22.5 }), 'EXCEPTIONAL PRICE: DEMA (Label DEMA) is down 22.5% in a month, a rare drop for a tech fund. If you have spare cash, consider acting this week.');
  assert.equal(head({ level: 2, sleeve: 'Core', set_drop: 12 }), 'VERY GOOD PRICE: DEMA (Label DEMA) is down 12.0% in a month, an unusually big drop for a broad fund.');
  assert.equal(head({ level: 3, sleeve: 'Other', set_drop: 30 }), 'EXCEPTIONAL PRICE: DEMA (Label DEMA) is down 30.0% in a month, a rare drop for a theme fund. If you have spare cash, consider acting this week.');
  assert.equal(head({ level: 1, sleeve: 'Core', set_drop: 7 }), 'Good price: DEMA (Label DEMA) is down 7.0% in a month.');
  assert.equal(head({ label: undefined }), 'Good price: DEMA is down 13.0% in a month.');       // a fund with no label
});

test('alert: one amount when the capped low and top are equal', () => {
  const a = alert([dip('DEMA', { range_low: 166, range_high: 166, shares_low: 18, shares: 18, limit: 9.03, capped: true })]);
  assert.equal((a.full || '').split('\n')[1], `${USUAL} Optional extra: $166 (18 shares) at a limit price of $9.03, on top of your monthly buy.`);
  assert.equal(a.short && a.short.body, 'Good price: DEMA down 13.0% in a month. Extra $166 at $9.03. General information, not financial advice.');
});

test('alert: a fund on this month\'s orders says to add to that order', () => {
  const a = alert([dip('DEMA', { on_orders: true })]);
  assert.equal((a.full || '').split('\n')[1], "It's also on today's orders: consider adding $250–$500 (12–25 shares) to that order.");
  assert.equal(a.short && a.short.body, 'Good price: DEMA down 13.0% in a month. Extra $250–$500 at $20.00. General information, not financial advice.');
});

test('alert: amounts and prices use thousands separators and two decimals', () => {
  const a = alert([dip('DEMA', { range_low: 1500, range_high: 2000, shares_low: 1, shares: 1, limit: 1234.5 })]);
  assert.equal((a.full || '').split('\n')[1], `${USUAL} Optional extra: $1,500–$2,000 (1 share) at a limit price of $1,234.50, on top of your monthly buy.`);
});

test('alert: one share is singular, and equal share counts show once', () => {
  /** @param {Partial<import('../types.js').Dip>} over */
  const line = (over) => (alert([dip('DEMA', over)]).full || '').split('\n')[1];
  assert.match(line({ range_low: 200, range_high: 200, shares_low: 1, shares: 1 }), /Optional extra: \$200 \(1 share\) at /);
  assert.match(line({ range_low: 500, range_high: 750, shares_low: 2, shares: 2 }), /Optional extra: \$500–\$750 \(2 shares\) at /);
  assert.match(line({ range_low: 150, range_high: 300, shares_low: 0, shares: 1 }), /Optional extra: \$150–\$300 \(0–1 shares\) at /);
  assert.match(line({ on_orders: true, range_low: 250, range_high: 300, shares_low: 1, shares: 1 }), /adding \$250–\$300 \(1 share\) to that order\./);
});

test('alert: at most two funds, strongest first, and it says to pick one', () => {
  const dips = [dip('DEMA', { level: 3, level_name: 'Exceptional price', set_drop: 33 }), dip('DEMB', { level: 2, set_drop: 21 }), dip('DEMC')];
  const a = alert(dips);
  assert.deepEqual(a.funds.map((f) => f.ticker), ['DEMA', 'DEMB']);
  const lines = (a.full || '').split('\n');
  assert.equal(lines.length, 10);
  assert.match(lines[0], /^EXCEPTIONAL PRICE: DEMA /);
  assert.equal(lines[2], '');
  assert.match(lines[3], /^VERY GOOD PRICE: DEMB /);
  assert.equal(lines[6], `Pick one of the two, not both. ${CLOSING}`);
  assert.deepEqual(lines.slice(7), ['', URL, 'General information, not financial advice.']);
  assert.equal(a.short && a.short.body, 'Exceptional price: DEMA down 33.0% in a month. Extra $250–$500 at $20.00. Also very good: DEMB. General information, not financial advice.');
  const also = (/** @type {number} */ level) => (alert([dip('DEMA', { level: 3 }), dip('DEMB', { level })]).short || { body: '' }).body;
  assert.match(also(1), / Also good: DEMB\. /);
  assert.match(also(3), / Also exceptional: DEMB\. /);
});

test('alert: a fund with no extra to suggest is skipped', () => {
  const a = alert([dip('DEMA', { level: 3, no_extra: true, range_low: 0, range_high: 0 }), dip('DEMB')]);
  assert.deepEqual(a.funds.map((f) => f.ticker), ['DEMB']);
  assert.equal(alert([dip('DEMA', { no_extra: true })]).send, false);
});

test('alert: nothing to send gives no text and no state to store', () => {
  assert.deepEqual(alert([]), { send: false, full: null, short: null, funds: [], market: null, state: null });
});

test('no-repeat: in the same month a fund is sent again only at a higher level', () => {
  const state = { month: '2027-03', levels: { DEMA: 2, DEMB: 1 }, market: null };
  assert.equal(alert([dip('DEMA', { level: 2 }), dip('DEMB', { level: 1 })], state).send, false);
  assert.equal(alert([dip('DEMA', { level: 1 })], state).send, false);                     // lower than before
  const deeper = alert([dip('DEMA', { level: 3 }), dip('DEMB', { level: 1 })], state);
  assert.deepEqual(deeper.funds.map((f) => f.ticker), ['DEMA']);
  const fresh = alert([dip('DEMA', { level: 2 }), dip('DEMC')], state);
  assert.deepEqual(fresh.funds.map((f) => f.ticker), ['DEMC']);
});

test('no-repeat: a new month starts fresh', () => {
  const state = { month: '2027-02', levels: { DEMA: 3 }, market: /** @type {const} */ ('deep') };
  const a = alert([dip('DEMA')], state, { off: -25, state: 'deep' });
  assert.deepEqual(a.funds.map((f) => f.ticker), ['DEMA']);
  assert.equal(a.market, 'deep');
  assert.deepEqual(a.state, { month: '2027-03', levels: { DEMA: 1 }, market: 'deep', engineVersion: '2026-12-11' });
});

test('no-repeat: funds held back by the two-fund limit are sent by the next alert', () => {
  const dips = [dip('DEMA', { level: 2 }), dip('DEMB'), dip('DEMC'), dip('DEMD')];
  const first = alert(dips);
  assert.deepEqual(first.funds.map((f) => f.ticker), ['DEMA', 'DEMB']);
  const second = alert(dips, first.state);
  assert.deepEqual(second.funds.map((f) => f.ticker), ['DEMC', 'DEMD']);
  assert.deepEqual(second.state && second.state.levels, { DEMA: 2, DEMB: 1, DEMC: 1, DEMD: 1 });
  assert.equal(alert(dips, second.state).send, false);
});

test('market line: added once when the market is in a dip or deep dip, and again only when it deepens', () => {
  /** @param {import('../types.js').MarketState | null} state @param {number | null} off @param {'dip' | 'deep' | null} [seen] */
  const line = (state, off, seen = null) => {
    const a = alert([dip('DEMA')], { month: '2027-03', levels: {}, market: seen }, { state, off });
    const closing = (a.full || '').split('\n')[3];
    return [a.market, closing.replace(CLOSING, '').trim()];
  };
  assert.deepEqual(line('normal', -4), [null, '']);
  assert.deepEqual(line(null, null), [null, '']);
  assert.deepEqual(line('dip', -12.04), ['dip', 'The S&P 500 is 12.0% below its record.']);
  assert.deepEqual(line('dip', -12, 'dip'), [null, '']);
  assert.deepEqual(line('dip', -12, 'deep'), [null, '']);
  assert.deepEqual(line('deep', -23.46, 'dip'), ['deep', 'The S&P 500 is 23.5% below its record.']);
  assert.deepEqual(line('deep', -23, 'deep'), [null, '']);
});

test('market line: context only, so it never sends an alert by itself', () => {
  const a = alert([], null, { state: 'deep', off: -30 });
  assert.equal(a.send, false);
  assert.equal(alert([dip('DEMA')], { month: '2027-03', levels: { DEMA: 1 }, market: null }, { state: 'deep', off: -30 }).send, false);
});

test('state after sending: every fund alerted this month at its highest level, and the deepest market level', () => {
  const before = { month: '2027-03', levels: { DEMA: 1, DEMZ: 2 }, market: /** @type {const} */ ('dip'), engineVersion: 'older' };
  const a = alert([dip('DEMA', { level: 3 }), dip('DEMB')], before, { state: 'dip', off: -11 });
  assert.deepEqual(a.state, { month: '2027-03', levels: { DEMA: 3, DEMZ: 2, DEMB: 1 }, market: 'dip', engineVersion: '2026-12-11' });
  assert.deepEqual(before.levels, { DEMA: 1, DEMZ: 2 });                 // the stored state is not changed in place
  const b = alert([dip('DEMA')], {}, { state: 'normal', off: -3 });
  assert.deepEqual(b.state, { month: '2027-03', levels: { DEMA: 1 }, market: null, engineVersion: '2026-12-11' });
});

test('alert: built from a real engine result on the made-up portfolio', () => {
  // Golden case "later month, buy due, three dips". Portfolio $4,730.06.
  // DEMC: very good on the one-month drop, on this month's orders; $500 to $750 is 2 to 3 shares at $212.40.
  // DEME: very good on the three-month drop; its cap is (16% of $4,730.06 − $376) ÷ 0.84 = $453, or 48 shares at $9.40.
  // DEMD (good price) is held back by the two-fund limit.
  const c = cases[1];
  const a = buildAlert(run(c.inputs, { now: c.now, params: c.params }), { state: null, appUrl: URL });
  assert.equal(a.full, [
    'VERY GOOD PRICE: DEMC (Software) is down 15.5% in a month, an unusually big drop for a tech fund.',
    "It's also on today's orders: consider adding $500–$750 (2–3 shares) to that order.",
    '',
    'VERY GOOD PRICE: DEME (Timber) is down 31.0% over 3 months, an unusually big drop for a theme fund.',
    `${USUAL} Optional extra: $453 (48 shares) at a limit price of $9.40, on top of your monthly buy.`,
    '',
    `Pick one of the two, not both. ${CLOSING}`,
    '',
    URL,
    'General information, not financial advice.',
  ].join('\n'));
  assert.deepEqual(a.short, { title: 'CapitalOS', body: 'Very good price: DEMC down 15.5% in a month. Extra $500–$750 at $212.40. Also very good: DEME. General information, not financial advice.' });
  assert.deepEqual(a.state, { month: '2027-03', levels: { DEMC: 2, DEME: 2 }, market: null, engineVersion: '2026-12-11' });
});

test('alert: the state after sending keeps the day the buy-day reminder last went out', () => {
  const a = alert([dip('DEMA')], { month: '2027-02', levels: { DEMB: 2 }, market: null, reminded: '2027-03-03' });
  assert.deepEqual(a.state, { month: '2027-03', levels: { DEMA: 1 }, market: null, engineVersion: '2026-12-11', reminded: '2027-03-03' });
  // no reminder yet: no such field
  assert.deepEqual(alert([dip('DEMA')]).state, { month: '2027-03', levels: { DEMA: 1 }, market: null, engineVersion: '2026-12-11' });
});
