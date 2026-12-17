// What the morning run sends: which messages, how they are delivered, what is remembered afterwards, and the log
// of every alert sent or that would be sent. Made-up funds and amounts; nothing here reaches a network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planMorning, deliver, nextAlerts, nextPush, logEntries, reconcile } from '../alerts.js';
import { problems } from '../schema.js';

const URL = 'https://example.test/app/';
const HOLIDAYS = /** @type {string[]} */ ([]);
const NOW = '2027-03-03T02:41:10.000Z';

/** @param {string} ticker @param {Partial<import('../../engine/types.js').Dip>} [over] @returns {import('../../engine/types.js').Dip} */
const dip = (ticker, over = {}) => ({
  ticker, label: 'Label ' + ticker, sleeve: 'Theme', level: 1, level_name: 'Good price', month: -13, quarter: -5,
  t1: 12, t2: 20, t3: 30, weight: 4, target: 10, status: 'Needs more', limit: 20, range_low: 250, range_high: 500,
  shares_low: 12, shares: 25, monthly: 1000, base_low: 250, base_high: 500, cap_usd: 5000, capped: false, no_extra: false,
  on_orders: false, set_by: '1m', set_drop: 13, ...over,
});

/** A made-up engine result holding what the morning messages read. @param {import('../../engine/types.js').Dip[]} dips @param {{ state?: string, today?: string }} [o] */
const result = (dips, { state = 'due', today = '2027-03-03' } = {}) => /** @type {import('../../engine/types.js').Result} */ (/** @type {any} */ ({
  rules_version: '2026-12-11',
  action: [{ ym: today.slice(0, 7), today_iso: today, state, amount_usd: 800, plan_usd: 800 }],
  buy_plan: [{ ticker: 'DEMA' }, { ticker: 'DEMB' }],
  temp: [{ spx_off_high: -3, state: 'normal' }],
  dips,
}));

/** @param {Parameters<typeof planMorning>[0]['result']} r @param {Partial<Parameters<typeof planMorning>[0]>} [o] */
const plan = (r, o = {}) => planMorning({ result: r, blocked: new Set(), alerts: null, appUrl: URL, holidays: HOLIDAYS, ...o });

const SUB = { endpoint: 'https://push.example.test/send/abc', keys: { p256dh: 'BPublic', auth: 'AuthSecret' } };
const VAPID = { subject: 'mailto:owner@example.test', publicKey: 'BPublicMadeUp', privateKey: 'PrivateMadeUp' };

/** A sender that answers with the given statuses in turn and remembers what it was asked to send. */
function sender(/** @type {number[]} */ ...statuses) {
  /** @type {Array<{ subscription: any, text: string }>} */
  const calls = [];
  const send = async (/** @type {any} */ subscription, /** @type {string} */ text) => {
    calls.push({ subscription, text });
    const status = statuses[Math.min(calls.length - 1, statuses.length - 1)];
    return { ok: status >= 200 && status < 300, gone: status === 404 || status === 410, status };
  };
  return { send, calls };
}

test('plan: a new dip and a buy day give two messages, the dip first, each with its own state patch', () => {
  const messages = plan(result([dip('DEMA', { level: 2, set_by: '3m', set_drop: 31.44 })]));
  assert.deepEqual(messages.map((m) => [m.kind, m.title, m.tag]), [['dip', 'DEMA dipped 31% in 3 months', 'dip'], ['reminder', 'Buy day: 2 orders, $800', 'reminder']]);
  assert.equal(messages[0].body, 'A very good price. Optional extra buy: 12 to 25 shares at $20.00 or less, spare cash only.');
  assert.match(messages[0].full, /^DEMA dipped 31% in 3 months\. A very good price\./);
  // a dip alert's tap opens Dips; the reminder's opens the app, and says the session on Muscat's clock (3 March: winter)
  assert.deepEqual(messages.map((m) => m.opens ?? null), ['#dip-alert', null]);
  assert.equal(messages[1].body, 'Place them in IBKR between 18:30 and 20:15 today. The order tickets are in the app.');
  assert.deepEqual(messages[0].patch, { month: '2027-03', levels: { DEMA: 2 }, market: null, engineVersion: '2026-12-11' });
  assert.deepEqual(messages[1].patch, { reminded: '2027-03-03' });
  assert.deepEqual(messages[0].funds.map((f) => f.ticker), ['DEMA']);
  assert.equal(messages[1].planned, 800);
});

