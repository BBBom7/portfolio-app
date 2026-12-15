// Web Push on Node's own crypto: the encryption of RFC 8291, the VAPID signature of RFC 8292, the declarative
// payload, and what a push service's answer means. The encryption is checked against the RFC's own worked example
// (Appendix A), so it is known to work with every push service, Apple's included. No request leaves this file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, createCipheriv, createDecipheriv, createPublicKey, hkdfSync, verify, randomBytes } from 'node:crypto';
import {
  b64u, deriveKeys, encryptPayload, vapidAuthorization, generateVapidKeys, declarativePayload, sendPush, MAX_PAYLOAD_BYTES,
} from '../webpush.js';

// RFC 8291, Appendix A: the example's inputs and the values it derives from them.
const RFC = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  ecdhSecret: 'kyrL1jIIOHEzg3sM2ZWRHDRB62YACZhhSlknJ672kSs',
  ikm: 'S4lYMb_L0FxCeq0WhDx813KgSYqU26kOyzWUdsXYyrg',
  cek: 'oIhVW04MRdy2XN9CiKLxTg',
  nonce: '4h_95klXJ5E_qnoN',
  header: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  ciphertext: '8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ',
};

/** The receiving side, written from the RFC for these tests only: opens a body with the phone's private key. */
function open(/** @type {Buffer} */ body, /** @type {string} */ uaPrivate, /** @type {string} */ authSecret) {
  const ua = createECDH('prime256v1');
  ua.setPrivateKey(b64u.decode(uaPrivate));
  const salt = body.subarray(0, 16), idLength = body[20];
  const asPublic = body.subarray(21, 21 + idLength), record = body.subarray(21 + idLength);
  const { cek, nonce } = deriveKeys({ ecdhSecret: ua.computeSecret(asPublic), authSecret: b64u.decode(authSecret), uaPublic: ua.getPublicKey(), asPublic, salt });
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(record.subarray(record.length - 16));
  const padded = Buffer.concat([decipher.update(record.subarray(0, record.length - 16)), decipher.final()]);
  assert.equal(padded[padded.length - 1], 2, 'the last record ends with the delimiter 0x02');
  return padded.subarray(0, padded.length - 1).toString('utf8');
}

test('base64url: no padding, no + or /, and the RFC\'s values round-trip', () => {
  assert.equal(b64u.encode(Buffer.from([0xfb, 0xff, 0xfe])), '-__-');
  assert.deepEqual([...b64u.decode('-__-')], [0xfb, 0xff, 0xfe]);
  assert.equal(b64u.encode(b64u.decode(RFC.uaPublic)), RFC.uaPublic);
  assert.equal(b64u.decode(RFC.uaPublic).length, 65);
});

test('RFC 8291 Appendix A: the keys derived from the example inputs are the RFC\'s', () => {
  const as = createECDH('prime256v1');
  as.setPrivateKey(b64u.decode(RFC.asPrivate));
  assert.equal(b64u.encode(as.getPublicKey()), RFC.asPublic);
  const ecdhSecret = as.computeSecret(b64u.decode(RFC.uaPublic));
  assert.equal(b64u.encode(ecdhSecret), RFC.ecdhSecret);
  const k = deriveKeys({ ecdhSecret, authSecret: b64u.decode(RFC.authSecret), uaPublic: b64u.decode(RFC.uaPublic), asPublic: as.getPublicKey(), salt: b64u.decode(RFC.salt) });
  assert.equal(b64u.encode(k.ikm), RFC.ikm);
  assert.equal(b64u.encode(k.cek), RFC.cek);
  assert.equal(b64u.encode(k.nonce), RFC.nonce);
});

test('RFC 8291 Appendix A: the body is the RFC\'s header followed by the RFC\'s ciphertext', () => {
  const plaintext = b64u.decode(RFC.plaintext).toString('utf8');
  assert.equal(plaintext, 'When I grow up, I want to be a watermelon');
  const body = encryptPayload(plaintext, { endpoint: 'https://push.example.test/x', keys: { p256dh: RFC.uaPublic, auth: RFC.authSecret } }, { salt: b64u.decode(RFC.salt), asPrivate: b64u.decode(RFC.asPrivate) });
  // the RFC encodes its header and its ciphertext apart, and 86 bytes do not end on a base64 boundary: compare the bytes
  assert.deepEqual(body, Buffer.concat([b64u.decode(RFC.header), b64u.decode(RFC.ciphertext)]));
});

