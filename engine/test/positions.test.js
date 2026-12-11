// Your funds, portfolio totals and the mix by sleeve. Made-up funds and amounts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positions } from '../positions.js';
import { summary } from '../summary.js';
import { sleeves } from '../sleeves.js';
import { assertClose, fund, quote, buy } from './helpers.js';

const plan = [fund('DEMA', 'Core', 50), fund('DEMB', 'Growth', 30), fund('DEMC', 'Theme', 20)];
const holdings = [{ ticker: 'DEMA', shares: 2 }, { ticker: 'DEMB', shares: 0 }, { ticker: 'DEMC', shares: 0 }];
const buys = [buy('2027-02-02', 'DEMA', 8, 100, 2), buy('2027-02-02', 'DEMB', 10, 40, 2)];
const quotes = [quote('DEMA', 110), quote('DEMB', 45), quote('DEMC', 20)];

test('positions: shares, value, cost, average cost and gain', () => {
  const [a, b, c] = positions(plan, holdings, buys, quotes);
  // DEMA: 2 starting shares + 8 bought = 10 shares at $110.
  assert.equal(a.shares, 10);
  assert.equal(a.value, 1100);
  assert.equal(a.invested, 802);            // 8 × $100 + $2 fee; starting shares carry no cost
  assert.equal(a.avg_price, 100.25);        // $802 ÷ 8 shares bought
  assert.equal(a.gain, 298);
  assertClose(a.gain_pct, 298 / 802 * 100);
  assert.equal(b.value, 450);
  assert.equal(b.invested, 402);
  assert.equal(b.avg_price, 40.2);
  // DEMC: nothing bought, so there is no cost, average or gain to show.
  assert.deepEqual([c.shares, c.value, c.invested, c.avg_price, c.gain, c.gain_pct], [0, 0, 0, null, null, null]);
});

test('positions: weight, gap to target and gap in dollars', () => {
  const [a, b, c] = positions(plan, holdings, buys, quotes);
  // Total $1,550: DEMA $1,100, DEMB $450, DEMC $0.
  assertClose(a.weight, 1100 / 1550 * 100);
  assertClose(a.gap, 50 - 1100 / 1550 * 100);
  assertClose(a.gap_usd, -325);             // 50% of $1,550 is $775; it holds $1,100
  assertClose(b.gap_usd, 15);               // 30% of $1,550 is $465; it holds $450
  assertClose(c.gap_usd, 310);
  assert.deepEqual([a.status, b.status, c.status], ['Above target', 'On target', 'Needs more']);
});

test('positions: status boundaries are a gap of 2 points and of -3 points', () => {
  // Two funds hold everything: 10 × $25 = $250 (25%) and 30 × $25 = $750 (75%).
  const status = (/** @type {number} */ target) => positions(
    [fund('DEMA', 'Core', target), fund('DEMB', 'Core', 100 - target)],
    [{ ticker: 'DEMA', shares: 10 }, { ticker: 'DEMB', shares: 30 }], [], [quote('DEMA', 25), quote('DEMB', 25)],
  )[0].status;
  assert.equal(status(27), 'Needs more');        // gap exactly 2
  assert.equal(status(26.99), 'On target');      // gap 1.99
  assert.equal(status(22), 'Above target');      // gap exactly -3
  assert.equal(status(22.01), 'On target');      // gap -2.99
});

test('positions: "Not bought yet" for every fund when the total is zero', () => {
  const rows = positions(plan, [], [], quotes);
  assert.deepEqual(rows.map((r) => r.status), ['Not bought yet', 'Not bought yet', 'Not bought yet']);
  assert.deepEqual(rows.map((r) => r.weight), [0, 0, 0]);
  assert.deepEqual(rows.map((r) => r.gap_usd), [null, null, null]);
});

