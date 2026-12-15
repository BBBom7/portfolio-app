/**
 * Web Push on Node's own crypto, with no package: the message encryption of RFC 8291 (aes128gcm), the VAPID
 * signature of RFC 8292, the declarative payload that iOS 18.4 and later shows by itself, and what a push
 * service's answer means. The encryption is tested against the RFC's own worked example.
 *
 * Nothing here is printed or logged: a subscription's address is a capability, and the keys are secrets. The
 * answer `sendPush` returns carries a status and a fixed phrase, never an address or a key.
 *
 * @module job/webpush
 */
import { createECDH, createCipheriv, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto';

/** What a phone gives the app when it subscribes: where to send, and the two keys to seal a message for it. */
/** @typedef {{ endpoint: string, expirationTime?: number | null, keys: { p256dh: string, auth: string } }} Subscription */
/** @typedef {{ subject: string, publicKey: string, privateKey: string }} Vapid */

/** Base64url without padding, the form every Web Push value travels in. */
export const b64u = {
  /** @param {Uint8Array} bytes */
  encode: (bytes) => Buffer.from(bytes).toString('base64url'),
  /** @param {string} text @returns {Buffer} */
  decode: (text) => Buffer.from(text, 'base64url'),
};

/** One record of 4096 bytes, as the push services take it: the largest message is what is left after the header. */
const RECORD_SIZE = 4096;
/** The header is the salt (16), the record size (4), the key length (1) and the sender's key (65). */
const HEADER_BYTES = 86;
/** Padding delimiter (1) and the GCM tag (16) go with the message. */
export const MAX_PAYLOAD_BYTES = RECORD_SIZE - HEADER_BYTES - 1 - 16;
const HOUR = 3600;

/**
 * RFC 8291, section 3.3 and 3.4: the content encryption key and nonce from the shared secret.
 * @param {{ ecdhSecret: Uint8Array, authSecret: Uint8Array, uaPublic: Uint8Array, asPublic: Uint8Array, salt: Uint8Array }} o
 * @returns {{ ikm: Buffer, cek: Buffer, nonce: Buffer }}
 */
export function deriveKeys({ ecdhSecret, authSecret, uaPublic, asPublic, salt }) {
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync('sha256', ecdhSecret, authSecret, keyInfo, 32));
  return {
    ikm,
    cek: Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16)),
    nonce: Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12)),
  };
}

/**
 * Seals a message for one subscription: the header, then one record. A new salt and a new sender key are made
 * every time; a test may pass its own.
 *
 * @param {string} text
 * @param {Subscription} subscription
 * @param {{ salt?: Uint8Array, asPrivate?: Uint8Array }} [fixed]  the RFC's example values, for the test of that example only
 * @returns {Buffer} the request body
 */
export function encryptPayload(text, subscription, fixed = {}) {
  const message = Buffer.from(text, 'utf8');
  if (message.length > MAX_PAYLOAD_BYTES) throw new Error(`the message is too long: ${message.length} bytes, at most ${MAX_PAYLOAD_BYTES}`);
  const uaPublic = b64u.decode(subscription.keys.p256dh), authSecret = b64u.decode(subscription.keys.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) throw new Error('the subscription key is not a P-256 key and a 16-byte secret');

  const as = createECDH('prime256v1');
  if (fixed.asPrivate) as.setPrivateKey(fixed.asPrivate); else as.generateKeys();
  const asPublic = as.getPublicKey();
  const salt = Buffer.from(fixed.salt ?? randomBytes(16));
  const { cek, nonce } = deriveKeys({ ecdhSecret: as.computeSecret(uaPublic), authSecret, uaPublic, asPublic, salt });
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const record = Buffer.concat([cipher.update(Buffer.concat([message, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(RECORD_SIZE);
  return Buffer.concat([salt, size, Buffer.from([asPublic.length]), asPublic, record]);
}

/**
 * A new VAPID key pair. The public key goes into the app and the private key into the job's secrets.
 * @returns {{ publicKey: string, privateKey: string }}
 */
export function generateVapidKeys() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const d = ecdh.getPrivateKey();
  return { publicKey: b64u.encode(ecdh.getPublicKey()), privateKey: b64u.encode(Buffer.concat([Buffer.alloc(32 - d.length), d])) };
}

/**
 * RFC 8292: the Authorization header that tells the push service which server is sending.
 * @param {{ endpoint: string, subject: string, publicKey: string, privateKey: string, now: number }} o  `now` in milliseconds
 * @returns {string}
 */
export function vapidAuthorization({ endpoint, subject, publicKey, privateKey, now }) {
  const pub = b64u.decode(publicKey);
  const key = createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', x: b64u.encode(pub.subarray(1, 33)), y: b64u.encode(pub.subarray(33)), d: privateKey },
    format: 'jwk',
  });
  const part = (/** @type {object} */ o) => b64u.encode(Buffer.from(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * HOUR, sub: subject })}`;
  const signature = sign('sha256', Buffer.from(unsigned), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${unsigned}.${b64u.encode(signature)}, k=${publicKey}`;
}

/**
 * The declarative form of a notification. From iOS 18.4 the phone shows it without waking the app's service
 * worker; earlier versions hand the same text to the worker's push handler, which shows it itself.
 *
 * @param {{ title: string, body: string, navigate: string, tag?: string }} o  `navigate` is the address a tap opens
 * @returns {string}
 */
export function declarativePayload({ title, body, navigate, tag }) {
  if (!navigate.startsWith('https://')) throw new Error('the address a notification opens must start with https://');
  return JSON.stringify({ web_push: 8030, notification: { title, body, navigate, ...(tag ? { tag } : {}) } });
}

/**
 * Sends one message and says what the push service answered.
 *
 * @param {Subscription} subscription
 * @param {string} text  the message, usually a declarative payload
 * @param {{ vapid: Vapid, now: number, fetch?: typeof fetch, ttl?: number, urgency?: 'very-low' | 'low' | 'normal' | 'high' }} o
 * @returns {Promise<{ ok: boolean, gone: boolean, status: number, detail?: string }>}
 *   `gone` is true for 404 and 410: the subscription has ended and must be removed. Status 0 means no answer.
 */
export async function sendPush(subscription, text, { vapid, now, fetch: send = fetch, ttl = 12 * HOUR, urgency = 'normal' }) {
  const body = encryptPayload(text, subscription);
  const authorization = vapidAuthorization({ endpoint: subscription.endpoint, ...vapid, now });
  let res;
  try {
    res = await send(subscription.endpoint, {
      method: 'POST', body: new Uint8Array(body), signal: AbortSignal.timeout(20000),
      headers: { Authorization: authorization, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: urgency },
    });
  } catch {
    return { ok: false, gone: false, status: 0, detail: 'no answer from the push service' };
  }
  const gone = res.status === 404 || res.status === 410;
  return { ok: res.status >= 200 && res.status < 300, gone, status: res.status };
}
