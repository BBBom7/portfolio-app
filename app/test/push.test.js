// Turning on alerts: what the status says, what the tap asks for and in which order, and the record that is stored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alertStatus, pushRecord, turnOn, serverKey } from '../js/push.js';

const SUB = { endpoint: 'https://push.example.test/send/abc', expirationTime: null, keys: { p256dh: 'BPublicMadeUp', auth: 'AuthMadeUp' } };
const STORED = { subscription: SUB, savedAt: '2027-03-01T08:00:00.000Z', tokenExpiresOn: '2027-05-30' };
/** The facts the status reads, for an iPhone with the app on its Home Screen and a key in the app. */
const ready = { hasKey: true, supported: true, standalone: true, ios: true, permission: 'default', deviceEndpoint: null, stored: null, gone: null };

test('status: off until a tap turns it on, then on when this phone and the stored subscription agree', () => {
  assert.deepEqual(alertStatus(ready), { state: 'off', value: 'Off', note: null, canTurnOn: true });
  assert.deepEqual(alertStatus({ ...ready, permission: 'granted', deviceEndpoint: SUB.endpoint, stored: STORED }), { state: 'on', value: 'On', note: null, canTurnOn: false });
  // this phone has a subscription the stored file does not know, or the other way round: turn it on again
  assert.equal(alertStatus({ ...ready, permission: 'granted', deviceEndpoint: 'https://push.example.test/send/other', stored: STORED }).state, 'off');
  assert.equal(alertStatus({ ...ready, permission: 'granted', deviceEndpoint: null, stored: STORED }).state, 'off');
  assert.equal(alertStatus({ ...ready, permission: 'granted', deviceEndpoint: SUB.endpoint, stored: { ...STORED, subscription: null } }).state, 'off');
});

test('status: nothing to tap before the app has its key, away from the Home Screen, in a browser that cannot, or once blocked', () => {
  assert.deepEqual(alertStatus({ ...ready, hasKey: false }), { state: 'not-set-up', value: 'Not set up', note: null, canTurnOn: false });
  const home = alertStatus({ ...ready, standalone: false });
  assert.deepEqual([home.state, home.value, home.canTurnOn], ['needs-home-screen', 'Home Screen needed', false]);
  assert.match(String(home.note), /Open CapitalOS from the Home Screen/);
  const no = alertStatus({ ...ready, supported: false, ios: false });
  assert.deepEqual([no.state, no.canTurnOn], ['unavailable', false]);
  const blocked = alertStatus({ ...ready, permission: 'denied' });
  assert.deepEqual([blocked.state, blocked.value, blocked.canTurnOn], ['blocked', 'Blocked', false]);
  assert.match(String(blocked.note), /iOS Settings/);
  // a computer's browser away from the Home Screen is not asked to add it
  assert.equal(alertStatus({ ...ready, standalone: false, ios: false }).state, 'off');
});

test('status: a subscription the job saw end is shown as expired, until a newer one is stored', () => {
  const gone = '2027-03-04T02:41:00.000Z';
  const expired = alertStatus({ ...ready, permission: 'granted', deviceEndpoint: SUB.endpoint, stored: { ...STORED, subscription: null }, gone });
  assert.deepEqual([expired.state, expired.value, expired.canTurnOn], ['expired', 'Expired', true]);
  assert.equal(expired.note, 'The alert subscription on this phone ended on 04 Mar 2027.');
  // stored before the flag: still expired. Stored after it: the owner turned alerts on again.
  assert.equal(alertStatus({ ...ready, permission: 'granted', deviceEndpoint: SUB.endpoint, stored: { ...STORED, savedAt: '2027-03-01T08:00:00.000Z' }, gone }).state, 'expired');
  assert.equal(alertStatus({ ...ready, permission: 'granted', deviceEndpoint: SUB.endpoint, stored: { ...STORED, savedAt: '2027-03-05T08:00:00.000Z' }, gone }).state, 'on');
});

test('the stored record holds the subscription as the phone gives it, when it was made and when the token ends', () => {
  const record = pushRecord(/** @type {any} */ ({ ...SUB, extra: 'ignored' }), { tokenExpiresOn: '2027-05-30', now: '2027-03-01T08:00:00.000Z' });
  assert.deepEqual(record, STORED);
  assert.deepEqual(pushRecord(SUB, { tokenExpiresOn: null, now: '2027-03-01T08:00:00.000Z' }).tokenExpiresOn, null);
  assert.throws(() => pushRecord({ endpoint: SUB.endpoint, keys: { p256dh: 'x' } }, { tokenExpiresOn: null, now: '2027-03-01T08:00:00.000Z' }), /subscription/);
  assert.throws(() => pushRecord({ endpoint: 'http://push.example.test/x', keys: SUB.keys }, { tokenExpiresOn: null, now: '2027-03-01T08:00:00.000Z' }), /does not match its schema/);
});

