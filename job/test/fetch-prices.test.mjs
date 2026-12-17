// The fetch run end to end on the mock provider and made-up funds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchPrices, alertBlocked, lastIndexDay } from '../fetch-prices.js';
import { problems } from '../schema.js';
import { run, market, withClose, PLAN, series } from './helpers.mjs';

// Wednesday, March 3, 2027 at 21:10 London, and the next evenings.
const WED = '2027-03-03T21:10:00Z', THU = '2027-03-04T21:10:00Z';
/** @param {{ prices: import('../fetch-prices.js').Prices }} r @param {string} t */
const last = (r, t) => r.prices.funds[t].at(-1);

test('backfill: one year for every symbol, valid files, and whole bars whose closes equal the prices', async () => {
  const r = await run({ now: WED, bars: market('2027-03-03') });
  assert.deepEqual(r.calls, ['currency DEMA', 'currency DEMB', 'currency DEMC', 'daily SPX', 'daily DEMA', 'daily DEMB', 'daily DEMC']);
  assert.equal(r.crossCalls.length, 3);
  assert.deepEqual(problems('prices', r.prices), []);
  assert.deepEqual(Object.keys(r.bars).sort(), ['DEMA', 'DEMB', 'DEMC', 'SPX']);
  for (const [symbol, rows] of Object.entries(r.bars)) {
    assert.deepEqual(problems('bars', rows), []);
    const stored = symbol === 'SPX' ? r.prices.spx.series : r.prices.funds[symbol];
    assert.deepEqual(rows.map((b) => [b[0], b[4]]), stored.map((p) => [p[0], p[2]]));
    assert.equal(rows[0][0], '2026-03-03', 'one year back');
  }
  assert.equal(r.prices.asOf, '2027-03-03');
  assert.deepEqual(r.state.stale, []);
  assert.deepEqual(r.state.held, []);
  assert.deepEqual(r.state.review, []);
  assert.deepEqual(r.state.callsUsed, { date: '2027-03-03', eodhd: 7, alphavantage: 3 });
  assert.equal(r.failedAll, false);
});

test('a repeat run costs nothing and changes nothing', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const again = await run({ now: '2027-03-03T22:00:00Z', bars: market('2027-03-03'), last: first });
  assert.deepEqual([again.calls, again.crossCalls], [[], []]);
  assert.deepEqual(again.prices, first.prices);
  assert.deepEqual(again.bars, first.bars);
  assert.deepEqual(again.state.callsUsed, first.state.callsUsed);
});

test('the next day asks once per symbol, and a repeat of the same days adds no bar rows', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const next = await run({ now: THU, bars: market('2027-03-04'), last: first });
  assert.deepEqual(next.calls, ['daily SPX', 'daily DEMA', 'daily DEMB', 'daily DEMC']);
  assert.equal(next.bars.DEMA.length, first.bars.DEMA.length + 1);
  assert.equal(last(next, 'DEMA')?.[0], '2027-03-04');
  assert.equal(next.state.callsUsed.date, '2027-03-04');
  assert.equal(next.state.callsUsed.eodhd, 4);
});

test('a London holiday: no fund is missing, so only the index\'s last final day is asked, once', async () => {
  const first = await run({ now: '2027-03-25T21:10:00Z', bars: market('2027-03-25') });
  // Good Friday: Thursday's funds are in; the index's Thursday was not final at the night run, so it is asked now.
  const friday = await run({ now: '2027-03-26T21:10:00Z', bars: market('2027-03-25'), last: first });
  assert.deepEqual([friday.calls, friday.crossCalls, friday.state.stale], [['daily SPX'], [], []]);
  assert.equal(friday.prices.spx.series.at(-1)?.[0], '2027-03-25');
  // Easter Monday: nothing is missing, so nothing is asked.
  const monday = await run({ now: '2027-03-29T20:10:00Z', bars: market('2027-03-25'), last: friday });
  assert.deepEqual([monday.calls, monday.crossCalls, monday.state.stale], [[], [], []]);
});

