/**
 * What the morning run sends. It plans the messages from one engine result (the dip alert, then the buy-day
 * reminder), delivers them in one of two modes, and works out what is remembered afterwards: the alert state,
 * the push subscription and the log of every alert sent or that would be sent.
 *
 * Modes: `log` sends nothing and counts every message as used, as if it had gone out (the dry run). `send`
 * sends for real; a message that does not reach the phone is not used up, so the next run tries it again.
 *
 * @module job/alerts
 * @import { Result, Dip } from '../engine/types.js'
 * @import { AlertState } from '../engine/alert-text.js'
 * @import { Subscription, Vapid } from './webpush.js'
 */
import { buildAlert, buildReminder, TITLE } from '../engine/index.js';
import { declarativePayload, sendPush } from './webpush.js';
import { muscatSession } from './calendar.js';

/** Added to the app's address, a dip alert's tap opens Dips (the app reads it once, on opening). */
export const DIP_TAP = '#dip-alert';

/**
 * The stored alert state, as `data/alerts.json` holds it: the engine's fields, and the job's own flag for a
 * subscription that ended.
 * @typedef {AlertState & { weekly?: string, push?: { gone: string, code?: number } }} AlertsFile
 */

/**
 * @typedef {object} Message
 * @property {'dip' | 'reminder' | 'weekly'} kind
 * @property {string} title
 * @property {string} body        the notification text
 * @property {string} full        the full text, for the log and the app
 * @property {string} tag         one notification of each kind stays on the phone: a newer one replaces it
 * @property {Partial<AlertsFile>} patch  what the alert state takes on when this message is used up
 * @property {Dip[]} funds        the funds named
 * @property {'dip' | 'deep' | null} market
 * @property {number | null} planned  the planned total of a reminder
 * @property {HeldBack[]} [heldBack]  funds in a dip that the alert did not name, with the reason (dip alerts only)
 * @property {string} [opens]    what a tap opens within the app, added to its address: '#dip-alert' opens Dips
 */

/**
 * @typedef {object} HeldBack
 * @property {string} ticker
 * @property {number} level
 * @property {'price stopped' | 'no extra' | 'already alerted' | 'two-fund limit'} why
 */

/**
 * @typedef {object} Outcome
 * @property {Message} message
 * @property {'sent' | 'would-send' | 'failed'} status
 * @property {boolean} consumed   the message counts as done: it is not sent again
 * @property {number} [gone]      the status (404 or 410) that said the subscription has ended
 * @property {number} [http]      the status of a refused message, 0 when the service did not answer
 */

/**
 * What a job does about alerts, checked before the first request so a wrong setting costs nothing.
 * @param {Record<string, string | undefined>} env
 * @returns {'off' | 'log' | 'send'}
 */
export function alertMode(env) {
  const mode = env.ALERTS || 'off';
  if (mode !== 'off' && mode !== 'log' && mode !== 'send') throw new Error('ALERTS must be off, log or send');
  if (mode !== 'off' && !String(env.APP_URL).startsWith('https://')) throw new Error("APP_URL must be the app's https address when ALERTS is on, so a tap on a notification opens the app");
  return mode;
}

/**
 * @param {object} o
 * @param {Result} o.result
 * @param {Set<string>} o.blocked  funds with a stale, held or cross-checked price: never named
 * @param {AlertsFile | null} o.alerts
 * @param {string} o.appUrl
 * @param {string[]} o.holidays
 * @returns {Message[]}
 */
export function planMorning({ result, blocked, alerts, appUrl, holidays }) {
  /** @type {Message[]} */
  const messages = [];
  const dips = buildAlert({ ...result, dips: result.dips.filter((d) => !blocked.has(d.ticker)) }, { state: alerts, appUrl });
  if (dips.send && dips.short && dips.full && dips.state) {
    const { month, levels, market, engineVersion } = dips.state;
    const named = new Set(dips.funds.map((f) => f.ticker));
    const seen = alerts && alerts.month === result.action[0].ym ? alerts.levels ?? {} : {};
    /** @type {HeldBack[]} */
    const heldBack = result.dips.filter((d) => !named.has(d.ticker)).map((d) => ({
      ticker: d.ticker, level: d.level,
      why: blocked.has(d.ticker) ? 'price stopped' : d.no_extra ? 'no extra' : d.level <= (Number(seen[d.ticker]) || 0) ? 'already alerted' : 'two-fund limit',
    }));
    messages.push({
      kind: 'dip', title: dips.short.title, body: dips.short.body, full: dips.full, tag: 'dip', opens: DIP_TAP,
      patch: { month, levels, market, engineVersion }, funds: dips.funds, market: dips.market, planned: null, heldBack,
    });
  }
  const reminder = buildReminder(result, { state: alerts, appUrl, holidays, session: muscatSession(result.action[0].today_iso) });
  if (reminder.send && reminder.short && reminder.full && reminder.state?.reminded) {
    messages.push({
      kind: 'reminder', title: reminder.short.title, body: reminder.short.body, full: reminder.full, tag: 'reminder',
      patch: { reminded: reminder.state.reminded }, funds: [], market: null, planned: Math.round(result.action[0].amount_usd),
    });
  }
  return messages;
}