test('a payload opens with the phone\'s private key, whatever its length and characters, with a new salt and key every time', () => {
  const ua = createECDH('prime256v1');
  ua.generateKeys();
  const auth = randomBytes(16);
  const sub = { endpoint: 'https://push.example.test/x', keys: { p256dh: b64u.encode(ua.getPublicKey()), auth: b64u.encode(auth) } };
  for (const text of ['x', 'Very good price: DEMA down 31.4% over 3 months. Extra $166–$200 at $9.03.', 'long '.repeat(600)]) {
    assert.equal(open(encryptPayload(text, sub), b64u.encode(ua.getPrivateKey()), sub.keys.auth), text);
  }
  const a = encryptPayload('same', sub), b = encryptPayload('same', sub);
  assert.notDeepEqual(a.subarray(0, 16), b.subarray(0, 16), 'the salt repeated');
  assert.notDeepEqual(a.subarray(21, 86), b.subarray(21, 86), 'the sender key repeated');
});

test('a payload the push services would refuse for its size is refused here, before anything is sent', () => {
  const sub = { endpoint: 'https://push.example.test/x', keys: { p256dh: RFC.uaPublic, auth: RFC.authSecret } };
  assert.ok(MAX_PAYLOAD_BYTES <= 3993);
  assert.doesNotThrow(() => encryptPayload('a'.repeat(MAX_PAYLOAD_BYTES), sub));
  assert.throws(() => encryptPayload('a'.repeat(MAX_PAYLOAD_BYTES + 1), sub), /too long/);
  assert.throws(() => encryptPayload('a', { endpoint: 'https://x.test/', keys: { p256dh: 'AAAA', auth: RFC.authSecret } }), /subscription key/);
});

test('VAPID keys: a 65-byte public key and a 32-byte private key that sign for each other', () => {
  const { publicKey, privateKey } = generateVapidKeys();
  assert.equal(b64u.decode(publicKey).length, 65);
  assert.equal(b64u.decode(publicKey)[0], 4);
  assert.equal(b64u.decode(privateKey).length, 32);
  assert.notEqual(generateVapidKeys().privateKey, privateKey);
  assert.match(publicKey + privateKey, /^[A-Za-z0-9_-]+$/);
});

test('RFC 8292: the "k" value is the key as the RFC prints it, and the token carries its audience, expiry and subject', () => {
  // the RFC's example public key as a JWK (Figure 2) and as the "k" value of its Authorization header
  const jwk = { x: 'DUfHPKLVFQzVvnCPGyfucbECzPDa7rWbXriLcysAjEc', y: 'F6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs' };
  const k = 'BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs';
  assert.equal(b64u.encode(Buffer.concat([Buffer.from([4]), b64u.decode(jwk.x), b64u.decode(jwk.y)])), k);

  const { publicKey, privateKey } = generateVapidKeys();
  const now = Date.parse('2027-03-03T02:41:00Z');
  const header = vapidAuthorization({ endpoint: 'https://push.example.net/p/abc', subject: 'mailto:owner@example.test', publicKey, privateKey, now });
  const match = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(header);
  assert.ok(match, 'the header is "vapid t=<token>, k=<key>"');
  const [, head, claims, signature, key] = /** @type {RegExpExecArray} */ (match);
  assert.equal(key, publicKey);
  assert.deepEqual(JSON.parse(b64u.decode(head).toString()), { typ: 'JWT', alg: 'ES256' });
  assert.deepEqual(JSON.parse(b64u.decode(claims).toString()), { aud: 'https://push.example.net', exp: now / 1000 + 12 * 3600, sub: 'mailto:owner@example.test' });
  // the signature is 64 raw bytes that the public key accepts
  const pub = b64u.decode(publicKey);
  const verifier = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64u.encode(pub.subarray(1, 33)), y: b64u.encode(pub.subarray(33)) }, format: 'jwk' });
  assert.equal(b64u.decode(signature).length, 64);
  assert.equal(verify('sha256', Buffer.from(`${head}.${claims}`), { key: verifier, dsaEncoding: 'ieee-p1363' }, b64u.decode(signature)), true);
  assert.equal(verify('sha256', Buffer.from(`${head}.${claims}x`), { key: verifier, dsaEncoding: 'ieee-p1363' }, b64u.decode(signature)), false);
});

test('the declarative payload: the magic number, the title, the body and where a tap goes', () => {
  const text = declarativePayload({ title: 'CapitalOS', body: 'Good price: DEMA down 13.0% in a month.', navigate: 'https://example.test/app/', tag: 'dip' });
  assert.deepEqual(JSON.parse(text), {
    web_push: 8030,
    notification: { title: 'CapitalOS', body: 'Good price: DEMA down 13.0% in a month.', navigate: 'https://example.test/app/', tag: 'dip' },
  });
  assert.throws(() => declarativePayload({ title: 'CapitalOS', body: 'x', navigate: 'http://example.test/app/' }), /https/);
  assert.equal('tag' in JSON.parse(declarativePayload({ title: 'a', body: 'b', navigate: 'https://example.test/' })).notification, false);
});