test('month end: the morning of the first fetches the last close of the month before', async () => {
  const first = await run({ now: '2027-04-29T20:10:00Z', bars: market('2027-04-29') });
  const r = await run({ now: '2027-05-01T02:40:00Z', bars: market('2027-04-30'), last: first });
  assert.equal(last(r, 'DEMB')?.[0], '2027-04-30');
  assert.equal(r.prices.asOf, '2027-04-30');
});

test('a late start fetches the close it was meant for', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const r = await run({ now: '2027-03-05T03:00:00Z', bars: market('2027-03-05'), last: first });
  assert.equal(last(r, 'DEMA')?.[0], '2027-03-04', 'not the day still to close');
});

test('a failed fund keeps its last value and is stale; the others update', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const r = await run({ now: THU, bars: market('2027-03-04'), last: first, fail: ['DEMB'] });
  assert.deepEqual(r.prices.funds.DEMB, first.prices.funds.DEMB);
  assert.deepEqual(r.state.stale, ['DEMB']);
  assert.deepEqual(r.state.providers.eodhd.failed, ['DEMB']);
  assert.ok(alertBlocked(r.state).has('DEMB'));
  assert.equal(r.failedAll, false);
});

test('when every request fails the run says so', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const r = await run({ now: THU, bars: market('2027-03-04'), last: first, fail: ['SPX', 'DEMA', 'DEMB', 'DEMC'] });
  assert.equal(r.failedAll, true);
  assert.deepEqual(r.state.stale, ['DEMA', 'DEMB', 'DEMC', 'SPX']);
});

test('a fund the source has no new day for is stale', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const bars = { ...market('2027-03-04'), DEMC: market('2027-03-03').DEMC };
  const r = await run({ now: THU, bars, last: first });
  assert.deepEqual(r.state.stale, ['DEMC']);
});

test('a fund that is not in USD is not fetched, keeps its last value and is stale', async () => {
  const r = await run({ now: WED, bars: market('2027-03-03'), currencies: { DEMB: 'GBP' } });
  assert.ok(!r.calls.includes('daily DEMB'));
  assert.equal(r.prices.funds.DEMB, undefined);
  assert.deepEqual(r.state.stale, ['DEMB']);
  assert.equal(r.state.providers.eodhd.currency.DEMB.currency, 'GBP');
});

test('currencies are checked again after a week, three funds a run at most, and only when closes are fetched', async () => {
  const plan = ['DEMA', 'DEMB', 'DEMC', 'DEMD', 'DEME'].map((ticker) => ({ ticker, sleeve: 'Core', target: 20 }));
  const all = market('2027-03-11');
  const bars = { ...all, DEMD: all.DEMA, DEME: all.DEMA };
  const upTo = (/** @type {string} */ d) => Object.fromEntries(Object.entries(bars).map(([k, v]) => [k, v.filter((b) => b.date <= d)]));
  const first = await run({ now: WED, bars: upTo('2027-03-03'), plan });
  const next = await run({ now: THU, bars: upTo('2027-03-04'), last: first, plan });
  assert.deepEqual(next.calls.filter((c) => c.startsWith('currency')), [], 'not yet a week');
  const week = await run({ now: '2027-03-10T21:10:00Z', bars: upTo('2027-03-10'), last: next, plan });
  assert.deepEqual(week.calls.filter((c) => c.startsWith('currency')), ['currency DEMA', 'currency DEMB', 'currency DEMC']);
  const quiet = await run({ now: '2027-03-10T22:00:00Z', bars: upTo('2027-03-10'), last: week, plan });
  assert.deepEqual(quiet.calls, []);
  const after = await run({ now: '2027-03-11T21:10:00Z', bars: upTo('2027-03-11'), last: week, plan, currencies: { DEMD: 'GBP' } });
  assert.deepEqual(after.calls.filter((c) => c.startsWith('currency')), ['currency DEMD', 'currency DEME']);
  assert.ok(!after.calls.includes('daily DEMD'), 'a fund found not to be in USD is not fetched that run');
  assert.deepEqual(after.state.stale, ['DEMD']);
});