/**
 * @param {Message[]} messages
 * @param {object} o
 * @param {'log' | 'send'} o.mode
 * @param {Subscription | null} o.subscription
 * @param {Vapid | null} o.vapid
 * @param {string} o.appUrl      where a tap on the notification goes
 * @param {number} o.now         milliseconds
 * @param {typeof sendPush} [o.send]  the sender; a test passes its own
 * @returns {Promise<Outcome[]>}
 */
export async function deliver(messages, { mode, subscription, vapid, appUrl, now, send = sendPush }) {
  if (mode === 'log') return messages.map((message) => ({ message, status: 'would-send', consumed: true }));
  if (!subscription || !vapid) return messages.map((message) => ({ message, status: 'would-send', consumed: false }));
  /** @type {Outcome[]} */
  const out = [];
  /** @type {number | undefined} */
  let gone;
  for (const message of messages) {
    if (gone !== undefined) { out.push({ message, status: 'failed', consumed: false, gone }); continue; }
    const text = declarativePayload({ title: message.title || TITLE, body: message.body, navigate: appUrl + (message.opens ?? ''), tag: message.tag });
    const answer = await send(subscription, text, { vapid, now });
    if (answer.gone) gone = answer.status;
    out.push(answer.ok ? { message, status: 'sent', consumed: true } : { message, status: 'failed', consumed: false, http: answer.status, ...(answer.gone ? { gone: answer.status } : {}) });
  }
  return out;
}

/**
 * The alert state to store, or null when nothing changed and the file is left as it is.
 * @param {AlertsFile | null} prev
 * @param {Outcome[]} outcomes
 * @param {string} [now]  ISO; stamps the flag for an ended subscription
 * @returns {AlertsFile | null}
 */
export function nextAlerts(prev, outcomes, now = '') {
  const used = outcomes.filter((o) => o.consumed);
  const gone = outcomes.find((o) => o.gone !== undefined)?.gone;
  if (!used.length && gone === undefined) return null;
  /** @type {AlertsFile} */
  let state = { ...prev };
  for (const o of used) state = { ...state, ...o.message.patch };
  if (gone !== undefined) state = { ...state, push: { gone: now, code: gone } };
  return state;
}

/**
 * The push file after a delivery: the subscription is removed when the push service said it has ended.
 * @param {{ subscription: Subscription | null, savedAt: string, tokenExpiresOn?: string | null } | null} file
 * @param {Outcome[]} outcomes
 * @param {string} _now
 * @returns {{ subscription: null, savedAt: string, tokenExpiresOn?: string | null } | null} null when nothing is to be written
 */
export function nextPush(file, outcomes, _now) {
  if (!file?.subscription || !outcomes.some((o) => o.gone !== undefined)) return null;
  return { ...file, subscription: null };
}

/**
 * A subscription made after the flag was set means the owner turned alerts on again: the flag goes.
 * @param {AlertsFile | null} alerts
 * @param {{ subscription: unknown, savedAt: string } | null} file
 * @returns {AlertsFile | null}
 */
export function reconcile(alerts, file) {
  if (!alerts?.push || !file?.subscription || !(Date.parse(file.savedAt) > Date.parse(alerts.push.gone))) return alerts;
  const { push: _flag, ...rest } = alerts;
  return rest;
}

/**
 * One log entry for each message: what was sent, or would be, and what became of it.
 * @param {Outcome[]} outcomes
 * @param {{ result: Result, now: string }} o
 */
export function logEntries(outcomes, { result, now }) {
  const a = result.action[0];
  return outcomes.map(({ message: m, status }) => ({
    date: a.today_iso, at: now, kind: m.kind, mode: status, engineVersion: result.rules_version, month: a.ym,
    funds: m.funds.map((f) => ({
      ticker: f.ticker, level: f.level, setBy: f.set_by, drop: Number(f.set_drop.toFixed(1)), low: f.range_low, high: f.range_high,
      sharesLow: f.shares_low, shares: f.shares, limit: f.limit,
    })),
    market: m.market, ...(m.planned != null ? { planned: m.planned } : {}), ...(m.heldBack?.length ? { heldBack: m.heldBack } : {}), text: `${m.title}\n${m.body}`,
  }));
}