test('plan: a fund the cross-check, a stale price or a held price blocks is never named, and the next one is', () => {
  const dips = [dip('DEMA', { level: 3 }), dip('DEMB', { level: 2 }), dip('DEMC')];
  const some = plan(result(dips, { state: 'done' }), { blocked: new Set(['DEMA']) });
  assert.deepEqual(some.flatMap((m) => m.funds.map((f) => f.ticker)), ['DEMB', 'DEMC']);
  assert.deepEqual(plan(result(dips, { state: 'done' }), { blocked: new Set(['DEMA', 'DEMB', 'DEMC']) }), []);
  // the state records only the funds that were named
  assert.deepEqual(some[0].patch.levels, { DEMB: 2, DEMC: 1 });
});

test('plan: a fund already alerted this month is not named again, and the reminder goes once a day', () => {
  const alerts = { month: '2027-03', levels: { DEMA: 1 }, market: null, engineVersion: '2026-12-11', reminded: '2027-03-03' };
  assert.deepEqual(plan(result([dip('DEMA')]), { alerts }), []);
  const next = plan(result([dip('DEMA', { level: 2 })], { today: '2027-03-04' }), { alerts });
  assert.deepEqual(next.map((m) => m.kind), ['dip', 'reminder']);
});

test('plan: nothing new and no buy day means nothing to send', () => {
  assert.deepEqual(plan(result([], { state: 'done' })), []);
  assert.deepEqual(plan(result([dip('DEMA', { no_extra: true })], { state: 'late', today: '2027-03-09' })), []);
});

test('deliver in log mode sends nothing, whatever the keys, and counts every message as used', async () => {
  const messages = plan(result([dip('DEMA')]));
  const s = sender(201);
  const out = await deliver(messages, { mode: 'log', subscription: SUB, vapid: VAPID, appUrl: URL, now: Date.parse(NOW), send: s.send });
  assert.deepEqual(out.map((o) => [o.message.kind, o.status, o.consumed]), [['dip', 'would-send', true], ['reminder', 'would-send', true]]);
  assert.equal(s.calls.length, 0);
});

test('deliver in send mode: each message goes out as a declarative payload that opens the app', async () => {
  const messages = plan(result([dip('DEMA')]));
  const s = sender(201);
  const out = await deliver(messages, { mode: 'send', subscription: SUB, vapid: VAPID, appUrl: URL, now: Date.parse(NOW), send: s.send });
  assert.deepEqual(out.map((o) => [o.message.kind, o.status, o.consumed]), [['dip', 'sent', true], ['reminder', 'sent', true]]);
  assert.equal(s.calls.length, 2);
  const first = JSON.parse(s.calls[0].text);
  assert.equal(first.web_push, 8030);
  assert.deepEqual(first.notification, { title: messages[0].title, body: messages[0].body, navigate: `${URL}#dip-alert`, tag: 'dip' });
  assert.deepEqual(JSON.parse(s.calls[1].text).notification, { title: messages[1].title, body: messages[1].body, navigate: URL, tag: 'reminder' });
  assert.equal(s.calls[0].subscription, SUB);
});

test('deliver: a subscription that has ended (404 or 410) stops the sending and is reported', async () => {
  const messages = plan(result([dip('DEMA')]));
  const s = sender(410, 201);
  const out = await deliver(messages, { mode: 'send', subscription: SUB, vapid: VAPID, appUrl: URL, now: Date.parse(NOW), send: s.send });
  assert.deepEqual(out.map((o) => [o.status, o.consumed, o.gone ?? null]), [['failed', false, 410], ['failed', false, 410]]);
  assert.equal(s.calls.length, 1, 'the second message went to a subscription that had just ended');
});

