/**
 * The lock on the token and the offline copy: one AES-GCM key, made from the passkey's secret or from a
 * passphrase, and the sealing and opening of stored values. The key is never extractable and is held in
 * memory only.
 *
 * @module app/crypto
 */

/** Rounds of PBKDF2-SHA-256 for a passphrase key. Never fewer. */
export const PBKDF2_ITERATIONS = 600000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const INFO = encoder.encode('CapitalOS offline copy v1');

/**
 * @param {number} n
 * @returns {Uint8Array<ArrayBuffer>}
 */
export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/**
 * The key from a passkey: its PRF output, or the random key kept inside it.
 * @param {ArrayBuffer | Uint8Array<ArrayBuffer>} secret 32 bytes
 * @returns {Promise<CryptoKey>}
 */
export async function keyFromSecret(secret) {
  if (secret.byteLength !== 32) throw new Error('the passkey secret must be 32 bytes');
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: INFO }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/**
 * Lower case, single spaces: a capital letter or a double space is not a different passphrase.
 * @param {string} text
 */
export const normalizePassphrase = (text) => text.normalize('NFKC').toLowerCase().trim().split(/\s+/).join(' ');

/**
 * @param {string} passphrase
 * @param {Uint8Array<ArrayBuffer>} salt  16 random bytes or more, stored beside the copy
 * @param {number} iterations
 * @returns {Promise<CryptoKey>}
 */
export async function keyFromPassphrase(passphrase, salt, iterations) {
  if (!(iterations >= PBKDF2_ITERATIONS)) throw new Error('a passphrase key needs at least 600,000 rounds');
  if (salt.byteLength < 16) throw new Error('the salt must be 16 bytes or more');
  const material = await crypto.subtle.importKey('raw', encoder.encode(normalizePassphrase(passphrase)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/**
 * A sealed value as it is stored.
 * @typedef {object} Box
 * @property {Uint8Array<ArrayBuffer>} iv
 * @property {ArrayBuffer} data
 */

/**
 * @param {CryptoKey} key
 * @param {unknown} value  anything JSON can hold
 * @param {string} name    where the value is stored; a box moved to another name will not open
 * @returns {Promise<Box>}
 */
export async function seal(key, value, name) {
  const iv = randomBytes(12);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: encoder.encode(name) }, key, encoder.encode(JSON.stringify(value)));
  return { iv, data };
}

/**
 * @param {CryptoKey} key
 * @param {Box} box
 * @param {string} name
 * @returns {Promise<any>} the value; rejects when the key, the box or the name is not the one it was sealed with
 */
export async function open(key, box, name) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv, additionalData: encoder.encode(name) }, key, box.data);
  return JSON.parse(decoder.decode(plain));
}
