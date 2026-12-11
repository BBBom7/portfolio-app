/**
 * The offline copy in IndexedDB. Everything about the owner (the token, every data file, the purchases waiting
 * to sync) is sealed with the unlock key before it is stored. The one thing kept readable is how to ask for
 * the key again: the unlock method, the passkey's id and the salts, none of which opens anything alone.
 *
 * The copy is only a cache of the data repository. If the phone clears it, the app downloads everything again.
 *
 * @module app/vault
 */
import { seal, open } from './crypto.js';

/** @import { Store } from './store.js' */
/** @import { Box } from './crypto.js' */

const DB = 'capitalos';
const META = 'meta';
const BOXES = 'boxes';
const CHECK = 'check';

/**
 * How the key is asked for. Readable without the key, and holds nothing about the owner's data.
 * @typedef {object} UnlockMeta
 * @property {'prf' | 'blob' | 'passphrase'} method
 * @property {string} createdAt
 * @property {Uint8Array<ArrayBuffer>} [credentialId]  the passkey to ask for
 * @property {Uint8Array<ArrayBuffer>} [prfSalt]
 * @property {string} [provider]                       where the passkey was saved
 * @property {Uint8Array<ArrayBuffer>} [salt]          passphrase salt
 * @property {number} [iterations]                     passphrase rounds
 */

/** @type {Promise<IDBDatabase> | null} */
let opening = null;

/** @returns {Promise<IDBDatabase>} */
function database() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(META);
      req.result.createObjectStore(BOXES);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { opening = null; reject(req.error ?? new Error('the offline copy could not be opened')); };
  });
  return opening;
}

/**
 * @template T
 * @param {string} name
 * @param {IDBTransactionMode} mode
 * @param {(store: IDBObjectStore) => IDBRequest<T>} work
 * @returns {Promise<T>}
 */
async function request(name, mode, work) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(name, mode);
    const req = work(tx.objectStore(name));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('the offline copy could not be read or written'));
  });
}

/** @returns {Promise<UnlockMeta | undefined>} */
export const readMeta = () => request(META, 'readonly', (s) => s.get('unlock'));

/**
 * A store that seals every value on the way in and opens it on the way out.
 * @param {CryptoKey} key
 * @returns {Store}
 */
export function sealedStore(key) {
  return {
    async get(name) {
      const box = /** @type {Box | undefined} */ (await request(BOXES, 'readonly', (s) => s.get(name)));
      return box ? open(key, box, name) : undefined;
    },
    async set(name, value) {
      const box = await seal(key, value, name);
      await request(BOXES, 'readwrite', (s) => s.put(box, name));
    },
    async delete(name) {
      await request(BOXES, 'readwrite', (s) => s.delete(name));
    },
  };
}

/**
 * Starts a new offline copy for a key that was just made.
 * @param {UnlockMeta} meta
 * @param {CryptoKey} key
 * @returns {Promise<Store>}
 */
export async function createVault(meta, key) {
  await request(BOXES, 'readwrite', (s) => s.clear());
  await request(META, 'readwrite', (s) => s.put(meta, 'unlock'));
  const store = sealedStore(key);
  await store.set(CHECK, 'CapitalOS');
  return store;
}

/**
 * Opens the offline copy with a key, proving first that it is the right one.
 * @param {CryptoKey} key
 * @returns {Promise<Store>} rejects when the key does not open the copy
 */
export async function openVault(key) {
  const store = sealedStore(key);
  if (await store.get(CHECK) !== 'CapitalOS') throw new Error('the offline copy has no key check');
  return store;
}

/** Erases the offline copy on this phone. The data repository is not touched. */
export async function wipe() {
  if (opening) (await opening.catch(() => null))?.close();
  opening = null;
  await new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB);
    req.onsuccess = () => resolve(undefined);
    req.onerror = () => reject(req.error ?? new Error('the offline copy could not be erased'));
    req.onblocked = () => resolve(undefined);
  });
}

/**
 * Asks the browser not to clear the copy when the phone runs short of space.
 * @returns {Promise<boolean>}
 */
export async function askToPersist() {
  try { return await navigator.storage?.persist?.() ?? false; } catch { return false; }
}
