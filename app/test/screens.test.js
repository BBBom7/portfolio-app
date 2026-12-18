// The parts of the screens that decide what is said: the decision in words, where a rule is written, the
// purchases by month, and why an alert is held back. Made-up figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide, monthAfter, weekdayDate, nextSession, dueNote, buyNotice } from '../js/views/today.js';
import { RULES, ruleAnchor, rulesUrl } from '../js/views/figure.js';
import { byMonth, purchaseLines } from '../js/views/activity.js';
import { dayShort } from '../js/format.js';
import { heldBack } from '../js/views/dips.js';
import { alertBlocked } from '../../job/fetch-prices.js';
import { GLOSSARY } from '../js/views/info.js';

const action = (/** @type {object} */ o) => /** @type {any} */ ({ state: 'due', ym: '2027-02', today_iso: '2027-02-02', amount_usd: 1000, ...o });
const ORDERS = /** @type {any} */ ([{ ticker: 'AAA' }, { ticker: 'BBB' }]);
const TOTAL = /** @type {any} */ ({ spend: 980.4, fees: 6, left: 13.6, amount: 1000, orders: 2 });

test('the decision in words, for each state of the month', () => {
  assert.deepEqual(decide(action({}), ORDERS, TOTAL, []), { decision: 'Buy now', detail: '2 orders, $986 with fees.', month: '2027-02', buy: true });
  assert.equal(decide(action({ state: 'first' }), ORDERS, TOTAL, []).detail, 'First purchase. 2 orders, $986 with fees.');
  assert.equal(decide(action({ state: 'late', today_iso: '2027-02-10' }), ORDERS, TOTAL, []).detail, 'The window closed on the 7th. 2 orders, $986 with fees.');
  assert.deepEqual(decide(action({ state: 'partial', amount_usd: 410 }), [ORDERS[0]], { ...TOTAL, spend: 400, fees: 3 }, []), { decision: 'Buy the rest', detail: '$410 left. 1 order, $403 with fees.', month: '2027-02', buy: true });
  assert.equal(decide(action({}), [], TOTAL, []).detail, 'No order fits the amount left.');
});

// The buying notice beside the name, and the sentence at the top of the orders sheet (B, 18 Dec 2026).
test('the notice says the window is open while a buy is due in the first seven days, with brass; after the 7th it says what to do, without', () => {
  assert.deepEqual(buyNotice(action({}), []), { text: 'Buying window open', open: true });
  assert.deepEqual(buyNotice(action({ state: 'first', today_iso: '2027-02-07' }), []), { text: 'Buying window open', open: true });
  assert.deepEqual(buyNotice(action({ state: 'partial', today_iso: '2027-02-05' }), []), { text: 'Buying window open', open: true });
  // a weekend inside the window: the window is still open, and the sheet names the next session
  assert.deepEqual(buyNotice(action({ today_iso: '2027-02-06' }), []), { text: 'Buying window open', open: true });
  // the window has closed and the buy is still due: brass marks the open window alone
  assert.deepEqual(buyNotice(action({ state: 'late', today_iso: '2027-02-08' }), []), { text: 'Buy now', open: false });
  assert.deepEqual(buyNotice(action({ state: 'partial', today_iso: '2027-02-20' }), []), { text: 'Buy the rest', open: false });
  assert.deepEqual(buyNotice(action({ state: 'first', today_iso: '2027-02-20' }), []), { text: 'Buy now', open: false });
});

