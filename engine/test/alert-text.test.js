// Alert text: the notification, the logged full text and the no-repeat filter. Made-up funds and amounts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAlert, DISCLAIMER } from '../alert-text.js';
import { run } from '../index.js';
import { cases } from './golden/cases.js';

const URL = 'https://example.test/app/';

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

test('alert: a good price, as the notification and as the log keeps it, with no advice line (B, 17 Dec 2026)', () => {
  const a = alert([dip('DEMA')]);
  assert.equal(a.send, true);
  assert.deepEqual(a.short, { title: 'DEMA dipped 13% in a month', body: 'Optional extra buy: 12 to 25 shares at $20.00 or less, spare cash only.' });
  assert.equal(a.full, ['DEMA dipped 13% in a month. Optional extra buy: 12 to 25 shares at $20.00 or less, spare cash only.', '', URL].join('\n'));
  for (const text of [a.full, a.short?.title, a.short?.body]) assert.ok(!String(text).includes(DISCLAIMER), String(text));
  assert.equal(DISCLAIMER, 'General information, not financial advice.', 'Info still shows it');
});

test('alert: the title shows the drop that set the level, in whole percent', () => {
  /** @param {Partial<import('../types.js').Dip>} over */
  const title = (over) => alert([dip('DEMA', over)]).short?.title;
  assert.equal(title({ level: 2, set_by: '3m', set_drop: 31.44, month: -6, quarter: -31.44 }), 'DEMA dipped 31% in 3 months');
  assert.equal(title({ set_drop: 12.5 }), 'DEMA dipped 13% in a month');
  assert.equal(title({ set_drop: 10.17 }), 'DEMA dipped 10% in a month');
});

test('alert: the level adds a few words only when it is rarer than a good price', () => {
  /** @param {number} level */
  const body = (level) => String(alert([dip('DEMA', { level })]).short?.body);
  assert.match(body(1), /^Optional extra buy: /);
  assert.match(body(2), /^A very good price\. Optional extra buy: /);
  assert.match(body(3), /^An exceptional price, rare for this fund\. Optional extra buy: /);
});

test('alert: the shares read as a count, a range or an upper end, and a share dearer than the extra is said plainly', () => {
  /** @param {Partial<import('../types.js').Dip>} over */
  const body = (over) => String(alert([dip('DEMA', over)]).short?.body);
  assert.equal(body({ range_low: 166, range_high: 166, shares_low: 18, shares: 18, limit: 9.03, capped: true }), 'Optional extra buy: 18 shares at $9.03 or less, spare cash only.');
  assert.equal(body({ range_low: 200, range_high: 200, shares_low: 1, shares: 1 }), 'Optional extra buy: 1 share at $20.00 or less, spare cash only.');
  assert.equal(body({ range_low: 150, range_high: 300, shares_low: 0, shares: 1, limit: 200 }), 'Optional extra buy: up to 1 share at $200.00 or less, spare cash only.');
  assert.equal(body({ range_low: 150, range_high: 300, shares_low: 0, shares: 0, limit: 400 }), 'Optional extra buy: one share costs $400.00, more than the $300 suggested.');
});

test('alert: a fund on this month\'s orders says to add to that order', () => {
  assert.equal(alert([dip('DEMA', { on_orders: true })]).short?.body, "Optional: add 12 to 25 shares to today's DEMA order, spare cash only.");
  assert.equal(alert([dip('DEMA', { on_orders: true, shares_low: 1, shares: 1 })]).short?.body, "Optional: add 1 share to today's DEMA order, spare cash only.");
});

test('alert: prices use thousands separators and two decimals', () => {
  assert.equal(alert([dip('DEMA', { range_low: 1500, range_high: 2000, shares_low: 1, shares: 1, limit: 1234.5 })]).short?.body, 'Optional extra buy: 1 share at $1,234.50 or less, spare cash only.');
});

