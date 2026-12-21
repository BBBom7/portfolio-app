/**
 * A purchase worked out from the broker's Holdings row (21 Dec 2026). The owner types the fund's Position and Cost
 * Basis as IBKR shows them after the order; the order is the difference from what is already recorded, so the
 * recorded totals match IBKR's row by construction. Cost basis includes fees, as IBKR counts it.
 *
 * @module app/from-ibkr
 */
import { usd, shares as shareText } from './format.js';

/** @typedef {{ id?: string, ticker?: unknown, shares?: unknown, price?: unknown, fee?: unknown }} BuyLike */
/** @typedef {{ ticker?: unknown, shares?: unknown }} HoldingLike */
/** @typedef {{ shares: number, price: number, fee: number }} Order */

const cents = (/** @type {number} */ n) => Math.round(n * 100);
const MAX_OFF = 0.1;

/**
 * What is recorded for a fund before the order: shares, and what they cost with fees, to the cent.
 * `start` is the shares held before any recorded purchase, whose cost is not known.
 * @param {string} ticker
 * @param {BuyLike[]} buys
 * @param {HoldingLike[]} holdings
 * @param {string | null | undefined} exceptId   the purchase being edited, left out
 * @returns {{ shares: number, cost: number, start: number }}
 */
export function beforeOf(ticker, buys, holdings, exceptId) {
  const start = holdings.filter((h) => h.ticker === ticker).reduce((a, h) => a + (Number(h.shares) || 0), 0);
  let count = 0, cost = 0;
  for (const b of buys) {
    if (b.ticker !== ticker || (exceptId && b.id === exceptId)) continue;
    count += Number(b.shares) || 0;
    cost += (Number(b.shares) || 0) * (Number(b.price) || 0) + (Number(b.fee) || 0);
  }
  return { shares: Number((start + count).toFixed(6)), cost: cents(cost) / 100, start };
}

/**
 * The order behind IBKR's row, or the one thing that makes the row impossible.
 * @param {{ ticker: string, position: number, costBasis: number, fee: number, buys: BuyLike[], holdings: HoldingLike[], exceptId?: string | null }} o
 * @returns {Order | { problem: string }}
 */
export function orderFromRow({ ticker, position, costBasis, fee, buys, holdings, exceptId = null }) {
  if (!Number.isFinite(position) || position <= 0) return { problem: 'IBKR Position: enter the shares IBKR shows.' };
  if (!Number.isFinite(costBasis) || costBasis <= 0) return { problem: 'IBKR Cost Basis: enter the dollars IBKR shows.' };
  const before = beforeOf(ticker, buys, holdings, exceptId);
  if (before.start > 0) return { problem: 'This fund has shares from before CapitalOS with no recorded cost. Use One order.' };
  const bought = Number((position - before.shares).toFixed(6));
  if (bought <= 0) return { problem: `IBKR\u2019s position is not above the ${shareText(before.shares)} ${ticker} shares already recorded.` };
  const feeCents = cents(Number.isFinite(fee) && fee > 0 ? fee : 0);
  const orderCents = cents(costBasis) - cents(before.cost);
  if (orderCents - feeCents <= 0) return { problem: `IBKR\u2019s cost basis is not above the ${usd(before.cost)} already recorded and the fee.` };
  return { shares: bought, price: storedPrice(bought, orderCents, feeCents), fee: feeCents / 100 };
}

/**
 * The price to store: 4 decimals, as IBKR quotes, or more when 4 would not give back the order's cost to the cent.
 * @param {number} count @param {number} orderCents @param {number} feeCents
 */
function storedPrice(count, orderCents, feeCents) {
  const exact = (orderCents - feeCents) / 100 / count;
  for (let d = 4; d <= 10; d++) {
    const p = Number(exact.toFixed(d));
    if (Math.round(count * p * 100 + feeCents) === orderCents) return p;
  }
  return exact;
}

/** A price as the owner reads it: two decimals, up to four when it has them. @param {number} n */
const priceText = (n) => usd(n, Math.min(4, Math.max(2, (String(n).split('.')[1] ?? '').length)));

/**
 * What IBKR's row should read once the purchase is recorded. The average is rounded half up from the cents, as IBKR
 * shows $49.30 for $295.77 over 6 shares (in binary, 49.295 rounds down).
 * @param {string} ticker @param {number} count @param {number} cost  fees included
 */
export function afterLine(ticker, count, cost) {
  return `${ticker} after this: ${shareText(count)} ${count === 1 ? 'share' : 'shares'}, average ${usd(Math.round(cents(cost) / count) / 100)}, cost ${usd(cost)}. IBKR\u2019s Position, Avg Price and Cost Basis should read the same.`;
}

/** @param {Order} o */
export const boughtLine = (o) => `Bought ${shareText(o.shares)} ${o.shares === 1 ? 'share' : 'shares'} at ${priceText(o.price)}, fee ${usd(o.fee)}`;

/**
 * A price far from the latest close is likely a typing slip: said, but not refused.
 * @param {number} price @param {number | null | undefined} close
 * @returns {string | null}
 */
export function farFromClose(price, close) {
  if (typeof close !== 'number' || !(close > 0) || !Number.isFinite(price)) return null;
  return Math.abs(price / close - 1) > MAX_OFF ? `${usd(price)} a share is far from the latest close of ${usd(close)}. Check both figures.` : null;
}
