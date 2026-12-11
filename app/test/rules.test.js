// Small rules of the app itself: merging purchases, version and token warnings, relock, dates and amounts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newId, applyOps, formatFile, purchaseProblem } from '../js/merge.js';
import { versionWarnings, tokenStatus, pricesAge } from '../js/checks.js';
import { RELOCK_MS, shouldRelock, watchBackground } from '../js/lock.js';
import { usd, shares, percent, day, dayTime } from '../js/format.js';
import { opensItself, reloadsForNewVersion } from '../js/install.js';

const buy = (/** @type {string} */ id, more = {}) => ({ id, date: '2027-02-02', ticker: 'DEMA', shares: 2, price: 10, fee: 1, how: 'manual', ...more });

test('a new purchase gets a 20-character id of its own', () => {
  assert.match(newId(), /^[a-z0-9]{20}$/);
  assert.notEqual(newId(), newId());
});

test('purchases merge by id: a new one is added at the end, an edit replaces its own row, a delete removes it', () => {
  const remote = [buy('a'), buy('b'), buy('c')];
  const merged = applyOps(remote, [
    { type: 'put', buy: buy('d', { ticker: 'DEMB' }) },
    { type: 'put', buy: buy('b', { shares: 9 }) },
    { type: 'delete', id: 'a' },
  ]);
  assert.deepEqual(merged.map((b) => b.id), ['b', 'c', 'd']);
  assert.equal(merged[0].shares, 9);
  assert.equal(remote.length, 3, 'the stored list was changed');
  assert.equal(remote[1].shares, 2, 'a stored row was changed');
});

test('merging keeps what another device added, and applies the changes in the order they were made', () => {
  const remote = [buy('a'), buy('z', { ticker: 'DEMC' })];
  const ops = [{ type: 'put', buy: buy('n') }, { type: 'put', buy: buy('n', { shares: 5 }) }, { type: 'delete', id: 'gone' }];
  const merged = applyOps(remote, /** @type {any} */ (ops));
  assert.deepEqual(merged.map((b) => [b.id, b.shares]), [['a', 2], ['z', 2], ['n', 5]]);
  assert.deepEqual(applyOps(remote, [{ type: 'put', buy: buy('n') }, { type: 'delete', id: 'n' }]), remote);
  assert.deepEqual(applyOps([{ ticker: 'DEMA', shares: 1 }], [{ type: 'put', buy: buy('n') }]).length, 2, 'a row without an id was lost');
});

test('a data file is written the way it is stored: two-space JSON with a final line end', () => {
  assert.equal(formatFile([{ id: 'a', shares: 2 }]), '[\n  {\n    "id": "a",\n    "shares": 2\n  }\n]\n');
});

test('a purchase needs a past or present date, a plan fund, shares and a price above zero, and a fee of zero or more', () => {
  const ok = { date: '2027-02-02', ticker: 'DEMA', shares: 2, price: 10.5, fee: 0, how: 'filled' };
  const check = (/** @type {object} */ change) => purchaseProblem({ ...ok, ...change }, ['DEMA', 'DEMB'], '2027-02-03');
  assert.equal(check({}), null);
  assert.equal(check({ date: '2027-02-03' }), null);
  assert.match(String(check({ date: '2027-02-04' })), /date/i);
  assert.match(String(check({ date: '02/02/2027' })), /date/i);
  assert.match(String(check({ date: '2027-02-31' })), /date/i);
  assert.match(String(check({ ticker: 'NOPE' })), /fund/i);
  for (const shares of [0, -1, NaN, Infinity]) assert.match(String(check({ shares })), /shares/i);
  for (const price of [0, -5, NaN]) assert.match(String(check({ price })), /price/i);
  for (const fee of [-1, NaN]) assert.match(String(check({ fee })), /fee/i);
  assert.match(String(check({ how: 'other' })), /type/i);
});

