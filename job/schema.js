/**
 * Checks a parsed data file against its schema before it is used or written. The schemas are read from
 * `schemas/` by name; the checking itself is in `schema-core.js`, which the app shares.
 *
 * @module job/schema
 */
import { readFileSync } from 'node:fs';
import { problemsIn } from './schema-core.js';

/** @type {Map<string, any>} */
const cache = new Map();

/** @param {string} name */
function load(name) {
  if (!cache.has(name)) cache.set(name, JSON.parse(readFileSync(new URL(`./schemas/${name}.json`, import.meta.url), 'utf8')));
  return cache.get(name);
}

/**
 * @param {string} name schema file name without `.json`
 * @param {unknown} value
 * @returns {string[]} one line per problem; empty when the value passes
 */
export function problems(name, value) {
  return problemsIn(load(name), value, name);
}

/**
 * @template T
 * @param {string} name
 * @param {T} value
 * @param {string} label how the file is named in the error
 * @returns {T}
 */
export function check(name, value, label) {
  const found = problems(name, value);
  if (found.length) throw new Error(`${label} does not match its schema: ${found.slice(0, 5).join('; ')}`);
  return value;
}
