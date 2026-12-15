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

// ---- Phase 5: the alert files ----

test('alerts.json: the stored alert state, with the older file that has no rules version still passing', () => {
  const state = { month: '2027-03', levels: { DEMA: 2, DEMB: 1 }, market: 'dip', engineVersion: '2026-12-11', reminded: '2027-03-03' };
  assert.deepEqual(problems('alerts', state), []);
  assert.deepEqual(problems('alerts', { month: '2027-03', levels: {}, market: null }), []);
  assert.deepEqual(problems('alerts', { ...state, push: { gone: '2027-03-04T02:41:00.000Z', code: 410 } }), []);
  const bad = [
    { ...state, month: 'March' }, { ...state, levels: { DEMA: 0 } }, { ...state, levels: { DEMA: 'high' } }, { ...state, market: 'crash' },
    { ...state, reminded: 'today' }, { ...state, extra: 1 }, { ...state, push: { code: 410 } }, { ...state, levels: { '../x': 1 } },
  ];
  for (const [i, c] of bad.entries()) assert.ok(problems('alerts', c).length > 0, `case ${i} passed`);
});

test('push.json: one subscription as the phone gives it, or none after the job removed it', () => {
  const sub = { endpoint: 'https://push.example.test/send/abc123', expirationTime: null, keys: { p256dh: 'BPublicKeyMadeUp', auth: 'AuthSecretMadeUp' } };
  assert.deepEqual(problems('push', { subscription: sub, savedAt: '2027-03-01T08:00:00.000Z', tokenExpiresOn: '2027-05-30' }), []);
  assert.deepEqual(problems('push', { subscription: null, savedAt: '2027-03-01T08:00:00.000Z', tokenExpiresOn: null }), []);
  assert.deepEqual(problems('push', { subscription: sub, savedAt: '2027-03-01T08:00:00.000Z' }), []);
  const bad = [
    { savedAt: '2027-03-01T08:00:00.000Z' },
    { subscription: { ...sub, endpoint: 'http://push.example.test/x' }, savedAt: 'x' },
    { subscription: { ...sub, keys: { p256dh: 'x' } }, savedAt: 'x' },
    { subscription: sub, savedAt: '2027-03-01T08:00:00.000Z', extra: 1 },
    { subscription: sub, savedAt: '2027-03-01T08:00:00.000Z', tokenExpiresOn: 'soon' },
  ];
  for (const [i, c] of bad.entries()) assert.ok(problems('push', c).length > 0, `case ${i} passed`);
});

test('alert-log.json: every alert the job sent or would send, with its date, funds, levels and amounts', () => {
  const entry = {
    date: '2027-03-03', at: '2027-03-03T02:41:10.000Z', kind: 'dip', mode: 'would-send', engineVersion: '2026-12-11', month: '2027-03',
    funds: [{ ticker: 'DEMA', level: 2, setBy: '3m', drop: 31.4, low: 166, high: 166, sharesLow: 18, shares: 18, limit: 9.03 }],
    market: null, text: 'Very good price: DEMA down 31.4% over 3 months. Extra $166 at $9.03.',
  };
  assert.deepEqual(problems('alert-log', [entry]), []);
  assert.deepEqual(problems('alert-log', [{ date: '2027-03-03', at: entry.at, kind: 'reminder', mode: 'sent', engineVersion: '2026-12-11', month: '2027-03', funds: [], market: null, planned: 800, text: 'Buy day.' }]), []);
  assert.deepEqual(problems('alert-log', []), []);
  const bad = [{ ...entry, kind: 'news' }, { ...entry, mode: 'maybe' }, { ...entry, funds: [{ ticker: 'DEMA' }] }, { ...entry, date: '3 March' }, { ...entry, extra: 1 }];
  for (const [i, c] of bad.entries()) assert.ok(problems('alert-log', [c]).length > 0, `case ${i} passed`);
});