test('versions: silent when the jobs and the app match, a plain line for each difference', () => {
  const status = { engineVersion: '2027-01-05', appCommit: 'a'.repeat(40) };
  assert.deepEqual(versionWarnings({ status, rulesVersion: '2027-01-05', commit: 'a'.repeat(40) }), []);
  const rules = versionWarnings({ status, rulesVersion: '2027-02-01', commit: 'a'.repeat(40) });
  assert.equal(rules.length, 1);
  assert.match(rules[0], /2027-01-05/);
  assert.match(rules[0], /2027-02-01/);
  const code = versionWarnings({ status, rulesVersion: '2027-01-05', commit: 'b'.repeat(40) });
  assert.equal(code.length, 1);
  assert.match(code[0], /aaaaaaa\b/);
  assert.match(code[0], /bbbbbbb\b/);
  assert.equal(versionWarnings({ status, rulesVersion: '2027-02-01', commit: 'b'.repeat(40) }).length, 2);
});

test('versions: nothing to compare when no job has run, or when a side does not know its commit', () => {
  assert.deepEqual(versionWarnings({ status: null, rulesVersion: '2027-01-05', commit: 'a'.repeat(40) }), []);
  assert.deepEqual(versionWarnings({ status: { engineVersion: '2027-01-05', appCommit: null }, rulesVersion: '2027-01-05', commit: 'a'.repeat(40) }), []);
  assert.deepEqual(versionWarnings({ status: { engineVersion: '2027-01-05', appCommit: 'a'.repeat(40) }, rulesVersion: '2027-01-05', commit: '' }), []);
});

test('the token lasts a year behind a passkey and 90 days behind a passphrase, with a reminder 30 days before', () => {
  const savedAt = '2027-01-01T08:00:00Z';
  const at = (/** @type {string} */ now, method = 'prf') => tokenStatus({ savedAt, method, now });
  assert.deepEqual(at('2027-01-01T09:00:00Z'), { ageDays: 0, expiresOn: '2028-01-01', daysLeft: 365, remind: false, expired: false });
  assert.equal(at('2027-12-01T09:00:00Z').remind, false);
  assert.deepEqual(at('2027-12-02T09:00:00Z'), { ageDays: 335, expiresOn: '2028-01-01', daysLeft: 30, remind: true, expired: false });
  assert.equal(at('2027-12-02T09:00:00Z', 'blob').daysLeft, 30);
  assert.deepEqual(at('2027-03-02T09:00:00Z', 'passphrase'), { ageDays: 60, expiresOn: '2027-04-01', daysLeft: 30, remind: true, expired: false });
  assert.equal(at('2027-03-01T09:00:00Z', 'passphrase').remind, false);
  assert.deepEqual(at('2027-04-02T09:00:00Z', 'passphrase'), { ageDays: 91, expiresOn: '2027-04-01', daysLeft: -1, remind: true, expired: true });
});

test('prices are old when more than one London close is missing', () => {
  const holidays = ['2027-03-26'];
  // Wednesday 2027-03-03, 22:00 London: Wednesday's close is expected
  assert.deepEqual(pricesAge('2027-03-03', '2027-03-03T22:00:00Z', holidays), { expected: '2027-03-03', old: false });
  assert.deepEqual(pricesAge('2027-03-02', '2027-03-03T22:00:00Z', holidays), { expected: '2027-03-03', old: false });
  assert.deepEqual(pricesAge('2027-03-01', '2027-03-03T22:00:00Z', holidays), { expected: '2027-03-03', old: true });
  // Monday morning: Friday's close is expected, and Thursday's is one behind
  assert.deepEqual(pricesAge('2027-03-04', '2027-03-08T05:00:00Z', holidays), { expected: '2027-03-05', old: false });
  assert.deepEqual(pricesAge('2027-03-03', '2027-03-08T05:00:00Z', holidays), { expected: '2027-03-05', old: true });
  assert.deepEqual(pricesAge(null, '2027-03-08T05:00:00Z', holidays), { expected: '2027-03-05', old: true });
});