test('the public key becomes the bytes the phone asks for', () => {
  assert.deepEqual([...serverKey('-__-')], [0xfb, 0xff, 0xfe]);
  assert.equal(serverKey('BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs').length, 65);
});

test('the tap asks for permission first and subscribes only when it is given', async () => {
  /** @type {string[]} */
  const order = [];
  const record = await turnOn({
    requestPermission: async () => { order.push('permission'); return 'granted'; },
    subscribe: async () => { order.push('subscribe'); return { toJSON: () => SUB }; },
    tokenExpiresOn: '2027-05-30', now: '2027-03-01T08:00:00.000Z',
  });
  assert.deepEqual(order, ['permission', 'subscribe']);
  assert.deepEqual(record, STORED);

  order.length = 0;
  await assert.rejects(turnOn({
    requestPermission: async () => { order.push('permission'); return 'denied'; },
    subscribe: async () => { order.push('subscribe'); return { toJSON: () => SUB }; },
    tokenExpiresOn: null, now: '2027-03-01T08:00:00.000Z',
  }), /not allowed/);
  assert.deepEqual(order, ['permission'], 'it subscribed without permission');
});

test('a subscription the phone gives without its keys is refused with a plain sentence', async () => {
  await assert.rejects(turnOn({
    requestPermission: async () => 'granted', subscribe: async () => ({ toJSON: () => ({ endpoint: SUB.endpoint }) }),
    tokenExpiresOn: null, now: '2027-03-01T08:00:00.000Z',
  }), /did not give a subscription/);
  await assert.rejects(turnOn({
    requestPermission: async () => 'granted', subscribe: async () => { throw new Error('AbortError'); },
    tokenExpiresOn: null, now: '2027-03-01T08:00:00.000Z',
  }), /could not subscribe/i);
});

test('the permission request is made at once, in the tap itself, with nothing awaited before it', async () => {
  let asked = false;
  const turning = turnOn({
    requestPermission: async () => { asked = true; return 'denied'; },
    subscribe: async () => ({ toJSON: () => SUB }), tokenExpiresOn: null, now: '2027-03-01T08:00:00.000Z',
  });
  assert.equal(asked, true, 'turnOn waited before it asked: iOS only shows the prompt for a request made inside the tap');
  await assert.rejects(turning, /not allowed/);
});

test('a subscription the push service has said is gone is dropped before the phone subscribes again, so the same dead one is not stored as new', async () => {
  /** @type {string[]} */
  const order = [];
  const record = await turnOn({
    requestPermission: async () => { order.push('permission'); return 'granted'; },
    dropOld: async () => { order.push('drop'); },
    subscribe: async () => { order.push('subscribe'); return { toJSON: () => SUB }; },
    tokenExpiresOn: null, now: '2027-03-01T08:00:00.000Z',
  });
  assert.deepEqual(order, ['permission', 'drop', 'subscribe']);
  assert.equal(record.subscription?.endpoint, SUB.endpoint);
  // nothing to drop, nothing asked
  order.length = 0;
  await turnOn({ requestPermission: async () => { order.push('permission'); return 'granted'; }, subscribe: async () => { order.push('subscribe'); return { toJSON: () => SUB }; }, tokenExpiresOn: null, now: '2027-03-01T08:00:00.000Z' });
  assert.deepEqual(order, ['permission', 'subscribe']);
});

// ---- the key in the app's configuration ----

import { PUSH_PUBLIC_KEY } from '../js/config.js';
import { createPublicKey } from 'node:crypto';

test('the app has its alerts key, and it is a real P-256 point of 65 bytes that starts with 4', () => {
  assert.ok(PUSH_PUBLIC_KEY, 'the alerts key is not in app/js/config.js yet');
  const bytes = serverKey(PUSH_PUBLIC_KEY);
  assert.equal(bytes.length, 65);
  assert.equal(bytes[0], 4);
  const b64 = (/** @type {Uint8Array} */ u) => Buffer.from(u).toString('base64url');
  assert.doesNotThrow(() => createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64(bytes.subarray(1, 33)), y: b64(bytes.subarray(33)) }, format: 'jwk' }));
  assert.match(PUSH_PUBLIC_KEY, /^[A-Za-z0-9_-]{87}$/);
});