test('held: a one-day move over 20% waits for the next run, which confirms it', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const jumped = { ...market('2027-03-04'), DEMC: withClose(market('2027-03-04').DEMC, '2027-03-04', 40) };
  const held = await run({ now: THU, bars: jumped, last: first });
  assert.equal(last(held, 'DEMC')?.[0], '2027-03-03');
  assert.deepEqual(held.state.held.map((h) => [h.symbol, h.date, h.close]), [['DEMC', '2027-03-04', 40]]);
  assert.deepEqual(held.state.stale, ['DEMC']);
  assert.ok(alertBlocked(held.state).has('DEMC'));
  assert.equal(held.bars.DEMC.at(-1)?.[4], 40, 'the fetched bar is kept');
  const confirmed = await run({ now: '2027-03-05T02:40:00Z', bars: jumped, last: held });
  // The morning run also stores the index's Thursday, final by then.
  assert.deepEqual(confirmed.calls, ['daily SPX', 'daily DEMC']);
  assert.equal(last(confirmed, 'DEMC')?.[2], 40);
  assert.deepEqual([confirmed.state.held, confirmed.state.stale], [[], []]);
  assert.equal(confirmed.bars.DEMC.length, held.bars.DEMC.length, 'no duplicate row');
});

test('held: a value that changes on the next run is judged afresh', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const jumped = { ...market('2027-03-04'), DEMC: withClose(market('2027-03-04').DEMC, '2027-03-04', 40) };
  const held = await run({ now: THU, bars: jumped, last: first });
  const corrected = await run({ now: '2027-03-05T02:40:00Z', bars: market('2027-03-04'), last: held });
  assert.equal(last(corrected, 'DEMC')?.[2], market('2027-03-04').DEMC.at(-1)?.close);
  assert.deepEqual(corrected.state.held, []);
  assert.deepEqual(corrected.state.review.map((x) => [x.symbol, x.date, x.reason]), [['DEMC', '2027-03-04', 'bar-changed']]);
});

test('held: not when the S&P 500 moved more than 5% the same day', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const spx = market('2027-03-04').SPX;
  const crash = {
    ...market('2027-03-04'),
    DEMC: withClose(market('2027-03-04').DEMC, '2027-03-04', 6),
    SPX: withClose(spx, '2027-03-04', Math.round((spx.at(-2)?.close ?? 0) * 0.93 * 100) / 100),
  };
  // A run once the index's day is final (20:30 in New York): the index's crash is stored first and excuses the fund.
  const r = await run({ now: '2027-03-05T01:30:00Z', bars: crash, last: first });
  assert.equal(last(r, 'DEMC')?.[2], 6);
  assert.deepEqual(r.state.held, []);
  // The night run (16:10 in New York) cannot know the index's day yet, so it holds the fund; the morning run, which
  // stores the index's day first, takes the fund's close.
  const night = await run({ now: THU, bars: crash, last: first });
  assert.deepEqual(night.state.held.map((h) => h.symbol), ['DEMC']);
  const morning = await run({ now: '2027-03-05T02:40:00Z', bars: crash, last: night });
  assert.equal(last(morning, 'DEMC')?.[2], 6);
  assert.deepEqual(morning.state.held, []);
});

test('S&P 500 plausibility: a one-day move over 10% is held until the next run confirms it', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const spx = market('2027-03-04').SPX;
  const odd = { ...market('2027-03-04'), SPX: withClose(spx, '2027-03-04', 6000) };
  // The index's Thursday is first asked by Friday's morning run.
  const held = await run({ now: '2027-03-05T02:40:00Z', bars: odd, last: first });
  assert.equal(held.prices.spx.series.at(-1)?.[0], '2027-03-03');
  assert.equal(held.prices.spx.record, first.prices.spx.record, 'a held close does not raise the record');
  assert.deepEqual(held.state.held.map((h) => h.symbol), ['SPX']);
  const next = await run({ now: '2027-03-05T21:10:00Z', bars: odd, last: held });
  assert.equal(next.prices.spx.series.at(-1)?.[2], 6000);
  assert.equal(next.prices.spx.record, 6000);
});

test('the S&P 500 record is raised by a higher close and never lowered', async () => {
  const low = await run({ now: WED, bars: market('2027-03-03') });
  assert.equal(low.prices.spx.record, 5500, 'the stored record stands while closes are below it');
  const high = await run({ now: WED, bars: { ...market('2027-03-03'), SPX: series('2026-01-02', '2027-03-03', 5600) } });
  assert.equal(high.prices.spx.record, high.prices.spx.series.at(-1)?.[2]);
});

