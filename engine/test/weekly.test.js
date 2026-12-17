// The weekly summary text: whether there is anything to do, the value and the week's move, the next buy, the dips
// open, and a line only when the jobs or the phone need the owner (B, 17 Dec 2026). Made-up figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeekly } from '../weekly.js';
import { DISCLAIMER } from '../alert-text.js';

const URL = 'https://example.test/app/';
/** @param {{ state?: string, amount?: number, orders?: number, dips?: Array<{ no_extra: boolean }> }} [o] */
const result = ({ state = 'done', amount = 1000, orders = 2, dips = [{ no_extra: false }, { no_extra: false }, { no_extra: true }] } = {}) =>
  /** @type {import('../types.js').Result} */ (/** @type {any} */ ({
    summary: [{ total: 12345.67 }],
    action: [{ state, amount_usd: amount }],
    buy_plan: Array.from({ length: orders }, (_, i) => ({ ticker: 'DEM' + i })),
    dips,
  }));
const WEEK = { usd: 70.4, from: '2027-02-05', to: '2027-02-12', paidIn: 0, fromValue: 12275, toValue: 12345.4 };
const QUIET = { morningsOnTime: 6, morningsDue: 6, stale: /** @type {string[]} */ ([]), tokenDaysLeft: /** @type {number | null} */ (61) };
const NEXT = '2027-03-01';

test('weekly: a done month says there is nothing to do, the value and the week, the next buy and the dips open', () => {
  const w = buildWeekly(result(), { week: WEEK, health: QUIET, appUrl: URL, nextBuy: NEXT });
  assert.deepEqual(w.short, {
    title: 'Nothing to do this week',
    body: 'Portfolio $12,346, +$70 this week. Next buy Mon 01 Mar. 2 dips are open if you have spare cash.',
  });
  assert.equal(w.full, [w.short.title, w.short.body, '', URL].join('\n'));
  assert.ok(!w.full.includes(DISCLAIMER), 'no advice line (B, 17 Dec 2026)');
});

test('weekly: a month whose buy is still to do says so, with what is left to place', () => {
  const w = buildWeekly(result({ state: 'due', amount: 1000, orders: 2 }), { week: WEEK, health: QUIET, appUrl: URL, nextBuy: NEXT });
  assert.equal(w.short.title, 'This month’s buy is still to do');
  assert.equal(w.short.body, 'Portfolio $12,346, +$70 this week. $1,000 to place in 2 orders. 2 dips are open if you have spare cash.');
  assert.match(buildWeekly(result({ state: 'partial', amount: 240, orders: 1 }), { week: WEEK, health: QUIET, appUrl: URL, nextBuy: NEXT }).short.body, / \$240 to place in 1 order\. /);
});

test('weekly: a fall carries a true minus; one dip is singular; no dip, no week or no next day leaves its part out', () => {
  const fall = buildWeekly(result({ dips: [{ no_extra: false }] }), { week: { ...WEEK, usd: -1234.5 }, health: QUIET, appUrl: URL, nextBuy: NEXT });
  assert.equal(fall.short.body, 'Portfolio $12,346, −$1,235 this week. Next buy Mon 01 Mar. 1 dip is open if you have spare cash.');
  const bare = buildWeekly(result({ dips: [] }), { week: null, health: QUIET, appUrl: URL, nextBuy: null });
  assert.equal(bare.short.body, 'Portfolio $12,346.');
});

test('weekly: the jobs and the phone are mentioned only when they need the owner, with what to do', () => {
  /** @param {Partial<typeof QUIET>} h */
  const body = (h) => buildWeekly(result({ dips: [] }), { week: null, health: { ...QUIET, ...h }, appUrl: URL, nextBuy: null }).short.body;
  assert.equal(body({}), 'Portfolio $12,346.', 'all on time, nothing stale, the token far from its end: nothing said');
  assert.equal(body({ morningsOnTime: 4 }), 'Portfolio $12,346. 2 morning price runs were late or missing this week. Keep your PC on overnight: it starts them.');
  assert.equal(body({ morningsOnTime: 5 }), 'Portfolio $12,346. A morning price run was late or missing this week. Keep your PC on overnight: it starts them.');
  assert.equal(body({ stale: ['DEMA', 'DEMB'] }), 'Portfolio $12,346. Prices for DEMA, DEMB could not be updated.');
  assert.equal(body({ tokenDaysLeft: 31 }), 'Portfolio $12,346.');
  assert.equal(body({ tokenDaysLeft: 30 }), "Portfolio $12,346. Your phone's GitHub key ends in 30 days. Make a new one before then.");
  assert.equal(body({ tokenDaysLeft: 1 }), "Portfolio $12,346. Your phone's GitHub key ends in 1 day. Make a new one before then.");
  assert.equal(body({ tokenDaysLeft: 0 }), "Portfolio $12,346. Your phone's GitHub key ends today. Make a new one.");
  assert.equal(body({ tokenDaysLeft: -3 }), "Portfolio $12,346. Your phone's GitHub key ended 3 days ago. Make a new one.");
  assert.equal(body({ tokenDaysLeft: null, morningsDue: 0, morningsOnTime: 0 }), 'Portfolio $12,346.');
});
