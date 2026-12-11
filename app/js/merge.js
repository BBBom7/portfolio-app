/**
 * Purchases on the phone: ids, the changes waiting to be sent, and how they merge with the stored file.
 * A change names its purchase by id, so it merges cleanly with whatever another device stored meanwhile.
 *
 * @module app/merge
 */

/** @import { Buy } from '../../engine/types.js' */

/**
 * A stored purchase: an engine purchase with its id.
 * @typedef {Buy & { id?: string }} StoredBuy
 */

/**
 * One change made on the phone, kept until it is stored in the data repo.
 * @typedef {{ type: 'put', buy: StoredBuy & { id: string } } | { type: 'delete', id: string }} Op
 */

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** @returns {string} 20 random characters, as the existing purchases have */
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(40));
  let id = '';
  // 252 is the largest multiple of 36 that fits in a byte: larger draws are skipped so every character is equally likely
  for (const b of bytes) if (b < 252 && id.length < 20) id += ALPHABET[b % 36];
  return id.length === 20 ? id : newId();
}

/**
 * The stored purchases with the phone's changes applied in order: a new id is added at the end, a known id
 * replaces its row in place, a delete removes its row. Rows the changes do not name are kept as they are.
 * @param {StoredBuy[]} buys
 * @param {Op[]} ops
 * @returns {StoredBuy[]} a new list
 */
export function applyOps(buys, ops) {
  let out = [...buys];
  for (const op of ops) {
    if (op.type === 'delete') { out = out.filter((b) => b.id !== op.id); continue; }
    const at = out.findIndex((b) => b.id === op.buy.id);
    if (at < 0) out.push(op.buy);
    else out[at] = op.buy;
  }
  return out;
}

/**
 * @param {unknown} value
 * @returns {string} the text of a data file, as the data repo stores it
 */
export const formatFile = (value) => JSON.stringify(value, null, 2) + '\n';

const HOW = ['manual', 'filled', 'bonus'];

/**
 * @param {string} date
 * @returns {boolean} a real calendar day written YYYY-MM-DD
 */
function realDay(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const at = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === date;
}

/**
 * @param {{ date?: unknown, ticker?: unknown, shares?: unknown, price?: unknown, fee?: unknown, how?: unknown }} buy
 * @param {string[]} tickers  the plan's funds
 * @param {string} today      YYYY-MM-DD
 * @returns {string | null} what to fix, or null when the purchase can be saved
 */
export function purchaseProblem(buy, tickers, today) {
  if (typeof buy.date !== 'string' || !realDay(buy.date)) return 'Date: enter a calendar date.';
  if (buy.date > today) return 'Date: a purchase cannot be dated after today.';
  if (typeof buy.ticker !== 'string' || !tickers.includes(buy.ticker)) return 'Fund: choose a fund from the plan.';
  if (typeof buy.shares !== 'number' || !Number.isFinite(buy.shares) || buy.shares <= 0) return 'Shares: enter a number above zero.';
  if (typeof buy.price !== 'number' || !Number.isFinite(buy.price) || buy.price <= 0) return 'Price: enter a price above zero.';
  if (typeof buy.fee !== 'number' || !Number.isFinite(buy.fee) || buy.fee < 0) return 'Fee: enter zero or more.';
  if (typeof buy.how !== 'string' || !HOW.includes(buy.how)) return 'Type: choose manual, filled or dip bonus.';
  return null;
}
