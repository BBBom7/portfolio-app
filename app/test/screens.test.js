// The parts of the screens that decide what is said: the decision in words, where a rule is written, the
// purchases by month, and why an alert is held back. Made-up figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide, monthAfter, weekdayDate } from '../js/views/today.js';
import { RULES, ruleAnchor, rulesUrl } from '../js/views/figure.js';
import { byMonth } from '../js/views/activity.js';
import { heldBack } from '../js/views/dips.js';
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

test('a month that is done looks ahead: next month\'s window and its first buying day', () => {
  assert.deepEqual(decide(action({ state: 'done' }), [], TOTAL, []), { decision: 'Done for February', detail: 'Next buying day is Monday, 01 Mar 2027.', month: '2027-03', buy: false });
  // December is done: the window shown is January's, and New Year's Day is closed
  assert.deepEqual(decide(action({ state: 'done', ym: '2026-12', today_iso: '2026-12-12' }), [], TOTAL, ['2027-01-01']), { decision: 'Done for December', detail: 'Next buying day is Monday, 04 Jan 2027.', month: '2027-01', buy: false });
  assert.equal(monthAfter('2026-12'), '2027-01');
  assert.equal(monthAfter('2027-09'), '2027-10');
  assert.equal(weekdayDate('2027-02-02'), 'Tuesday, 02 Feb 2027');
  assert.equal(weekdayDate('2026-12-12'), 'Saturday, 12 Dec 2026');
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
  const status = { stale: ['AAA'], held: [{ symbol: 'BBB' }], review: [{ symbol: 'CCC' }] };
  assert.match(String(heldBack('AAA', status)), /its price is stale\.$/);
  assert.match(String(heldBack('BBB', status)), /waits for a second reading\.$/);
  assert.match(String(heldBack('CCC', status)), /under review\.$/);
  assert.equal(heldBack('DDD', status), null);
  assert.equal(heldBack('AAA', null), null);
  assert.equal(heldBack('AAA', {}), null);
});

test('the glossary says each word once, in a sentence', () => {
  assert.equal(new Set(GLOSSARY.map(([word]) => word)).size, GLOSSARY.length);
  for (const [word, meaning] of GLOSSARY) assert.ok(meaning.endsWith('.') && meaning.length > 30, word);
});
