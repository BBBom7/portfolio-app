// A purchase worked out from the broker's Holdings row (21 Dec 2026): the owner types the fund's Position and Cost
// Basis as the broker shows them after the order, and the app works out the order itself. Made-up funds and figures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { beforeOf, orderFromRow, afterLine, boughtLine, farFromClose } from '../js/from-ibkr.js';

const BUYS = [
  { id: 'a1', date: '2027-01-04', ticker: 'DEMA', shares: 5, price: 61.3, fee: 4, how: 'manual' },
  { id: 'b1', date: '2027-01-04', ticker: 'DEMB', shares: 9, price: 142.35, fee: 4, how: 'filled' },
];
const HOLDINGS = [{ ticker: 'DEMA', shares: 0 }, { ticker: 'DEMB', shares: 0 }, { ticker: 'DEMC', shares: 3 }];

test('what is recorded before the order: shares, and cost with fees, to the cent', () => {
  assert.deepEqual(beforeOf('DEMA', BUYS, HOLDINGS, null), { shares: 5, cost: 310.5, start: 0 });
  assert.deepEqual(beforeOf('DEMD', BUYS, HOLDINGS, null), { shares: 0, cost: 0, start: 0 });
  // the purchase being edited is left out
  assert.deepEqual(beforeOf('DEMA', BUYS, HOLDINGS, 'a1'), { shares: 0, cost: 0, start: 0 });
  assert.equal(beforeOf('DEMC', BUYS, HOLDINGS, null).start, 3);
});

test('the worked example: 6 held at a cost of $376.65 after 5 recorded at $310.50 is 1 share at $62.15 with the $4 fee', () => {
  assert.deepEqual(orderFromRow({ ticker: 'DEMA', position: 6, costBasis: 376.65, fee: 4, buys: BUYS, holdings: HOLDINGS }), { shares: 1, price: 62.15, fee: 4 });
});

test('the order cost is worked in cents, so the stored purchase gives back the typed cost basis', () => {
  // 19 shares for $212.46 with the $4 fee: $10.971578... a share, stored to 4 decimals still gives $212.46
  const o = /** @type {{ shares: number, price: number, fee: number }} */ (orderFromRow({ ticker: 'DEMD', position: 19, costBasis: 212.46, fee: 4, buys: BUYS, holdings: HOLDINGS }));
  assert.equal(o.shares, 19);
  assert.equal(o.price, 10.9716);
  assert.equal(Math.round((o.shares * o.price + o.fee) * 100) / 100, 212.46);
  // a large order needs more decimals than 4 to give back the cents, and gets them
  const big = /** @type {{ shares: number, price: number, fee: number }} */ (orderFromRow({ ticker: 'DEMD', position: 3001, costBasis: 30000.01, fee: 4, buys: [], holdings: [] }));
  assert.equal(Math.round((big.shares * big.price + big.fee) * 100) / 100, 30000.01);
});

test('editing: the edited purchase is left out, so the typed row rewrites just that one', () => {
  assert.deepEqual(orderFromRow({ ticker: 'DEMB', position: 10, costBasis: 1426.75, fee: 4, buys: [...BUYS, { id: 'b2', date: '2027-01-12', ticker: 'DEMB', shares: 1, price: 139.05, fee: 4, how: 'filled' }], holdings: HOLDINGS, exceptId: 'b2' }), { shares: 1, price: 137.6, fee: 4 });
});

test('a row that cannot be right is refused with one sentence, the first problem first', () => {
  const at = (/** @type {Partial<Parameters<typeof orderFromRow>[0]>} */ o) => orderFromRow({ ticker: 'DEMA', position: 6, costBasis: 376.65, fee: 4, buys: BUYS, holdings: HOLDINGS, ...o });
  assert.deepEqual(at({ position: NaN }), { problem: 'IBKR Position: enter the shares IBKR shows.' });
  assert.deepEqual(at({ position: 0 }), { problem: 'IBKR Position: enter the shares IBKR shows.' });
  assert.deepEqual(at({ costBasis: NaN }), { problem: 'IBKR Cost Basis: enter the dollars IBKR shows.' });
  assert.deepEqual(at({ ticker: 'DEMC' }), { problem: 'This fund has shares from before CapitalOS with no recorded cost. Use One order.' });
  assert.deepEqual(at({ position: 5 }), { problem: 'IBKR\u2019s position is not above the 5 DEMA shares already recorded.' });
  assert.deepEqual(at({ position: 4 }), { problem: 'IBKR\u2019s position is not above the 5 DEMA shares already recorded.' });
  assert.deepEqual(at({ costBasis: 314.5 }), { problem: 'IBKR\u2019s cost basis is not above the $310.50 already recorded and the fee.' });
});

test('the check line names what the broker row should read; the bought line names the order', () => {
  assert.equal(afterLine('DEMA', 6, 376.65), 'DEMA after this: 6 shares, average $62.78, cost $376.65. IBKR\u2019s Position, Avg Price and Cost Basis should read the same.');
  assert.equal(afterLine('DEMA', 1, 66.15), 'DEMA after this: 1 share, average $66.15, cost $66.15. IBKR\u2019s Position, Avg Price and Cost Basis should read the same.');
  assert.equal(boughtLine({ shares: 1, price: 62.15, fee: 4 }), 'Bought 1 share at $62.15, fee $4.00');
  assert.equal(boughtLine({ shares: 19, price: 10.9716, fee: 4 }), 'Bought 19 shares at $10.9716, fee $4.00');
});

test('a price more than 10% from the latest close is pointed out; within 10%, or with no close, nothing is said', () => {
  assert.equal(farFromClose(9.95, 9), '$9.95 a share is far from the latest close of $9.00. Check both figures.');
  assert.equal(farFromClose(8, 9), '$8.00 a share is far from the latest close of $9.00. Check both figures.');
  assert.equal(farFromClose(9.81, 9), null);
  assert.equal(farFromClose(9, null), null);
});