test('the S&P 500 day waits until it is final: a late run and the night run store the funds\' day, not the index\'s unfinished one', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  // Thursday at 17:57 London is 12:57 in New York. The source already gives the index's day, unfinished, above the
  // stored record of 5500.
  const trading = { ...market('2027-03-04'), SPX: withClose(market('2027-03-04').SPX, '2027-03-04', 5510) };
  const early = await run({ now: '2027-03-04T17:57:00Z', bars: trading, last: first });
  assert.equal(last(early, 'DEMA')?.[0], '2027-03-04');
  assert.equal(early.prices.spx.series.at(-1)?.[0], '2027-03-03');
  assert.equal(early.bars.SPX.at(-1)?.[0], '2027-03-03');
  assert.equal(early.prices.spx.record, 5500, 'an unfinished close does not raise the record');
  assert.ok(early.log.includes('SPX: 2027-03-04 is not final in New York yet, so the index is asked up to 2027-03-03'));
  assert.deepEqual([early.state.stale, early.state.review], [[], []]);
  // The night run at 21:10 London is 16:10 in New York. The source still gives a price from before the close (as it
  // did on 15 and 16 Dec 2026), so the index's Thursday is not stored, and nothing is stale.
  const night = await run({ now: THU, bars: trading, last: early });
  assert.equal(night.prices.spx.series.at(-1)?.[0], '2027-03-03');
  assert.equal(night.bars.SPX.at(-1)?.[0], '2027-03-03');
  assert.deepEqual([night.state.stale, night.state.review], [[], []]);
  // The morning run at 06:40 Muscat is 21:40 in New York: the final day is stored once, and nothing goes under review.
  const done = await run({ now: '2027-03-05T02:40:00Z', bars: market('2027-03-04'), last: night });
  assert.equal(done.prices.spx.series.at(-1)?.[0], '2027-03-04');
  assert.equal(done.bars.SPX.filter((b) => b[0] === '2027-03-04').length, 1);
  assert.deepEqual(done.state.review, []);
  assert.equal(done.prices.spx.record, 5500);
});

test('the S&P 500 day counts from 20:00 New York, in winter, in summer and in the weeks the two clocks differ', () => {
  for (const [now, day] of [
    ['2027-03-05T00:59:59Z', '2027-03-03'], ['2027-03-05T01:00:00Z', '2027-03-04'], ['2027-03-05T01:00:59Z', '2027-03-04'],
    ['2027-03-04T21:10:00Z', '2027-03-03'],                                            // the night run: 16:10 in New York
    ['2027-03-05T02:40:00Z', '2027-03-04'],                                            // the morning run: 21:40 in New York
    ['2027-03-05T17:57:00Z', '2027-03-04'],                                            // a morning run hours late
    ['2027-03-16T23:59:30Z', '2027-03-15'], ['2027-03-17T00:00:30Z', '2027-03-16'],    // New York on summer time, London not
    ['2027-03-17T02:40:00Z', '2027-03-16'],                                            // the morning run then: 22:40 in New York
    ['2027-06-09T23:59:59Z', '2027-06-08'], ['2027-06-10T00:00:00Z', '2027-06-09'],
  ]) assert.equal(lastIndexDay(now), day, now);
});

test('cross-check: closes more than 0.5% apart mark the fund for review; 0.5% does not', async () => {
  const crossBars = {
    ...market('2027-03-03'),
    DEMA: withClose(market('2027-03-03').DEMA, '2027-03-03', Math.round((market('2027-03-03').DEMA.at(-1)?.close ?? 0) * 1.006 * 100) / 100),
    DEMB: withClose(market('2027-03-03').DEMB, '2027-03-03', Math.round((market('2027-03-03').DEMB.at(-1)?.close ?? 0) * 1.004 * 100) / 100),
  };
  const r = await run({ now: WED, bars: market('2027-03-03'), crossBars });
  assert.deepEqual(r.state.review.map((x) => [x.symbol, x.reason]), [['DEMA', 'cross-check']]);
  assert.ok(alertBlocked(r.state).has('DEMA'));
  assert.ok(!alertBlocked(r.state).has('DEMB'));
  assert.equal(last(r, 'DEMA')?.[2], market('2027-03-03').DEMA.at(-1)?.close, 'the first source stays');
  assert.deepEqual(r.state.stale, []);
});