test('deliver: a message the push service refuses is not used up, and the next one still goes', async () => {
  const messages = plan(result([dip('DEMA')]));
  const s = sender(503, 201);
  const out = await deliver(messages, { mode: 'send', subscription: SUB, vapid: VAPID, appUrl: URL, now: Date.parse(NOW), send: s.send });
  assert.deepEqual(out.map((o) => [o.status, o.consumed]), [['failed', false], ['sent', true]]);
  assert.equal(out[0].gone, undefined);
});

test('deliver: with no subscription or no keys, a message is logged as one that would be sent and is not used up', async () => {
  const messages = plan(result([dip('DEMA')]));
  const s = sender(201);
  for (const o of [{ subscription: null, vapid: VAPID }, { subscription: SUB, vapid: null }]) {
    const out = await deliver(messages, { mode: 'send', ...o, appUrl: URL, now: Date.parse(NOW), send: s.send });
    assert.deepEqual(out.map((x) => [x.status, x.consumed]), [['would-send', false], ['would-send', false]]);
  }
  assert.equal(s.calls.length, 0);
});

test('next state: only the messages that were used up change what is remembered, and the rest of the file is kept', async () => {
  const messages = plan(result([dip('DEMA')]));
  const prev = { month: '2027-02', levels: { DEMX: 3 }, market: /** @type {'dip' | null} */ ('dip'), engineVersion: '2026-11-01', push: { gone: '2027-02-01T00:00:00Z' } };
  const both = await deliver(messages, { mode: 'log', subscription: null, vapid: null, appUrl: URL, now: 0 });
  assert.deepEqual(nextAlerts(prev, both), { month: '2027-03', levels: { DEMA: 1 }, market: null, engineVersion: '2026-12-11', reminded: '2027-03-03', push: { gone: '2027-02-01T00:00:00Z' } });
  const s = sender(503, 201);
  const reminderOnly = await deliver(messages, { mode: 'send', subscription: SUB, vapid: VAPID, appUrl: URL, now: 0, send: s.send });
  assert.deepEqual(nextAlerts(prev, reminderOnly), { ...prev, reminded: '2027-03-03' });
  const none = await deliver(messages, { mode: 'send', subscription: null, vapid: null, appUrl: URL, now: 0 });
  assert.equal(nextAlerts(prev, none), null, 'nothing changed, so the file is not rewritten');
  assert.equal(nextAlerts(null, none), null);
  assert.deepEqual(nextAlerts(null, both)?.levels, { DEMA: 1 });
});

test('an ended subscription is removed from push.json and flagged in alerts.json for the app to show', async () => {
  const messages = plan(result([dip('DEMA')]));
  const out = await deliver(messages, { mode: 'send', subscription: SUB, vapid: VAPID, appUrl: URL, now: 0, send: sender(410).send });
  const file = { subscription: SUB, savedAt: '2027-02-20T08:00:00.000Z', tokenExpiresOn: '2027-05-01' };
  assert.deepEqual(nextPush(file, out, NOW), { subscription: null, savedAt: '2027-02-20T08:00:00.000Z', tokenExpiresOn: '2027-05-01' });
  assert.deepEqual(nextAlerts(null, out, NOW), { push: { gone: NOW, code: 410 } });
  // a live subscription is left alone
  const ok = await deliver(messages, { mode: 'send', subscription: SUB, vapid: VAPID, appUrl: URL, now: 0, send: sender(201).send });
  assert.equal(nextPush(file, ok, NOW), null);
});

test('a new subscription made after the flag clears the flag', () => {
  const flagged = { month: '2027-03', levels: {}, market: null, push: { gone: '2027-03-01T02:41:00.000Z', code: 410 } };
  const sub = { subscription: SUB, savedAt: '2027-03-02T09:00:00.000Z' };
  assert.deepEqual(reconcile(flagged, sub), { month: '2027-03', levels: {}, market: null });
  // still no subscription, or one older than the flag: the flag stays
  assert.deepEqual(reconcile(flagged, { subscription: null, savedAt: '2027-03-02T09:00:00.000Z' }), flagged);
  assert.deepEqual(reconcile(flagged, { subscription: SUB, savedAt: '2027-02-20T09:00:00.000Z' }), flagged);
  assert.deepEqual(reconcile(null, sub), null);
  const plain = { month: '2027-03', levels: {}, market: null };
  assert.equal(reconcile(plain, sub), plain);
});

