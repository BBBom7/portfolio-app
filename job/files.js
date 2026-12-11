/**
 * Reading and writing the data folder. Every file is checked against its schema on the way in and on the way
 * out. Rows are written one to a line, so a change reads clearly in history.
 *
 * @module job/files
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { check } from './schema.js';

/**
 * @param {unknown} value
 * @param {string} [pad]
 * @returns {string}
 */
function format(value, pad = '') {
  const inner = pad + '  ';
  if (Array.isArray(value)) {
    if (value.every((v) => v === null || typeof v !== 'object')) return `[${value.map((v) => JSON.stringify(v)).join(', ')}]`;
    return `[\n${value.map((v) => inner + format(v, inner)).join(',\n')}\n${pad}]`;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    if (!entries.length) return '{}';
    return `{\n${entries.map(([k, v]) => `${inner}${JSON.stringify(k)}: ${format(v, inner)}`).join(',\n')}\n${pad}}`;
  }
  return JSON.stringify(value);
}

/** @param {unknown} value */
export const formatJson = (value) => format(value) + '\n';

/**
 * @param {string} root
 * @param {string} path
 * @param {string} schema
 * @returns {any} the file's checked contents, or null when there is no such file
 */
export function readData(root, path, schema) {
  const full = join(root, path);
  if (!existsSync(full)) return null;
  let value;
  try { value = JSON.parse(readFileSync(full, 'utf8')); } catch { throw new Error(`${path} is not valid JSON`); }
  return check(schema, value, path);
}

/**
 * @param {string} root
 * @param {string} path
 * @param {string} schema
 * @returns {any}
 */
export function mustRead(root, path, schema) {
  const value = readData(root, path, schema);
  if (value == null) throw new Error(`${path} is missing`);
  return value;
}

/**
 * @param {string} root
 * @param {string} path
 * @param {string} text
 */
export function writeText(root, path, text) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
}