test('cross-check: a missing second close is logged, not an error, and asked again next run', async () => {
  const crossBars = { ...market('2027-03-03'), DEMB: market('2027-03-02').DEMB };
  const r = await run({ now: WED, bars: market('2027-03-03'), crossBars });
  assert.deepEqual(r.state.providers.alphavantage, { ran: true, failed: [], missing: ['DEMB'] });
  assert.deepEqual([r.state.stale, r.state.review, r.failedAll], [[], [], false]);
  assert.ok(r.log.some((l) => /DEMB/.test(l) && /no close from the second source/.test(l)));
  const morning = await run({ now: '2027-03-04T02:40:00Z', bars: market('2027-03-03'), last: r });
  // The morning run also stores the index's Wednesday, final by then; no fund is asked again.
  assert.deepEqual([morning.calls, morning.crossCalls], [['daily SPX'], ['daily DEMB']]);
  assert.deepEqual(morning.state.providers.alphavantage.missing, []);
});

test('cross-check: once the second source refuses, no more is asked of it', async () => {
  const r = await run({ now: WED, bars: market('2027-03-03'), crossLimit: 1 });
  assert.equal(r.crossCalls.length, 2);
  assert.deepEqual(r.state.providers.alphavantage.failed, ['DEMB']);
  assert.deepEqual(r.state.providers.alphavantage.missing, ['DEMB', 'DEMC']);
});

test('without a second source the run still works', async () => {
  const { createMockProvider } = await import('../providers/mock.js');
  const { holidays, emptyPrices } = await import('./helpers.mjs');
  const r = await fetchPrices({ plan: PLAN, holidays, now: WED, primary: createMockProvider({ bars: market('2027-03-03') }), cross: null, log: () => {}, prices: emptyPrices(), bars: {}, status: null });
  assert.deepEqual(r.state.providers.alphavantage, { ran: false, failed: [], missing: [] });
});

test('call budget: thirteen funds backfill within the bonus, and a normal day stays within 20 and 25', async () => {
  const plan = Array.from({ length: 13 }, (_, i) => ({ ticker: `DEM${String.fromCharCode(65 + i)}`, sleeve: 'Core', target: 1 }));
  /** @param {string} to */
  const bars = (to) => Object.fromEntries([['SPX', market(to).SPX], ...plan.map((p) => [p.ticker, market(to).DEMA])]);
  const first = await run({ now: WED, bars: bars('2027-03-03'), plan });
  assert.equal(first.state.callsUsed.eodhd, 27);
  assert.equal(first.state.callsUsed.alphavantage, 13);
  const week = await run({ now: '2027-03-10T21:10:00Z', bars: bars('2027-03-10'), last: first, plan });
  assert.equal(week.state.callsUsed.eodhd, 17, '14 closes and 3 currency checks');
  assert.equal(week.state.callsUsed.alphavantage, 13);
});

test('call budget: calls already used today count, the S&P 500 goes first, and the rest wait', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  first.state.callsUsed = { date: '2027-03-04', eodhd: 18, alphavantage: 24 };
  const r = await run({ now: THU, bars: market('2027-03-04'), last: first });
  assert.deepEqual(r.calls, ['daily SPX', 'daily DEMA']);
  assert.deepEqual(r.state.callsUsed, { date: '2027-03-04', eodhd: 20, alphavantage: 25 });
  assert.deepEqual(r.crossCalls, ['daily DEMA']);
  assert.deepEqual(r.state.stale, ['DEMB', 'DEMC']);
  const again = await run({ now: '2027-03-04T22:00:00Z', bars: market('2027-03-04'), last: r });
  assert.deepEqual([again.calls, again.crossCalls], [[], []]);
});

