// Performance math: one-month and three-month changes from daily prices. Made-up prices on real calendar days.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodChange, isTradingDay } from '../performance.js';
import { assertClose } from './helpers.js';

/**
 * Daily bars for every weekday from `from` to `to`, with the open equal to the day of the month × 10.
 * @param {string} from
 * @param {string} to
 * @returns {import('../performance.js').Bar[]}
 */
function weekdays(from, to) {
  const out = [];
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z'); t += 86400000) {
    const d = new Date(t);
    if (d.getUTCDay() === 0 || d.getUTCDay() === 6) continue;
    out.push({ date: d.toISOString().slice(0, 10), open: d.getUTCDate() * 10, close: d.getUTCDate() * 10 + 1 });
  }
  return out;
}

/** @param {import('../performance.js').Performance} p */
const dates = (p) => [p.target_date, p.on_or_before && p.on_or_before.date, p.nearest && p.nearest.date, p.on_or_after && p.on_or_after.date];

test('trading days are weekdays that are not on the holiday list', () => {
  assert.equal(isTradingDay('2027-03-03'), true);                       // a Wednesday
  assert.equal(isTradingDay('2027-03-06'), false);                      // Saturday
  assert.equal(isTradingDay('2027-03-07'), false);                      // Sunday
  assert.equal(isTradingDay('2027-03-03', ['2027-03-03']), false);
  assert.equal(isTradingDay('2027-03-04', ['2027-03-03']), true);
});

test('performance: the latest close against the open of the trading day 30 calendar days back', () => {
  // Latest close Wednesday March 31, 2027 at 90. Thirty days back is Monday March 1, which opened at 100.
  const bars = [...weekdays('2027-02-22', '2027-03-30'), { date: '2027-03-31', open: 95, close: 90 }];
  bars[bars.findIndex((b) => b.date === '2027-03-01')] = { date: '2027-03-01', open: 100, close: 99 };
  const p = periodChange(bars, { days: 30 });
  assert.deepEqual([p.days, p.latest_date, p.latest_close], [30, '2027-03-31', 90]);
  assert.deepEqual(dates(p), ['2027-03-01', '2027-03-01', '2027-03-01', '2027-03-01']);
  assert.deepEqual(p.nearest, { date: '2027-03-01', open: 100, change: -10 });
  assert.deepEqual(p.on_or_before, p.nearest);
  assert.deepEqual(p.on_or_after, p.nearest);
});

test('performance: when the day 30 back is in a weekend, the three readings differ', () => {
  const bars = weekdays('2027-02-22', '2027-03-31');
  // From Tuesday March 30: Sunday February 28. Friday is two days before, Monday one day after.
  assert.deepEqual(dates(periodChange(bars, { days: 30, asOf: '2027-03-30' })), ['2027-02-28', '2027-02-26', '2027-03-01', '2027-03-01']);
  // From Monday March 29: Saturday February 27. Friday is one day before, Monday two days after.
  const p = periodChange(bars, { days: 30, asOf: '2027-03-29' });
  assert.deepEqual(dates(p), ['2027-02-27', '2027-02-26', '2027-02-26', '2027-03-01']);
  // Latest close 291 (the 29th). Friday the 26th opened at 260; Monday the 1st opened at 10.
  assertClose(/** @type {import('../performance.js').Reading} */ (p.on_or_before).change, (291 - 260) / 260 * 100);
  assertClose(/** @type {import('../performance.js').Reading} */ (p.on_or_after).change, (291 - 10) / 10 * 100);
});

test('performance: holidays come from the list passed in', () => {
  const bars = weekdays('2027-02-22', '2027-04-02');
  // From Wednesday March 31 with Monday March 1 a holiday: Friday is three days before, Tuesday one day after.
  assert.deepEqual(dates(periodChange(bars, { days: 30, asOf: '2027-03-31', holidays: ['2027-03-01'] })), ['2027-03-01', '2027-02-26', '2027-03-02', '2027-03-02']);
  // From Friday April 2 with Wednesday March 3 a holiday: Tuesday and Thursday are both one day away. The earlier wins.
  assert.deepEqual(dates(periodChange(bars, { days: 30, asOf: '2027-04-02', holidays: ['2027-03-03'] })), ['2027-03-03', '2027-03-02', '2027-03-02', '2027-03-04']);
});

