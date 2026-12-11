/**
 * What to do now: the month's state, from the date in Muscat and the recorded purchases.
 *
 * @module engine/month
 * @import { Settings, Prefs, Buy, Holding, Temp, Action } from './types.js'
 */

/**
 * This month's plan is the first-purchase amount when nothing was owned before this month, otherwise the
 * monthly amount. Still to invest = plan − what was recorded this month (shares × price + fees). Done when
 * that is below the minimum order; part done when some is recorded and more is left; otherwise first in the
 * first month, due from the 1st to the 7th and late after that. Dip-bonus purchases don't count toward the
 * monthly plan.
 *
 * The market-wide extra (`extra_usd`) is 50% of the monthly amount in a dip and 100% in a deep dip.
 *
 * @param {Settings | null | undefined} settings
 * @param {Prefs | null | undefined} prefs
 * @param {Buy[]} buys
 * @param {Holding[]} holdings
 * @param {Temp[]} temp
 * @param {Date | number | string} now  the moment to evaluate at
 * @returns {Action[]}
 */
export function action(settings, prefs, buys, holdings, temp, now) {
  const s = settings || {};
  const pr = prefs || {};
  /** @type {Partial<Temp>} */
  const t = temp[0] || {};
  if (now == null) throw new TypeError('now is required: the engine never reads the clock');
  const at = new Date(now);
  if (Number.isNaN(at.getTime())) throw new TypeError('now is not a valid date');
  /** @param {Intl.DateTimeFormatOptions} o */
  const part = (o) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Muscat', ...o }).format(at));
  const y = part({ year: 'numeric' }), m = part({ month: 'numeric' }), d = part({ day: 'numeric' });
  /**
   * @param {number} yy
   * @param {number} mm
   * @param {number} dd
   * @param {Intl.DateTimeFormatOptions} o
   */
  const day = (yy, mm, dd, o) => new Date(Date.UTC(yy, mm - 1, dd)).toLocaleString('en-US', { timeZone: 'UTC', ...o });
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  /** @param {number} v */
  const pad = (v) => String(v).padStart(2, '0');
  const ym = y + '-' + pad(m);
  const valid = buys.filter((b) => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(b.date || '')));
  const thisMonth = valid.filter((b) => String(b.date).slice(0, 7) === ym && b.how !== 'bonus');
  const earlier = valid.filter((b) => String(b.date).slice(0, 7) < ym);
  const startShares = holdings.reduce((a, h) => a + (Number(h.shares) || 0), 0);
  const firstMonth = earlier.length === 0 && startShares === 0;
  const monthly_usd = Number(pr.monthly_usd) > 0 ? Number(pr.monthly_usd) : Number(s.monthly_usd) || 0;
  const plan_usd = firstMonth ? Number(s.first_buy_usd) || 0 : monthly_usd;
  const spent_usd = thisMonth.reduce((a, b) => a + (Number(b.shares) || 0) * (Number(b.price) || 0) + (Number(b.fee) || 0), 0);
  const left_usd = Math.max(0, plan_usd - spent_usd);
  const state = thisMonth.length
    ? (left_usd < (Number(s.min_order_usd) || 250) ? 'done' : 'partial')
    : firstMonth ? 'first' : d <= 7 ? 'due' : 'late';
  const amount_usd = state === 'done' ? monthly_usd : left_usd;
  const extra_usd = t.state === 'deep' ? monthly_usd : t.state === 'dip' ? Math.round(monthly_usd * 0.5) : 0;
  const bonus_used = valid.some((b) => String(b.date).slice(0, 7) === ym && b.how === 'bonus');
  const dates = valid.map((b) => String(b.date)).sort();
  const last = dates.length ? dates[dates.length - 1] : null;
  const ld = last ? last.split('-').map(Number) : null;
  return [{
    state, market: t.state ?? null, bonus_used, plan_usd, spent_usd, amount_usd, extra_usd, monthly_usd, ym,
    fee_usd: Number(s.fee_per_order_usd) || 0,
    today: day(y, m, d, { weekday: 'long', month: 'long', day: 'numeric' }),
    today_iso: y + '-' + pad(m) + '-' + pad(d),
    window_end: day(y, m, 7, { weekday: 'long', month: 'long', day: 'numeric' }),
    next_window: day(ny, nm, 1, { month: 'long' }) + ' 1–7',
    last_buy: ld ? day(ld[0], ld[1], ld[2], { month: 'long', day: 'numeric', year: 'numeric' }) : null,
  }];
}