test('a split: stored days are re-adjusted, both values stay in the bar files, and nothing is held', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const halved = market('2027-03-04').DEMA.map((b) => (b.date === '2027-03-04'
    ? { ...b, open: b.open == null ? null : b.open / 2, high: null, low: null, close: b.close / 2 }
    : { ...b, open: /** @type {number} */ (b.open) / 2, close: b.close / 2, adjusted: true }));
  const r = await run({ now: THU, bars: { ...market('2027-03-04'), DEMA: halved }, last: first });
  assert.deepEqual(r.calls.filter((c) => c === 'daily DEMA').length, 2, 'the whole year is read again');
  assert.deepEqual(r.state.held, []);
  assert.equal(r.prices.funds.DEMA[0][2], first.prices.funds.DEMA[0][2] / 2);
  assert.equal(r.prices.funds.DEMA[0][3], 'eodhd+split');
  assert.equal(r.bars.DEMA.filter((b) => b[0] === '2027-03-03').length, 2);
  assert.ok(r.state.review.some((x) => x.symbol === 'DEMA' && x.reason === 'bar-changed'));
  assert.ok(r.log.some((l) => /DEMA/.test(l) && /no high or low/.test(l)), 'logged');
  assert.equal(r.prices.funds.DEMA.at(-1)?.[0], '2027-03-04', 'a bar without high or low still gives the close');
});

test('held: a fund move of 25% is over the limit, 15% is not', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const before = /** @type {number} */ (last(first, 'DEMC')?.[2]);
  for (const [factor, heldCount] of [[1.25, 1], [0.75, 1], [1.15, 0], [0.85, 0]]) {
    const bars = { ...market('2027-03-04'), DEMC: withClose(market('2027-03-04').DEMC, '2027-03-04', Math.round(before * factor * 100) / 100) };
    const r = await run({ now: THU, bars, last: first });
    assert.equal(r.state.held.length, heldCount, `factor ${factor}`);
  }
});

test('call budget: the second source stops at 25 in a day, even with more funds waiting', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03'), crossBars: {} });
  first.state.callsUsed = { date: '2027-03-03', eodhd: 7, alphavantage: 23 };
  const r = await run({ now: '2027-03-03T22:00:00Z', bars: market('2027-03-03'), last: first });
  assert.deepEqual(r.crossCalls, ['daily DEMA', 'daily DEMB']);
  assert.equal(r.state.callsUsed.alphavantage, 25);
  assert.deepEqual(r.state.providers.alphavantage.missing, ['DEMC']);
});

test('a fund found not to be in USD is stale even when its stored close is current', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  for (const t of ['DEMA', 'DEMB', 'DEMC']) first.state.providers.eodhd.currency[t].checked = '2027-02-01';
  // The index is still to come for this day, so the run fetches and rechecks.
  first.prices.spx.series.pop();
  const r = await run({ now: '2027-03-03T22:00:00Z', bars: market('2027-03-03'), last: first, currencies: { DEMB: 'GBP' } });
  assert.deepEqual(r.state.stale, ['DEMB']);
  assert.deepEqual(r.prices.funds.DEMB, first.prices.funds.DEMB);
});

/** A two-for-one split on March 4: earlier days come back halved and marked as adjusted. */
const splitOn4th = (/** @type {import('../providers/http.js').DailyBar[]} */ bars) => bars.map((b) => (b.date >= '2027-03-04'
  ? { ...b, open: /** @type {number} */ (b.open) / 2, close: b.close / 2 }
  : { ...b, open: /** @type {number} */ (b.open) / 2, close: b.close / 2, adjusted: true }));

