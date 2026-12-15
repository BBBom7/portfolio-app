/**
 * Turning on alerts: what Info says about them, and the tap that asks for permission, subscribes this phone and
 * makes the record the data repository stores. The phone asks for permission only from a tap, and before anything
 * else, as iOS requires.
 *
 * @module app/push
 */
import { day } from './format.js';
import { checkFile } from './schemas.js';

/** @param {string} publicKey base64url @returns {Uint8Array} */
export function serverKey(publicKey) {
  const text = publicKey.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(text + '='.repeat((4 - (text.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

/**
 * @typedef {object} StoredPush
 * @property {{ endpoint: string, expirationTime?: number | null, keys: { p256dh: string, auth: string } } | null} subscription
 * @property {string} savedAt
 * @property {string | null} [tokenExpiresOn]
 */

/**
 * What Info says about alerts, and whether there is something to tap.
 *
 * @param {object} o
 * @param {boolean} o.hasKey          the app has the alerts key
 * @param {boolean} o.supported       this browser has notifications and push
 * @param {boolean} o.standalone      opened from the Home Screen
 * @param {boolean} o.ios
 * @param {string} o.permission       default, granted or denied
 * @param {string | null} o.deviceEndpoint  the address of the subscription this phone holds now
 * @param {StoredPush | null} o.stored  data/push.json as stored
 * @param {string | null} o.gone      when the job saw the subscription end (data/alerts.json), if it did
 * @returns {{ state: string, value: string, note: string | null, canTurnOn: boolean }}
 */
export function alertStatus({ hasKey, supported, standalone, ios, permission, deviceEndpoint, stored, gone }) {
  /** @param {string} state @param {string} value @param {string | null} [note] @param {boolean} [canTurnOn] */
  const status = (state, value, note = null, canTurnOn = false) => ({ state, value, note, canTurnOn });
  if (!hasKey) return status('not-set-up', 'Not set up');
  if (ios && !standalone) return status('needs-home-screen', 'Home Screen needed', 'Open CapitalOS from the Home Screen to turn on alerts.');
  if (!supported) return status('unavailable', 'Not available', 'This browser cannot receive alerts.');
  if (permission === 'denied') return status('blocked', 'Blocked', 'Allow notifications for CapitalOS in iOS Settings, then come back here.');
  const mine = stored?.subscription && deviceEndpoint === stored.subscription.endpoint && permission === 'granted';
  // The job flags a subscription it saw end. A subscription stored after the flag means alerts were turned on again.
  const ended = gone && !(stored?.subscription && Date.parse(stored.savedAt) > Date.parse(gone));
  if (ended) return status('expired', 'Expired', `The alert subscription on this phone ended on ${day(gone.slice(0, 10))}.`, true);
  return mine ? status('on', 'On') : status('off', 'Off', null, true);
}

/**
 * The record data/push.json holds.
 * @param {{ endpoint?: string, expirationTime?: number | null, keys?: { p256dh?: string, auth?: string } }} json  what the phone's subscription gives
 * @param {{ tokenExpiresOn: string | null, now: string }} o  when the GitHub token ends, and the moment
 * @returns {StoredPush}
 */
export function pushRecord(json, { tokenExpiresOn, now }) {
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) throw new Error('The phone did not give a subscription key.');
  const record = {
    subscription: { endpoint: json.endpoint, expirationTime: json.expirationTime ?? null, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } },
    savedAt: now, tokenExpiresOn,
  };
  return checkFile('push', record, 'data/push.json');
}

/**
 * The tap. Permission is asked for first; the phone is subscribed only when it is given.
 * @param {object} o
 * @param {() => Promise<string>} o.requestPermission
 * @param {() => Promise<unknown>} [o.dropOld]  drops the subscription this phone still holds when the push service has said it is gone, so a new one is made and not the dead one again
 * @param {() => Promise<{ toJSON: () => any }>} o.subscribe
 * @param {string | null} o.tokenExpiresOn
 * @param {string} o.now
 * @returns {Promise<StoredPush>}
 */
export async function turnOn({ requestPermission, dropOld, subscribe, tokenExpiresOn, now }) {
  if ((await requestPermission()) !== 'granted') throw new Error('Notifications were not allowed.');
  try { await dropOld?.(); } catch { /* an old subscription that cannot be dropped is replaced by the next one */ }
  /** @type {{ toJSON: () => any }} */
  let subscription;
  try { subscription = await subscribe(); } catch { throw new Error('The phone could not subscribe to alerts. Try again from the Home Screen app.'); }
  return pushRecord(subscription.toJSON(), { tokenExpiresOn, now });
}