test('once the month is done the notice names the next buying day, and never carries brass', () => {
  assert.deepEqual(buyNotice(action({ state: 'done' }), []), { text: 'Next buy on 01 Mar', open: false });
  assert.deepEqual(buyNotice(action({ state: 'done', today_iso: '2027-02-27' }), []), { text: 'Next buy on 01 Mar', open: false });
  // New Year's Day is a holiday: the next buying day is the first session of the window
  assert.deepEqual(buyNotice(action({ state: 'done', ym: '2026-12', today_iso: '2026-12-12' }), ['2027-01-01']), { text: 'Next buy on 04 Jan', open: false });
  // no session in the whole of the next window: nothing to name
  assert.deepEqual(buyNotice(action({ state: 'done' }), ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05']), { text: 'Done for February', open: false });
});

test('the orders sheet opens on what stands out about the buy, and says nothing on an ordinary buying day', () => {
  assert.equal(dueNote(action({}), []), '');
  assert.equal(dueNote(action({ state: 'done' }), []), '');
  assert.equal(dueNote(action({ state: 'first' }), []), 'First purchase.');
  assert.equal(dueNote(action({ state: 'late', today_iso: '2027-02-10' }), []), 'The window closed on the 7th.');
  assert.equal(dueNote(action({ state: 'partial', amount_usd: 410 }), []), '$410 left.');
  assert.equal(dueNote(action({ ym: '2027-01', today_iso: '2027-01-02' }), ['2027-01-01']), 'London is closed today. Next session Monday, 04 Jan 2027.');
  // the decision's own first words are these, so the two never differ
  for (const a of [action({ state: 'first' }), action({ state: 'late', today_iso: '2027-02-10' }), action({ state: 'partial', amount_usd: 410 }), action({ ym: '2027-01', today_iso: '2027-01-02' })]) {
    assert.ok(decide(a, ORDERS, TOTAL, ['2027-01-01']).detail.startsWith(dueNote(a, ['2027-01-01'])), a.state);
  }
});

test('a month that is done looks ahead: the next buying day, and the orders it would place at today\'s prices (B, 16 Dec 2026)', () => {
  const next = (/** @type {number} */ n) => /** @type {any} */ ({ orders: ORDERS.slice(0, n) });
  assert.deepEqual(decide(action({ state: 'done' }), [], TOTAL, [], next(2)), { decision: 'Buy on 01 Mar', detail: 'Monday, 01 Mar 2027. At today\u2019s prices, 2 orders to the funds furthest under target.', month: '2027-03', buy: false });
  assert.equal(decide(action({ state: 'done' }), [], TOTAL, [], next(1)).detail, 'Monday, 01 Mar 2027. At today\u2019s prices, 1 order to the fund furthest under target.');
  assert.equal(decide(action({ state: 'done' }), [], TOTAL, [], next(0)).detail, 'Monday, 01 Mar 2027. No order fits the monthly amount at today\u2019s prices.');
  // with no amount to place there is no next buy to size: the day alone
  assert.deepEqual(decide(action({ state: 'done' }), [], TOTAL, []), { decision: 'Buy on 01 Mar', detail: 'Monday, 01 Mar 2027.', month: '2027-03', buy: false });
  // December is done: the window shown is January's, and New Year's Day is closed
  assert.deepEqual(decide(action({ state: 'done', ym: '2026-12', today_iso: '2026-12-12' }), [], TOTAL, ['2027-01-01'], next(2)), { decision: 'Buy on 04 Jan', detail: 'Monday, 04 Jan 2027. At today\u2019s prices, 2 orders to the funds furthest under target.', month: '2027-01', buy: false });
  // no session left in next month's window: the month is simply done
  assert.deepEqual(decide(action({ state: 'done' }), [], TOTAL, ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05'], next(2)), { decision: 'Done for February', detail: '', month: '2027-03', buy: false });
  assert.equal(monthAfter('2026-12'), '2027-01');
  assert.equal(monthAfter('2027-09'), '2027-10');
  assert.equal(weekdayDate('2027-02-02'), 'Tuesday, 02 Feb 2027');
  assert.equal(weekdayDate('2026-12-12'), 'Saturday, 12 Dec 2026');
});

test('a day London is closed inside the window: the buy is still due, and the line names the next session (B, 16 Dec 2026)', () => {
  const closed = 'London is closed today. Next session Monday, 04 Jan 2027.';
  // Saturday the 2nd, with New Year's Day closed: due, first and part done all point to Monday the 4th
  assert.deepEqual(decide(action({ ym: '2027-01', today_iso: '2027-01-02' }), ORDERS, TOTAL, ['2027-01-01']), { decision: 'Buy now', detail: closed, month: '2027-01', buy: true });
  assert.equal(decide(action({ state: 'first', ym: '2027-01', today_iso: '2027-01-01' }), ORDERS, TOTAL, ['2027-01-01']).detail, closed);
  assert.deepEqual(decide(action({ state: 'partial', ym: '2027-01', today_iso: '2027-01-03', amount_usd: 410 }), ORDERS, TOTAL, ['2027-01-01']).decision, 'Buy the rest');
  assert.equal(decide(action({ state: 'partial', ym: '2027-01', today_iso: '2027-01-03', amount_usd: 410 }), ORDERS, TOTAL, ['2027-01-01']).detail, closed);
  // Sunday the 7th: the window has no session left, and the next one is the 8th
  assert.equal(decide(action({ today_iso: '2027-02-07' }), ORDERS, TOTAL, []).detail, 'London is closed today. Next session Monday, 08 Feb 2027.');
  // a weekend after the window: the late month keeps its own line
  assert.equal(decide(action({ state: 'late', today_iso: '2027-02-13' }), ORDERS, TOTAL, []).detail, 'The window closed on the 7th. 2 orders, $986 with fees.');
  // a day London trades: as before
  assert.equal(decide(action({ ym: '2027-01', today_iso: '2027-01-04' }), ORDERS, TOTAL, ['2027-01-01']).detail, '2 orders, $986 with fees.');
  assert.equal(nextSession('2026-12-24', ['2026-12-25', '2026-12-28']), '2026-12-29');
});

test('every rule a figure links to is a heading in RULES.md, at the address GitHub gives it', () => {
  const headings = [...readFileSync(new URL('../../RULES.md', import.meta.url), 'utf8').matchAll(/^## (\d+)\. (.+)$/gm)].map((m) => `${m[1]}. ${m[2]}`);
  for (const [key, rule] of Object.entries(RULES)) {
    assert.ok(headings.includes(`${rule.n}. ${rule.name}`), `${key}: RULES.md has no heading "${rule.n}. ${rule.name}"`);
    assert.match(ruleAnchor(rule), /^\d+-[a-z0-9-]+$/);
    assert.ok(rule.text.length > 40 && rule.text.endsWith('.'), `${key}: the rule is not said in a sentence`);
  }
  assert.equal(ruleAnchor(RULES.orders), '6-your-orders');
  assert.equal(ruleAnchor(RULES.month), '5-what-to-do-now');
});

test('a rule\'s address is in the app\'s own repository, found from the site\'s name; nothing in the code names it', () => {
  assert.equal(rulesUrl('orders', 'some-org.github.io'), 'https://github.com/some-org/portfolio-app/blob/main/RULES.md#6-your-orders');
  assert.equal(rulesUrl('dips', 'localhost'), 'RULES.md#7-dip-watch');
  assert.equal(rulesUrl('dips', 'github.io.example'), 'RULES.md#7-dip-watch');
});

test('purchases by month: the latest month first, each with what it cost, fees included', () => {
  const groups = byMonth(/** @type {any} */ ([
    { id: 'a', date: '2027-01-05', ticker: 'AAA', shares: 2, price: 10, fee: 1 },
    { id: 'b', date: '2027-02-02', ticker: 'BBB', shares: 1, price: 50, fee: 2 },
    { id: 'c', date: '2027-01-20', ticker: 'AAA', shares: 1, price: 12, fee: 1 },
    { id: 'd', date: 'soon', ticker: 'AAA', shares: 1, price: 1, fee: 0 },
  ]));
  assert.deepEqual(groups.map((g) => [g.ym, g.title, g.total, g.buys.map((b) => b.id)]), [
    ['2027-02', 'February 2027', 52, ['b']], ['2027-01', 'January 2027', 34, ['c', 'a']], ['', 'No Date', 1, ['d']],
  ]);
  assert.deepEqual(byMonth([]), []);
});

test('a dip says why no alert is sent for its fund, when the jobs hold one back', () => {
  const status = { stale: ['AAA'], held: [{ symbol: 'BBB' }], review: [{ symbol: 'CCC', reason: 'cross-check' }, { symbol: 'EEE', reason: 'bar-changed' }] };
  assert.match(String(heldBack('AAA', status)), /its price is stale\.$/);
  assert.match(String(heldBack('BBB', status)), /waits for a second reading\.$/);
  assert.match(String(heldBack('CCC', status)), /its two price sources differ\.$/);
  assert.equal(heldBack('DDD', status), null);
  assert.equal(heldBack('AAA', null), null);
  assert.equal(heldBack('AAA', {}), null);
});

// B's question O4 (Phase 4), settled in Phase 5: only the cross-check blocks an alert. A revised bar names a past day
// whose close the source changed, and it stays listed for two weeks of newer days; it does not touch today's figures.
test('only a cross-check review stops an alert: a revised past bar says nothing, and the screen agrees with the job', () => {
  const status = { stale: [], held: [], review: [{ symbol: 'CCC', date: '2027-02-09', reason: 'cross-check' }, { symbol: 'EEE', date: '2027-02-02', reason: 'bar-changed' }] };
  assert.equal(heldBack('EEE', status), null);
  assert.ok(heldBack('CCC', status));
  const blocked = alertBlocked(/** @type {any} */ ({ ...status, review: status.review }));
  for (const ticker of ['CCC', 'EEE', 'AAA']) assert.equal(heldBack(ticker, status) !== null, blocked.has(ticker), ticker);
  // a fund with both kinds of review is still held back by the cross-check
  assert.ok(heldBack('CCC', { review: [{ symbol: 'CCC', reason: 'bar-changed' }, { symbol: 'CCC', reason: 'cross-check' }] }));
});

test('the rule sheet says what the job does: the cross-check stops an alert, a revised bar does not', () => {
  assert.match(RULES.prices.text, /marked by the cross-check sends no alert/);
  assert.doesNotMatch(RULES.prices.text, /under review/);
  const rules = readFileSync(new URL('../../RULES.md', import.meta.url), 'utf8');
  assert.match(rules, /No alert\*\* from a fund that is stale, held, or marked by the cross-check\./);
});

test('the glossary says each word once, in a sentence', () => {
  assert.equal(new Set(GLOSSARY.map(([word]) => word)).size, GLOSSARY.length);
  for (const [word, meaning] of GLOSSARY) assert.ok(meaning.endsWith('.') && meaning.length > 30, word);
});

test('a day inside its month is said without the year', () => {
  assert.equal(dayShort('2026-12-17'), '17 Dec');
  assert.equal(dayShort('2026-11-05'), '05 Nov');
  assert.equal(dayShort('2027-02-29T10:00:00Z'), '29 Feb');   // read as written, never moved by a time zone
  for (const bad of [null, undefined, '', '2026-13-01', 'soon']) assert.equal(dayShort(bad), 'Not available');
});

test('a purchase row says the day, then the shares, the price and the fee; the year and how it was recorded stay in the purchase', () => {
  assert.deepEqual(purchaseLines({ id: 'a', date: '2026-12-17', ticker: 'DEMD', shares: 10, price: 18.16, fee: 2, how: 'manual' }), { day: '17 Dec', detail: '10 shares at $18.16 \u00b7 fee $2.00' });
  assert.deepEqual(purchaseLines({ id: 'b', date: '2026-12-16', ticker: 'DEMA', shares: 1, price: 92.79, fee: 0, how: 'filled' }), { day: '16 Dec', detail: '1 share at $92.79 \u00b7 fee $0.00' });
  assert.deepEqual(purchaseLines({ id: 'c', date: '2026-11-05', ticker: 'DEME', shares: 1234.5, price: 10.6349, fee: 2, how: 'bonus' }), { day: '05 Nov', detail: '1,234.5 shares at $10.63 \u00b7 fee $2.00' });
  // one read from an old file with no date says no day
  assert.equal(purchaseLines(/** @type {any} */ ({ ticker: 'DEMA', shares: 2, price: 5 })).day, '');
  for (const row of [purchaseLines({ id: 'a', date: '2026-12-17', ticker: 'DEMD', shares: 10, price: 18.16, fee: 2, how: 'manual' })]) assert.doesNotMatch(`${row.day} ${row.detail}`, /2026|Manual|Filled|bonus/i);
});

test('the glossary never says "ask": the ticket calls it IBKR\'s price now', () => {
  for (const [word, meaning] of GLOSSARY) assert.doesNotMatch(`${word} ${meaning}`, /\bask\b/i, word);
  assert.ok(GLOSSARY.some(([word]) => word === 'IBKR\u2019s price now'));
});