test('a split after an earlier large move: every stored day is halved once, and nothing old is held again', async () => {
  // A 30% step in September 2026, accepted with the first load.
  const stepped = (/** @type {string} */ to) => market(to).DEMA.map((b) => (b.date >= '2026-09-01' ? { ...b, open: b.close * 1.3, close: Math.round(b.close * 130) / 100 } : b));
  const first = await run({ now: WED, bars: { ...market('2027-03-03'), DEMA: stepped('2027-03-03') } });
  const split = { ...market('2027-03-04'), DEMA: splitOn4th(stepped('2027-03-04')) };
  const r = await run({ now: THU, bars: split, last: first });
  assert.deepEqual(r.state.held, []);
  assert.equal(r.prices.funds.DEMA.at(-1)?.[0], '2027-03-04');
  for (const row of first.prices.funds.DEMA) {
    const now = r.prices.funds.DEMA.find((x) => x[0] === row[0]);
    assert.ok(now && Math.abs(now[2] / row[2] - 0.5) < 1e-4, `${row[0]} halved once`);
  }
  const again = await run({ now: '2027-03-05T21:10:00Z', bars: { ...market('2027-03-05'), DEMA: splitOn4th(stepped('2027-03-05')) }, last: r });
  assert.equal(again.calls.filter((c) => c === 'daily DEMA').length, 1, 'the split is not detected a second time');
  assert.deepEqual(again.prices.funds.DEMA.slice(0, 5), r.prices.funds.DEMA.slice(0, 5));
});

test('a revised low and volume with the same close is kept and logged, and puts nothing under review, then or later', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const revise = (/** @type {string} */ to) => ({ ...market(to), DEMA: market(to).DEMA.map((b) => (b.date === '2027-03-03' ? { ...b, low: /** @type {number} */ (b.low) - 1.3397, volume: 1520 } : b)) });
  const r = await run({ now: THU, bars: revise('2027-03-04'), last: first });
  assert.equal(r.bars.DEMA.filter((b) => b[0] === '2027-03-03').length, 2, 'both values stay in the bars file');
  assert.deepEqual(r.state.review, []);
  assert.ok(r.log.some((l) => /^DEMA: 2027-03-03 revised by the source \(low, volume\)/.test(l)), r.log.join('\n'));
  assert.equal(last(r, 'DEMA')?.[0], '2027-03-04');
  const next = await run({ now: '2027-03-05T21:10:00Z', bars: revise('2027-03-05'), last: r });
  assert.deepEqual(next.state.review, [], 'a later run reads the bars file and still finds no change');
});

test('every day whose bar changed in a run is listed for review, however old', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const r = await run({ now: THU, bars: { ...market('2027-03-04'), DEMA: splitOn4th(market('2027-03-04').DEMA) }, last: first });
  const listed = r.state.review.filter((x) => x.symbol === 'DEMA' && x.reason === 'bar-changed').map((x) => x.date);
  assert.ok(listed.includes('2026-04-01'), 'a day from months ago');
  assert.deepEqual(listed, [...new Set(listed)].sort());
});

test('call budget: a fund that never gets history does not raise the daily limit', async () => {
  const plan = Array.from({ length: 13 }, (_, i) => ({ ticker: `DEM${String.fromCharCode(65 + i)}`, sleeve: 'Core', target: 1 }));
  /** @param {string} to */
  const bars = (to) => Object.fromEntries([['SPX', market(to).SPX], ...plan.map((p) => [p.ticker, market(to).DEMA])]);
  const currencies = { DEMM: 'GBP' };
  const first = await run({ now: WED, bars: bars('2027-03-03'), plan, currencies });
  first.state.callsUsed = { date: '2027-03-04', eodhd: 13, alphavantage: 0 };
  const r = await run({ now: THU, bars: bars('2027-03-04'), last: first, plan, currencies });
  assert.equal(r.state.callsUsed.eodhd, 20);
});

test('held: an index value that is itself held does not excuse a fund move', async () => {
  const first = await run({ now: WED, bars: market('2027-03-03') });
  const bars = {
    ...market('2027-03-04'),
    SPX: withClose(market('2027-03-04').SPX, '2027-03-04', 4000),
    DEMC: withClose(market('2027-03-04').DEMC, '2027-03-04', 40),
  };
  // Friday's morning run is the first that may store the index's Thursday: it holds the index's jump, so the fund's
  // jump is held too. Friday's night run confirms both.
  const held = await run({ now: '2027-03-05T02:40:00Z', bars, last: first });
  assert.deepEqual(held.state.held.map((h) => h.symbol), ['SPX', 'DEMC']);
  const next = await run({ now: '2027-03-05T21:10:00Z', bars, last: held });
  assert.deepEqual(next.state.held, []);
  assert.equal(next.prices.funds.DEMC.at(-1)?.[2], 40);
});
