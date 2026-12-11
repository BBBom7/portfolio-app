// The data file schemas, on made-up funds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { problems, check } from '../schema.js';

const prices = () => ({
  asOf: '2027-03-03', currency: 'USD',
  funds: { DEMA: [['2027-03-02', 10, 11, 'eodhd'], ['2027-03-03', null, 11.5, 'eodhd']] },
  spx: { series: [['2027-03-03', 100, 101, 'eodhd']], record: 120 },
  crossCheck: { DEMA: [['2027-03-03', 11.5]] },
});

test('a good prices file passes, and the empty starting file passes', () => {
  assert.deepEqual(problems('prices', prices()), []);
  assert.deepEqual(problems('prices', { asOf: null, currency: 'USD', funds: {}, spx: { series: [], record: 120 }, crossCheck: {} }), []);
});

test('prices: a wrong currency, a missing record, a bad row or a bad ticker is refused', () => {
  const cases = [
    { ...prices(), currency: 'GBP' },
    { ...prices(), spx: { series: [] } },
    { ...prices(), funds: { DEMA: [['2027-03-02', 10, null, 'eodhd']] } },
    { ...prices(), funds: { DEMA: [['2 March', 10, 11, 'eodhd']] } },
    { ...prices(), funds: { DEMA: [['2027-03-02', 10, 11]] } },
    { ...prices(), funds: { DEMA: [['2027-03-02', 10, 0, 'eodhd']] } },
    { ...prices(), funds: { '../x': [] } },
    { ...prices(), extra: 1 },
  ];
  for (const [i, c] of cases.entries()) assert.ok(problems('prices', c).length > 0, `case ${i} passed`);
});

test('bars: seven fields, with null allowed for open, high, low and volume but not the close', () => {
  assert.deepEqual(problems('bars', [['2027-03-02', 10, 12, 9, 11, 500, 'eodhd'], ['2027-03-03', null, null, null, 11, null, 'eodhd']]), []);
  assert.ok(problems('bars', [['2027-03-02', 10, 12, 9, null, 500, 'eodhd']]).length);
  assert.ok(problems('bars', [['2027-03-02', 10, 12, 9, 11, 'eodhd']]).length);
});

test('the plan: a ticker is used in file names and addresses, so only plain letters and digits pass', () => {
  assert.deepEqual(problems('plan', [{ ticker: 'DEMA', sleeve: 'Core', target: 50 }]), []);
  assert.ok(problems('plan', [{ ticker: '../../x', sleeve: 'Core', target: 50 }]).length);
  assert.ok(problems('plan', [{ ticker: 'SPX', sleeve: 'Core', target: 50 }]).length);
  assert.ok(problems('plan', [{ ticker: 'DEMA', sleeve: 'Core' }]).length);
  assert.ok(problems('plan', []).length);
});

test('check throws, naming the file and the first problems', () => {
  assert.throws(() => check('prices', { currency: 'USD' }, 'prices file'), /prices file does not match its schema: .*asOf/);
  assert.equal(check('bars', [], 'x').length, 0);
});