test('positions: a missing price or quote gives no value, and price data passes through', () => {
  const rows = positions(plan, holdings, buys, [quote('DEMA', null), quote('DEMB', 45, { change: 0.5, week: -1, month: -8, quarter: -12, mode: 'streaming' })]);
  assert.deepEqual([rows[0].value, rows[0].price], [0, null]);        // quote without a close
  assert.deepEqual([rows[2].value, rows[2].price, rows[2].month, rows[2].mode], [0, null, null, null]);   // no quote at all
  assert.deepEqual([rows[1].price, rows[1].change, rows[1].week, rows[1].month, rows[1].quarter, rows[1].mode], [45, 0.5, -1, -8, -12, 'streaming']);
  assert.equal(rows[1].weight, 100);
});

test('positions: label falls back to role; numbers stored as text and blanks are read as the old tracker read them', () => {
  const rows = positions(
    [{ ticker: 'DEMA', sleeve: 'Core', target: '60', role: 'Role only' }, fund('DEMB', 'Core', 40)],
    [{ ticker: 'DEMA', shares: '3' }, { ticker: 'DEMB', shares: null }],
    [{ date: '2027-02-02', ticker: 'DEMA', shares: '2', price: '10', fee: '1' }, { ticker: 'DEMB' }],
    [quote('DEMA', 12)],
  );
  assert.equal(rows[0].label, 'Role only');
  assert.equal(rows[0].target, 60);
  assert.equal(rows[0].shares, 5);
  assert.equal(rows[0].invested, 21);
  assert.deepEqual([rows[1].shares, rows[1].invested, rows[1].avg_price], [0, 0, null]);
});

test('summary: totals, gain, day and week moves in dollars, largest holding', () => {
  const rows = positions(plan, holdings, buys, [
    quote('DEMA', 110, { change: 10, week: -20 }), quote('DEMB', 45, { week: 12.5 }), quote('DEMC', 20),
  ]);
  const [s] = summary(rows);
  assert.equal(s.total, 1550);
  assert.equal(s.invested, 1204);
  assert.equal(s.gain, 346);
  assertClose(s.gain_pct, 346 / 1204 * 100);
  assertClose(s.day_change, 100);           // $1,100 was $1,000 before a 10% rise
  assertClose(s.week_change, -225);         // DEMA: $1,100 was $1,375 before a 20% fall; DEMB: $450 was $400
  assert.equal(s.owned, 2);
  assert.equal(s.top_ticker, 'DEMA');
  assertClose(s.top_weight, 1100 / 1550 * 100);
});

test('summary: nothing owned gives no largest holding and no gain percent', () => {
  const [s] = summary(positions(plan, [], [], quotes));
  assert.deepEqual([s.total, s.invested, s.gain, s.gain_pct, s.owned, s.top_ticker, s.top_weight], [0, 0, 0, null, 0, null, null]);
});

test('summary: prices are live only when every reported feed mode is streaming', () => {
  const live = (/** @type {(string | null)[]} */ modes) => summary(positions(plan, holdings, buys, modes.map((mode, i) => quote(plan[i].ticker, 10, { mode }))))[0].live;
  assert.equal(live([null, null, null]), false);
  assert.equal(live(['streaming', 'streaming', 'streaming']), true);
  assert.equal(live(['streaming', null, 'streaming']), true);                     // funds with no mode are not counted
  assert.equal(live(['streaming', 'delayed_streaming_900', 'streaming']), false);
});

test('sleeves: targets, weights and values add up by sleeve', () => {
  const rows = sleeves(positions([...plan, fund('DEMD', 'Theme', 0)], holdings, buys, quotes));
  assert.deepEqual(rows.map((r) => r.sleeve), ['Core', 'Growth', 'Theme']);
  assert.deepEqual(rows.map((r) => r.target), [50, 30, 20]);
  assert.deepEqual(rows.map((r) => r.value), [1100, 450, 0]);
  assertClose(rows[0].weight + rows[1].weight + rows[2].weight, 100);
});

test('sleeves: the caller can pass its own display labels', () => {
  const labels = [{ key: 'Theme', label: 'Ideas' }, { key: 'Core', label: 'Foundation' }];
  const rows = sleeves(positions(plan, holdings, buys, quotes), labels);
  assert.deepEqual(rows.map((r) => [r.sleeve, r.target]), [['Ideas', 20], ['Foundation', 50]]);
});