/** A push service that answers with the given status and keeps the last request it was sent. */
function service(/** @type {number} */ status) {
  /** @type {{ url: string, init: any } | null} */
  const seen = { url: '', init: null };
  /** @type {typeof fetch} */
  const fetchImpl = async (url, init) => { seen.url = String(url); seen.init = init; return new Response(null, { status }); };
  return { fetch: fetchImpl, seen };
}

test('sending: the request is a POST of the encrypted body with the VAPID header, a time to live and the encoding', async () => {
  const ua = createECDH('prime256v1');
  ua.generateKeys();
  const auth = randomBytes(16);
  const sub = { endpoint: 'https://push.example.test/send/abc', keys: { p256dh: b64u.encode(ua.getPublicKey()), auth: b64u.encode(auth) } };
  const vapid = { ...generateVapidKeys(), subject: 'mailto:owner@example.test' };
  const svc = service(201);
  const out = await sendPush(sub, 'hello', { vapid, now: Date.parse('2027-03-03T02:41:00Z'), fetch: svc.fetch });
  assert.deepEqual(out, { ok: true, gone: false, status: 201 });
  assert.equal(svc.seen.url, sub.endpoint);
  assert.equal(svc.seen.init.method, 'POST');
  const headers = svc.seen.init.headers;
  assert.equal(headers['Content-Encoding'], 'aes128gcm');
  assert.equal(headers['Content-Type'], 'application/octet-stream');
  assert.equal(headers.TTL, String(12 * 3600));
  assert.equal(headers.Urgency, 'normal');
  assert.match(headers.Authorization, /^vapid t=.+, k=.+$/);
  assert.equal(open(Buffer.from(svc.seen.init.body), b64u.encode(ua.getPrivateKey()), sub.keys.auth), 'hello');
});

test('a push service\'s answer: 404 and 410 mean the subscription is gone, anything else is a failure to say so', async () => {
  const sub = { endpoint: 'https://push.example.test/send/abc', keys: { p256dh: RFC.uaPublic, auth: RFC.authSecret } };
  const vapid = { ...generateVapidKeys(), subject: 'mailto:owner@example.test' };
  const answer = async (/** @type {number} */ status) => sendPush(sub, 'x', { vapid, now: 0, fetch: service(status).fetch });
  assert.deepEqual(await answer(200), { ok: true, gone: false, status: 200 });
  assert.deepEqual(await answer(404), { ok: false, gone: true, status: 404 });
  assert.deepEqual(await answer(410), { ok: false, gone: true, status: 410 });
  for (const status of [400, 401, 403, 413, 429, 500, 503]) assert.deepEqual(await answer(status), { ok: false, gone: false, status }, String(status));
});

test('no connection is a failure, and what is said about it names neither the push address nor a key', async () => {
  const sub = { endpoint: 'https://push.example.test/send/very-private-address', keys: { p256dh: RFC.uaPublic, auth: RFC.authSecret } };
  const vapid = { ...generateVapidKeys(), subject: 'mailto:owner@example.test' };
  /** @type {typeof fetch} */
  const broken = async (url) => { throw new Error(`connect failed for ${url} with ${vapid.privateKey}`); };
  const out = await sendPush(sub, 'x', { vapid, now: 0, fetch: broken });
  assert.equal(out.ok, false);
  assert.equal(out.gone, false);
  assert.equal(out.status, 0);
  assert.doesNotMatch(JSON.stringify(out), /very-private-address|push\.example\.test/);
  assert.ok(!JSON.stringify(out).includes(vapid.privateKey));
  assert.match(String(out.detail), /no answer/i);
});

test('the key derivation matches a plain HKDF run by hand, so no step is hidden in a helper', () => {
  const ecdhSecret = Buffer.from(b64u.decode(RFC.ecdhSecret));
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), b64u.decode(RFC.uaPublic), b64u.decode(RFC.asPublic)]);
  const ikm = Buffer.from(hkdfSync('sha256', ecdhSecret, b64u.decode(RFC.authSecret), keyInfo, 32));
  assert.equal(b64u.encode(ikm), RFC.ikm);
  const cipher = createCipheriv('aes-128-gcm', b64u.decode(RFC.cek), b64u.decode(RFC.nonce));
  const sealed = Buffer.concat([cipher.update(Buffer.concat([b64u.decode(RFC.plaintext), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  assert.equal(b64u.encode(sealed), RFC.ciphertext);
});
