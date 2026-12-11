/**
 * Your orders: how this month's money is split across funds, and the totals.
 *
 * @module engine/orders
 * @import { Position, Buy, Settings, Action, Params, Order, OrderTotal } from './types.js'
 */

/**
 * For this month's plan (or a typed amount): keep a small cushion, then send the money to the funds furthest
 * below target (target × (portfolio + new money) − current value), in as few orders as keep each at or above
 * the minimum order, rounded down to whole shares; spare cash then buys extra whole shares in gap order.
 * Worked out on the holdings at the start of the month, leaving out funds already recorded this month, so the
 * list stays put as orders fill. The limit price is the latest price, rounded to the cent.
 *
 * @param {Position[]} positions
 * @param {Buy[]} buys
 * @param {Settings | null | undefined} settings
 * @param {Action[]} action
 * @param {Params | null | undefined} params
 * @returns {Order[]}
 */
export function buyPlan(positions, buys, settings, action, params) {
  const s = settings || {};
  /** @type {Partial<Action>} */
  const a = action[0] || {};
  const typed = Number((params || {}).amt);
  /** @type {Record<string, number>} */
  const less = {};
  if (!(typed > 0)) {
    for (const b of buys) {
      if (String(b.date || '').slice(0, 7) === a.ym && b.how !== 'bonus') less[b.ticker] = (less[b.ticker] || 0) + (Number(b.shares) || 0);
    }
  }
  const base = positions.map((r) => ({ ...r, value: r.price != null ? Math.max(0, r.shares - (less[r.ticker] || 0)) * r.price : 0 }));
  const C = typed > 0 ? typed : Number(a.plan_usd) || 0;
  const minOrder = Number(s.min_order_usd) || 250, fee = Number(s.fee_per_order_usd) || 0, buf = (Number(s.buffer_pct) || 0) / 100;
  const usable = C * (1 - buf);
  const V = base.reduce((t, r) => t + r.value, 0);
  const cands = base
    .filter((r) => /** @type {number} */ (r.price) > 0)
    .map((r) => ({ r, price: /** @type {number} */ (r.price), gap: r.target / 100 * (V + C) - r.value }))
    .filter((c) => c.gap > 0)
    .sort((x, y) => y.gap - x.gap);
  /** @type {{ c: typeof cands[number], usd: number }[]} */
  let chosen = [];
  for (let k = Math.min(cands.length, Math.max(1, Math.floor(C / minOrder))); k >= 1; k--) {
    const top = cands.slice(0, k), budget = usable - fee * k, g = top.reduce((t, c) => t + c.gap, 0);
    const alloc = top.map((c) => ({ c, usd: budget * c.gap / g }));
    if (alloc.every((x) => x.usd >= Math.max(minOrder, x.c.price)) || k === 1) { chosen = alloc; break; }
  }
  const picks = chosen.map((x) => ({ r: x.c.r, price: x.c.price, sh: Math.max(0, Math.floor(x.usd / x.c.price)) }));
  let cash = usable - fee * picks.length - picks.reduce((t, b) => t + b.sh * b.price, 0);
  let more = true;
  while (more) {
    more = false;
    for (const b of picks) {
      if (b.price <= cash) { b.sh += 1; cash -= b.price; more = true; }
    }
  }
  return picks.filter((b) => b.sh > 0 && !less[b.r.ticker]).map((b) => {
    const limit = Math.round(b.price * 100) / 100;
    return { ticker: b.r.ticker, label: b.r.label, shares: b.sh, price: b.price, limit, cost: b.sh * limit };
  });
}

/**
 * The amount, what the orders cost at their limit prices, estimated fees (fee per order × orders) and what
 * stays in the account.
 *
 * @param {Order[]} buy_plan
 * @param {Settings | null | undefined} settings
 * @param {Action[]} action
 * @param {Params | null | undefined} params
 * @returns {OrderTotal[]}
 */
export function orderTotal(buy_plan, settings, action, params) {
  const s = settings || {};
  /** @type {Partial<Action>} */
  const a = action[0] || {};
  const typed = Number((params || {}).amt);
  const amount = typed > 0 ? typed : Number(a.amount_usd) || 0;
  const spend = buy_plan.reduce((t, r) => t + r.cost, 0);
  const fees = buy_plan.length * (Number(s.fee_per_order_usd) || 0);
  return [{ amount, spend, fees, left: Math.max(0, amount - spend - fees), orders: buy_plan.length }];
}
