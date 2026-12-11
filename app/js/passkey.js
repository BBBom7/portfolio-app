/**
 * The passkey behind Face ID. It gives the unlock key in one of two ways, both proven on the owner's phone:
 * the PRF extension, which returns the same 32 bytes for this passkey every time, or a random 32-byte key
 * kept inside the passkey (largeBlob). On an iPhone both need the passkey to be saved in Apple Passwords.
 *
 * The relying party is the site's own host name, so the passkey works only at the app's address.
 *
 * @module app/passkey
 */
import { randomBytes } from './crypto.js';

/** Public authenticator ids of common passkey providers, to say where a new passkey was saved. */
/** @type {Record<string, string>} */
const PROVIDERS = {
  'fbfc3007-154e-4ecc-8c0b-6e020557d7bd': 'Apple Passwords',
  'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Google Password Manager',
  'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
  'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden',
  '531126d6-e717-415c-9320-3d9aa6981a76': 'Dashlane',
};

/** @returns {boolean} whether this browser has passkeys at all */
export const available = () => typeof PublicKeyCredential === 'function' && Boolean(navigator.credentials);

/**
 * Reads the provider from a new passkey's authenticator data (bytes 37 to 52, present when flag 0x40 is set).
 * @param {any} response
 * @returns {string}
 */
function providerOf(response) {
  if (typeof response?.getAuthenticatorData !== 'function') return 'an unnamed provider';
  const data = new Uint8Array(response.getAuthenticatorData());
  if (data.length < 53 || !(data[32] & 0x40)) return 'an unnamed provider';
  const hex = Array.from(data.slice(37, 53), (b) => b.toString(16).padStart(2, '0')).join('');
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return PROVIDERS[id] ?? 'an unnamed provider';
}

/** @param {unknown} buf @returns {buf is ArrayBuffer} */
const is32 = (buf) => buf instanceof ArrayBuffer && buf.byteLength === 32;

/**
 * @typedef {object} NewPasskey
 * @property {Uint8Array<ArrayBuffer>} id
 * @property {string} provider                  where it was saved
 * @property {boolean} blobSupported            false only when the passkey says it cannot hold a key
 */

/**
 * Creates the passkey, asking for PRF and largeBlob exactly as the Phase 0 probe did on the owner's phone. Must be
 * called from a tap. Whatever PRF output the phone returns here is not used: the key is taken from `prf` below,
 * the same call that unlocks the app afterwards.
 * @param {Uint8Array<ArrayBuffer>} prfSalt
 * @param {string} label  shown in the passkey list
 * @returns {Promise<NewPasskey>}
 */
export async function create(prfSalt, label) {
  const cred = /** @type {PublicKeyCredential | null} */ (await navigator.credentials.create({
    publicKey: /** @type {any} */ ({
      rp: { id: location.hostname, name: 'CapitalOS' },
      user: { id: randomBytes(16), name: label, displayName: label },
      challenge: randomBytes(32),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      timeout: 120000,
      extensions: { prf: { eval: { first: prfSalt } }, largeBlob: { support: 'preferred' } },
    }),
  }));
  if (!cred) throw new Error('No passkey was created.');
  const ext = /** @type {any} */ (cred.getClientExtensionResults());
  return { id: new Uint8Array(cred.rawId.slice(0)), provider: providerOf(cred.response), blobSupported: ext.largeBlob?.supported !== false };
}

/**
 * @param {Uint8Array<ArrayBuffer>} id
 * @param {Record<string, unknown>} extensions
 * @returns {Promise<any>} the extension results
 */
async function ask(id, extensions) {
  const cred = /** @type {PublicKeyCredential | null} */ (await navigator.credentials.get({
    publicKey: /** @type {any} */ ({
      challenge: randomBytes(32),
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id }],
      userVerification: 'required',
      timeout: 120000,
      extensions,
    }),
  }));
  if (!cred) throw new Error('The passkey did not answer.');
  return cred.getClientExtensionResults();
}

/**
 * @param {Uint8Array<ArrayBuffer>} id
 * @param {Uint8Array<ArrayBuffer>} salt
 * @returns {Promise<ArrayBuffer | null>} 32 bytes, or null when this passkey gives none
 */
export async function prf(id, salt) {
  const first = (await ask(id, { prf: { eval: { first: salt } } })).prf?.results?.first;
  return is32(first) ? first : null;
}

/**
 * @param {Uint8Array<ArrayBuffer>} id
 * @param {Uint8Array<ArrayBuffer>} secret
 * @returns {Promise<boolean>} whether the passkey stored it
 */
export async function writeBlob(id, secret) {
  return (await ask(id, { largeBlob: { write: secret } })).largeBlob?.written === true;
}

/**
 * @param {Uint8Array<ArrayBuffer>} id
 * @returns {Promise<ArrayBuffer | null>} the stored 32 bytes, or null
 */
export async function readBlob(id) {
  const blob = (await ask(id, { largeBlob: { read: true } })).largeBlob?.blob;
  return is32(blob) ? blob : null;
}

/**
 * @param {unknown} e
 * @returns {string} a plain line for a failed or cancelled Face ID prompt
 */
export function promptProblem(e) {
  const name = e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError' || name === 'AbortError') return 'Face ID was cancelled or timed out.';
  if (name === 'SecurityError') return 'Passkeys are not allowed at this address.';
  if (name === 'InvalidStateError') return 'This passkey is not on this phone.';
  return 'The passkey could not be used.';
}
