/**
 * Checks a parsed data file against its schema before it is used or written. The schemas in `schemas/` use a
 * small part of JSON Schema, which is all this module reads: type, const, enum, pattern, minimum,
 * exclusiveMinimum, required, properties, additionalProperties, propertyNames, items, prefixItems, minItems.
 *
 * @module job/schema
 */
import { readFileSync } from 'node:fs';

/** @type {Map<string, any>} */
const cache = new Map();

/** @param {string} name */
function load(name) {
  if (!cache.has(name)) cache.set(name, JSON.parse(readFileSync(new URL(`./schemas/${name}.json`, import.meta.url), 'utf8')));
  return cache.get(name);
}

/** @param {unknown} v */
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);

/**
 * @param {any} schema
 * @param {any} value
 * @param {string} at
 * @param {string[]} out
 */
function walk(schema, value, at, out) {
  const type = typeOf(value);
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.includes(type) && !(type === 'integer' && types.includes('number'))) {
      out.push(`${at}: expected ${types.join(' or ')}`);
      return;
    }
  }
  if ('const' in schema && value !== schema.const) out.push(`${at}: must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) out.push(`${at}: not an allowed value`);
  if (typeof value === 'string' && schema.pattern && !new RegExp(schema.pattern).test(value)) out.push(`${at}: wrong format`);
  if (typeof value === 'number') {
    if (schema.minimum != null && value < schema.minimum) out.push(`${at}: below ${schema.minimum}`);
    if (schema.exclusiveMinimum != null && value <= schema.exclusiveMinimum) out.push(`${at}: must be above ${schema.exclusiveMinimum}`);
  }
  if (type === 'array') {
    if (schema.minItems != null && value.length < schema.minItems) out.push(`${at}: needs at least ${schema.minItems} item(s)`);
    const prefix = schema.prefixItems ?? [];
    value.forEach((/** @type {unknown} */ item, /** @type {number} */ i) => {
      const s = i < prefix.length ? prefix[i] : schema.items;
      if (s === false) out.push(`${at}[${i}]: one item too many`);
      else if (s) walk(s, item, `${at}[${i}]`, out);
    });
  }
  if (type === 'object') {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) out.push(`${at}.${key}: missing`);
    for (const [key, item] of Object.entries(value)) {
      if (schema.propertyNames) walk(schema.propertyNames, key, `${at} key "${key}"`, out);
      const known = schema.properties?.[key];
      if (known) walk(known, item, `${at}.${key}`, out);
      else if (schema.additionalProperties === false) out.push(`${at}.${key}: not expected`);
      else if (schema.additionalProperties) walk(schema.additionalProperties, item, `${at}.${key}`, out);
    }
  }
}

/**
 * @param {string} name schema file name without `.json`
 * @param {unknown} value
 * @returns {string[]} one line per problem; empty when the value passes
 */
export function problems(name, value) {
  /** @type {string[]} */
  const out = [];
  walk(load(name), value, name, out);
  return out;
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
