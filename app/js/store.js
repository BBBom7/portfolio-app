/**
 * Where the app keeps what it knows. Every store has the same three calls; the one on the phone seals each
 * value before it reaches IndexedDB (vault.js), and the one here keeps values in memory for the demo.
 *
 * @module app/store
 */

/**
 * @typedef {object} Store
 * @property {(key: string) => Promise<any>} get      the value, or undefined
 * @property {(key: string, value: unknown) => Promise<void>} set
 * @property {(key: string) => Promise<void>} delete
 */

/** @returns {Store} */
export function memoryStore() {
  /** @type {Map<string, unknown>} */
  const map = new Map();
  return {
    get: async (key) => (map.has(key) ? structuredClone(map.get(key)) : undefined),
    set: async (key, value) => { map.set(key, structuredClone(value)); },
    delete: async (key) => { map.delete(key); },
  };
}
