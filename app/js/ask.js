/**
 * The live ask typed on an order ticket. The stored price is yesterday's close; the price IBKR fills at is the
 * ask. A typed ask is given to the engine as that fund's price, and the engine sizes the order by its own
 * rules. Nothing is sized here.
 *
 * @module app/ask
 */

/** @import { Quote } from '../../engine/types.js' */

/** The app asks before it uses an ask further than this from the last close, in percent. */
export const FAR_PCT = 5;

/**
 * @param {string} text  what was typed
 * @returns {number | null} a price above zero, or null when it is not one
 */
export function parseAsk(text) {
  const t = text.trim().replace(/^\$/, '').trim();
  const m = /^(\d{1,7})(?:[.,](\d{1,4}))?$/.exec(t);
  if (!m) return null;
  const n = Number(`${m[1]}.${m[2] ?? '0'}`);
  return n > 0 ? n : null;
}

/**
 * How far an ask is from the last close. More than 5% either way, or no close to compare against, and the app
 * asks before using it.
 *
 * @param {number} ask
 * @param {number | null | undefined} close
 * @returns {{ far: boolean, pct: number | null }} pct to two decimals, with its sign
 */
export function askCheck(ask, close) {
  if (!(Number(close) > 0)) return { far: true, pct: null };
  const pct = Math.round((ask / Number(close) - 1) * 10000) / 100;
  return { far: Math.abs(pct) > FAR_PCT, pct };
}

/**
 * @param {Quote[]} quotes
 * @param {Record<string, number>} asks  the accepted asks, by ticker
 * @returns {Quote[]} the same quotes, with each ask in place of its fund's close
 */
export function withAsks(quotes, asks) {
  if (Object.keys(asks).length === 0) return quotes;
  return quotes.map((q) => (asks[q.ticker] > 0 ? { ...q, close: asks[q.ticker] } : q));
}