test('performance: 90 calendar days back, across a holiday and a weekend', () => {
  // From Thursday April 1, 2027: Friday January 1, a holiday. Thursday December 31 is one day before; Monday January 4 three days after.
  const bars = weekdays('2026-12-21', '2027-04-01');
  const p = periodChange(bars, { days: 90, holidays: ['2026-12-25', '2026-12-28', '2027-01-01'] });
  assert.deepEqual(dates(p), ['2027-01-01', '2026-12-31', '2026-12-31', '2027-01-04']);
  assertClose(/** @type {import('../performance.js').Reading} */ (p.nearest).change, (11 - 310) / 310 * 100);
});

test('performance: a missing bar or open gives a reading with its date and no change', () => {
  const bars = weekdays('2027-02-22', '2027-03-31').filter((b) => b.date !== '2027-03-01');
  assert.deepEqual(periodChange(bars, { days: 30 }).nearest, { date: '2027-03-01', open: null, change: null });
  for (const open of [null, 0, undefined]) {
    const p = periodChange([...bars, { date: '2027-03-01', open, close: 5 }], { days: 30 });
    assert.deepEqual(p.nearest, { date: '2027-03-01', open: null, change: null });
  }
});

test('performance: the latest close is the newest bar with a close; bars can come in any order, and a repeated date takes the later bar', () => {
  const bars = [
    { date: '2027-03-31', open: 50, close: null },                       // no close yet
    { date: '2027-03-30', open: 50, close: 60 },
    { date: 'soon', open: 1, close: 1 },                                 // not a date
    { date: '2027-02-26', open: 40, close: 41 },
    { date: '2027-03-01', open: 70, close: 71 },
    { date: '2027-03-01', open: 48, close: 49 },
  ];
  const p = periodChange(bars, { days: 30 });
  assert.deepEqual([p.latest_date, p.latest_close, p.target_date], ['2027-03-30', 60, '2027-02-28']);
  assert.deepEqual(p.on_or_before, { date: '2027-02-26', open: 40, change: 50 });
  assert.deepEqual(p.on_or_after, { date: '2027-03-01', open: 48, change: 25 });
});

test('performance: no close, no readings', () => {
  const empty = { days: 30, latest_date: null, latest_close: null, target_date: null, nearest: null, on_or_before: null, on_or_after: null };
  assert.deepEqual(periodChange([], { days: 30 }), empty);
  assert.deepEqual(periodChange([{ date: '2027-03-30', open: 5, close: null }], { days: 30 }), empty);
  assert.deepEqual(periodChange(weekdays('2027-03-01', '2027-03-31'), { days: 30, asOf: '2027-02-01' }), empty);
});

test('performance: a reading is empty when no trading day can be found on that side', () => {
  const bars = weekdays('2027-02-22', '2027-03-01');
  // Two days back from Monday March 1 is Saturday. With that Monday a holiday, nothing on or after is left.
  const p = periodChange(bars, { days: 2, holidays: ['2027-03-01'] });
  assert.deepEqual(dates(p), ['2027-02-27', '2027-02-26', '2027-02-26', null]);
  // With the days before it closed too, only the day on or after is left.
  const q = periodChange(bars, { days: 2, holidays: ['2027-02-26', '2027-02-25'] });
  assert.deepEqual(dates(q), ['2027-02-27', null, '2027-03-01', '2027-03-01']);
  const none = periodChange(bars, { days: 2, holidays: ['2027-02-26', '2027-02-25', '2027-03-01'] });
  assert.deepEqual(dates(none), ['2027-02-27', null, null, null]);
});

test('performance: the number of days must be a whole number of at least 1', () => {
  for (const days of [0, -30, 1.5, NaN]) assert.throws(() => periodChange([], { days }), RangeError);
});