test('the key is dropped after five minutes in the background, not sooner', () => {
  assert.equal(RELOCK_MS, 5 * 60 * 1000);
  assert.equal(shouldRelock(null, 1000), false);
  assert.equal(shouldRelock(1000, 1000 + RELOCK_MS - 1), false);
  assert.equal(shouldRelock(1000, 1000 + RELOCK_MS), true);
});

test('going to the background starts the five minutes; coming back sooner keeps the app open', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  /** @type {Record<string, () => void>} */
  const listeners = {};
  const doc = { visibilityState: 'visible', addEventListener: (/** @type {string} */ type, /** @type {() => void} */ fn) => { listeners[type] = fn; } };
  let locks = 0;
  watchBackground({ doc: /** @type {any} */ (doc), lock: () => { locks++; } });
  const hide = () => { doc.visibilityState = 'hidden'; listeners.visibilitychange(); };
  const show = () => { doc.visibilityState = 'visible'; listeners.visibilitychange(); };
  hide();
  t.mock.timers.tick(RELOCK_MS - 1000);
  show();
  t.mock.timers.tick(10 * RELOCK_MS);
  assert.equal(locks, 0, 'locked after a short absence');
  hide();
  t.mock.timers.tick(RELOCK_MS);
  assert.equal(locks, 1, 'the key was kept past five minutes in the background');
});

test('a phone that pauses timers in the background still locks when the app comes back after five minutes', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  /** @type {Record<string, () => void>} */
  const listeners = {};
  const doc = { visibilityState: 'visible', addEventListener: (/** @type {string} */ type, /** @type {() => void} */ fn) => { listeners[type] = fn; } };
  let locks = 0;
  watchBackground({ doc: /** @type {any} */ (doc), lock: () => { locks++; }, setTimer: () => 0, clearTimer: () => {} });
  doc.visibilityState = 'hidden';
  listeners.visibilitychange();
  t.mock.timers.setTime(RELOCK_MS + 5);
  doc.visibilityState = 'visible';
  listeners.visibilitychange();
  assert.equal(locks, 1);
});

test('amounts, shares, percentages and dates read the same everywhere', () => {
  assert.equal(usd(1234.5), '$1,234.50');
  assert.equal(usd(-0.004), '$0.00');
  assert.equal(usd(-12.3), '−$12.30');
  assert.equal(usd(null), 'Not available');
  assert.equal(usd(800, 0), '$800');
  assert.equal(shares(3), '3');
  assert.equal(shares(2.125), '2.125');
  assert.equal(percent(-14.256), '−14.3%');
  assert.equal(percent(2), '+2.0%');
  assert.equal(percent(null), 'Not available');
  assert.equal(day('2027-02-03'), '03 Feb 2027');
  assert.equal(day(null), 'Not available');
  assert.equal(dayTime('2027-02-03T02:41:00Z', 'Asia/Muscat'), '03 Feb 2027, 06:41');
});

test('the Home Screen steps open by themselves once, on an iPhone in Safari only', () => {
  assert.equal(opensItself({ ios: true, standalone: false, seen: false }), true);
  assert.equal(opensItself({ ios: true, standalone: false, seen: true }), false);
  assert.equal(opensItself({ ios: true, standalone: true, seen: false }), false);
  assert.equal(opensItself({ ios: false, standalone: false, seen: false }), false);
});

test('a new version reloads the page once, never on a first visit, and never while the app is busy', () => {
  const now = Date.parse('2027-02-03T12:00:00Z');
  assert.equal(reloadsForNewVersion({ had: true, busy: false, lastAt: 0, now }), true);
  assert.equal(reloadsForNewVersion({ had: false, busy: false, lastAt: 0, now }), false);
  assert.equal(reloadsForNewVersion({ had: true, busy: true, lastAt: 0, now }), false); // unlock prompt showing, or a purchase waiting to sync
  assert.equal(reloadsForNewVersion({ had: true, busy: false, lastAt: now - 5e3, now }), false);
  assert.equal(reloadsForNewVersion({ had: true, busy: false, lastAt: now - 120e3, now }), true);
});