test('alert: at most two funds, strongest first, and the second is named as the other choice', () => {
  const dips = [dip('DEMA', { level: 3, level_name: 'Exceptional price', set_drop: 33 }), dip('DEMB', { level: 2, set_drop: 21 }), dip('DEMC')];
  const a = alert(dips);
  assert.deepEqual(a.funds.map((f) => f.ticker), ['DEMA', 'DEMB']);
  assert.deepEqual(a.short, {
    title: 'DEMA dipped 33% in a month',
    body: 'An exceptional price, rare for this fund. Optional extra buy: 12 to 25 shares at $20.00 or less, spare cash only. DEMB dipped too: buy one of the two at most.',
  });
  assert.deepEqual((a.full || '').split('\n'), [
    'DEMA dipped 33% in a month. An exceptional price, rare for this fund. Optional extra buy: 12 to 25 shares at $20.00 or less, spare cash only.',
    'DEMB dipped 21% in a month. A very good price. Optional extra buy: 12 to 25 shares at $20.00 or less, spare cash only.',
    'Buy one of the two at most.', '', URL,
  ]);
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

test('market: the S&P 500 level is kept in the state once a month, and the text no longer names it (17 Dec 2026)', () => {
  /** @param {import('../types.js').MarketState | null} state @param {number | null} off @param {'dip' | 'deep' | null} [seen] */
  const seen = (state, off, seen = null) => {
    const a = alert([dip('DEMA')], { month: '2027-03', levels: {}, market: seen }, { state, off });
    assert.ok(!/S&P/.test(String(a.full) + String(a.short?.body)), 'no market line');
    return a.market;
  };
  assert.equal(seen('normal', -4), null);
  assert.equal(seen(null, null), null);
  assert.equal(seen('dip', -12.04), 'dip');
  assert.equal(seen('dip', -12, 'dip'), null);
  assert.equal(seen('dip', -12, 'deep'), null);
  assert.equal(seen('deep', -23.46, 'dip'), 'deep');
  assert.equal(seen('deep', -23, 'deep'), null);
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
  // DEMC: very good on the one-month drop of 15.5%, on this month's orders; $500 to $750 is 2 to 3 shares at $212.40.
  // DEME: very good on the three-month drop of 31.0%; its cap is (16% of $4,730.06 − $376) ÷ 0.84 = $453, or 48 shares at $9.40.
  // DEMD (good price) is held back by the two-fund limit.
  const c = cases[1];
  const a = buildAlert(run(c.inputs, { now: c.now, params: c.params }), { state: null, appUrl: URL });
  assert.equal(a.full, [
    "DEMC dipped 16% in a month. A very good price. Optional: add 2 to 3 shares to today's DEMC order, spare cash only.",
    'DEME dipped 31% in 3 months. A very good price. Optional extra buy: 48 shares at $9.40 or less, spare cash only.',
    'Buy one of the two at most.',
    '',
    URL,
  ].join('\n'));
  assert.deepEqual(a.short, { title: 'DEMC dipped 16% in a month', body: "A very good price. Optional: add 2 to 3 shares to today's DEMC order, spare cash only. DEME dipped too: buy one of the two at most." });
  assert.deepEqual(a.state, { month: '2027-03', levels: { DEMC: 2, DEME: 2 }, market: null, engineVersion: '2026-12-11' });
});

test('alert: the state after sending keeps the day the buy-day reminder last went out', () => {
  const a = alert([dip('DEMA')], { month: '2027-02', levels: { DEMB: 2 }, market: null, reminded: '2027-03-03' });
  assert.deepEqual(a.state, { month: '2027-03', levels: { DEMA: 1 }, market: null, engineVersion: '2026-12-11', reminded: '2027-03-03' });
  // no reminder yet: no such field
  assert.deepEqual(alert([dip('DEMA')]).state, { month: '2027-03', levels: { DEMA: 1 }, market: null, engineVersion: '2026-12-11' });
});