test('the log: one entry for each message, with the date, the funds, their levels and amounts, and what happened', async () => {
  const r = result([dip('DEMA', { level: 2, set_by: '3m', set_drop: 31.44, range_low: 166, range_high: 166, shares_low: 18, shares: 18, limit: 9.03 })]);
  const messages = plan(r);
  const out = await deliver(messages, { mode: 'log', subscription: null, vapid: null, appUrl: URL, now: 0 });
  const entries = logEntries(out, { result: r, now: NOW });
  assert.deepEqual(entries[0], {
    date: '2027-03-03', at: NOW, kind: 'dip', mode: 'would-send', engineVersion: '2026-12-11', month: '2027-03',
    funds: [{ ticker: 'DEMA', level: 2, setBy: '3m', drop: 31.4, low: 166, high: 166, sharesLow: 18, shares: 18, limit: 9.03 }],
    market: null, text: `${messages[0].title}\n${messages[0].body}`,
  });
  assert.equal(entries[0].text, 'DEMA dipped 31% in 3 months\nA very good price. Optional extra buy: 18 shares at $9.03 or less, spare cash only.', 'the log keeps what the phone showed');
  assert.deepEqual([entries[1].kind, entries[1].funds, entries[1].planned], ['reminder', [], 800]);
  assert.deepEqual(problems('alert-log', entries), []);
  // a failed send is logged as failed, and a sent one as sent
  const failed = await deliver(messages, { mode: 'send', subscription: SUB, vapid: VAPID, appUrl: URL, now: 0, send: sender(503, 201).send });
  assert.deepEqual(logEntries(failed, { result: r, now: NOW }).map((e) => e.mode), ['failed', 'sent']);
});

// ---- funds that qualified but were not named: the boundary cases the parallel run traces differences to ----

test('plan: every fund that qualified and was not named says why, in the order the engine lists them', () => {
  const dips = [dip('DEMA', { level: 3 }), dip('DEMB', { level: 2 }), dip('DEMC', { level: 2 }), dip('DEMD', { no_extra: true }), dip('DEME'), dip('DEMF')];
  const alerts = { month: '2027-03', levels: { DEME: 1 }, market: null, engineVersion: '2026-12-11' };
  const [message] = plan(result(dips, { state: 'done' }), { blocked: new Set(['DEMA']), alerts });
  assert.deepEqual(message.funds.map((f) => f.ticker), ['DEMB', 'DEMC']);
  assert.deepEqual(message.heldBack, [
    { ticker: 'DEMA', level: 3, why: 'price stopped' },
    { ticker: 'DEMD', level: 1, why: 'no extra' },
    { ticker: 'DEME', level: 1, why: 'already alerted' },
    { ticker: 'DEMF', level: 1, why: 'two-fund limit' },
  ]);
});

test('plan: a month with nothing held back says so with an empty list, and a reminder carries none', () => {
  const [dipMessage, reminder] = plan(result([dip('DEMA')]));
  assert.deepEqual(dipMessage.heldBack, []);
  assert.equal(reminder.heldBack, undefined);
});

test('the log carries the held-back funds of a dip alert, and only when there are some', async () => {
  const r = result([dip('DEMA', { level: 2 }), dip('DEMB'), dip('DEMC'), dip('DEMD')], { state: 'done' });
  const out = await deliver(plan(r), { mode: 'log', subscription: null, vapid: null, appUrl: URL, now: 0 });
  const [entry] = logEntries(out, { result: r, now: NOW });
  assert.deepEqual(entry.heldBack, [{ ticker: 'DEMC', level: 1, why: 'two-fund limit' }, { ticker: 'DEMD', level: 1, why: 'two-fund limit' }]);
  assert.deepEqual(problems('alert-log', [entry]), []);
  const clean = result([dip('DEMA')], { state: 'done' });
  const [none] = logEntries(await deliver(plan(clean), { mode: 'log', subscription: null, vapid: null, appUrl: URL, now: 0 }), { result: clean, now: NOW });
  assert.equal('heldBack' in none, false);
});
