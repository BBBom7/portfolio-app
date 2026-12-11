// Shared helpers for the engine tests. Everything here is made up: no real fund, amount or date.
import assert from 'node:assert/strict';

/** Relative tolerance for comparing computed numbers. */
export const TOLERANCE = 1e-9;

/**
 * Asserts deep equality, with numbers compared to a relative tolerance of 1e-9 and everything else exactly
 * (text, nulls, flags, field names, field order and list lengths).
 * @param {unknown} actual
 * @param {unknown} expected
 * @param {string} [path]
 */
export function assertClose(actual, expected, path = 'value') {
  if (typeof expected === 'number' && typeof actual === 'number') {
    if (expected === actual || (Number.isNaN(expected) && Number.isNaN(actual))) return;
    const ok = Math.abs(expected - actual) <= TOLERANCE * Math.max(Math.abs(expected), Math.abs(actual));
    assert.ok(ok, `${path}: expected ${expected}, got ${actual}`);
    return;
  }
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), `${path}: expected a list`);
    assert.equal(/** @type {unknown[]} */ (actual).length, expected.length, `${path}: list length`);
    expected.forEach((e, i) => assertClose(/** @type {unknown[]} */ (actual)[i], e, `${path}[${i}]`));
    return;
  }
  if (expected && typeof expected === 'object') {
    assert.ok(actual && typeof actual === 'object' && !Array.isArray(actual), `${path}: expected an object`);
    const a = /** @type {Record<string, unknown>} */ (actual), e = /** @type {Record<string, unknown>} */ (expected);
    assert.deepEqual(Object.keys(a), Object.keys(e), `${path}: field names`);
    for (const k of Object.keys(e)) assertClose(a[k], e[k], `${path}.${k}`);
    return;
  }
  assert.equal(actual, expected, path);
}

/**
 * A made-up plan fund.
 * @param {string} ticker
 * @param {string} sleeve
 * @param {number} target
 * @param {string} [label]
 * @returns {import('../types.js').PlanRow}
 */
export const fund = (ticker, sleeve, target, label = 'Fund ' + ticker) => ({ ticker, name: 'Demo ' + label, sleeve, target, role: label + ' role', label });

/**
 * A made-up quote.
 * @param {string} ticker
 * @param {number | null} close
 * @param {Partial<import('../types.js').Quote>} [more]
 * @returns {import('../types.js').Quote}
 */
export const quote = (ticker, close, more = {}) => ({ ticker, close, change: null, week: null, month: null, quarter: null, mode: null, ...more });

/**
 * A made-up purchase.
 * @param {string} date
 * @param {string} ticker
 * @param {number} shares
 * @param {number} price
 * @param {number} [fee]
 * @param {string} [how]
 * @returns {import('../types.js').Buy}
 */
export const buy = (date, ticker, shares, price, fee = 0, how = 'filled') => ({ date, ticker, shares, price, fee, how });

/**
 * The S&P 500 at a given percent below a made-up record of 5,000 points, plus an empty volatility row.
 * @param {number} pctBelow
 * @returns {import('../types.js').MarketRow[]}
 */
export const marketAt = (pctBelow) => [
  { ticker: 'SPX', close: 5000 * (1 - pctBelow / 100), high_all: 5000 },
  { ticker: 'VIX', close: null, high_all: null },
];

/**
 * Freezes an object and everything inside it, so a test fails if the engine changes its inputs.
 * @template T
 * @param {T} value
 * @returns {T}
 */
export function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}
