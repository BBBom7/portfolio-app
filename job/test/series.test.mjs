// What is accepted into a stored price series and into the whole-bar files. Made-up prices.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeSeries, splitFactor, appendBars, changedDates, trimDays } from '../series.js';

/** @param {string} date @param {number} close @param {Partial<import('../providers/http.js').DailyBar>} [extra] */
const bar = (date, close, extra = {}) => ({ date, open: close, high: close, low: close, close, volume: 10, ...extra });
/** @param {string} date @param {number} close @returns {import('../series.js').PriceRow} */
const row = (date, close) => [date, close, close, 'eodhd'];

const plain = { limit: 0.2, excused: () => false, confirmed: () => false, backfill: false };

test('new days are added oldest first, with their source', () => {
  const r = mergeSeries([row('2027-03-01', 100)], [bar('2027-03-02', 105), bar('2027-03-03', 104, { adjusted: true })], plain);
  assert.deepEqual(r.rows, [row('2027-03-01', 100), ['2027-03-02', 105, 105, 'eodhd'], ['2027-03-03', 104, 104, 'eodhd+split']]);
  assert.equal(r.held, null);
});

test('a one-day move over 20% is held, with everything after it; 20% exactly is accepted', () => {
  const r = mergeSeries([row('2027-03-01', 100)], [bar('2027-03-02', 120.01), bar('2027-03-03', 121)], plain);
  assert.deepEqual(r.rows, [row('2027-03-01', 100)]);
  assert.deepEqual(r.held, { date: '2027-03-02', close: 120.01, previousClose: 100 });
  assert.equal(mergeSeries([row('2027-03-01', 100)], [bar('2027-03-02', 120)], plain).held, null);
  assert.equal(mergeSeries([row('2027-03-01', 100)], [bar('2027-03-02', 80)], plain).held, null);
  assert.deepEqual(mergeSeries([row('2027-03-01', 100)], [bar('2027-03-02', 79.99)], plain).held?.date, '2027-03-02');
});

test('a held day is accepted when excused or confirmed', () => {
  const stored = [row('2027-03-01', 100)];
  assert.equal(mergeSeries(stored, [bar('2027-03-02', 70)], { ...plain, excused: (d) => d === '2027-03-02' }).rows.length, 2);
  assert.equal(mergeSeries(stored, [bar('2027-03-02', 70)], { ...plain, confirmed: (d, c) => d === '2027-03-02' && c === 70 }).rows.length, 2);
});

test('the first load of a series is not held, and its large moves are listed', () => {
  const r = mergeSeries([], [bar('2027-03-01', 100), bar('2027-03-02', 150)], { ...plain, backfill: true });
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.large, ['2027-03-02']);
});

test('a stored day takes a new value from the source, and an unchanged one is not checked again', () => {
  const stored = [row('2027-03-01', 100), row('2027-03-02', 150)];
  const r = mergeSeries(stored, [bar('2027-03-02', 150), bar('2027-03-03', 151)], plain);
  assert.equal(r.held, null);
  assert.equal(r.rows.length, 3);
  assert.equal(mergeSeries(stored, [bar('2027-03-02', 151)], { ...plain, confirmed: () => true }).rows[1][2], 151);
});

test('a split is recognized from an adjusted day that differs from the stored one by a split-sized ratio', () => {
  const stored = [row('2027-03-01', 100), row('2027-03-02', 102)];
  assert.equal(splitFactor(stored, [bar('2027-03-02', 51, { adjusted: true })]), 0.5);
  assert.equal(splitFactor(stored, [bar('2027-03-02', 51)]), null, 'not marked as adjusted: a bad value, not a split');
  assert.equal(splitFactor(stored, [bar('2027-03-02', 101, { adjusted: true })]), null);
  assert.equal(splitFactor(stored, [bar('2027-03-03', 51, { adjusted: true })]), null);
});

test('bars: a repeat adds nothing; a different value for a stored day is kept beside the first', () => {
  const first = appendBars([], [bar('2027-03-02', 11), bar('2027-03-01', 10)]);
  assert.deepEqual(first.rows, [['2027-03-01', 10, 10, 10, 10, 10, 'eodhd'], ['2027-03-02', 11, 11, 11, 11, 10, 'eodhd']]);
  assert.deepEqual(appendBars(first.rows, [bar('2027-03-01', 10), bar('2027-03-02', 11)]).rows, first.rows);
  const again = appendBars(first.rows, [bar('2027-03-01', 10, { volume: 12 })]);
  assert.deepEqual(again.rows.map((r) => [r[0], r[5]]), [['2027-03-01', 10], ['2027-03-01', 12], ['2027-03-02', 10]]);
  const back = appendBars(again.rows, [bar('2027-03-01', 10)]).rows;
  assert.deepEqual(back.map((r) => [r[0], r[5]]), [['2027-03-01', 10], ['2027-03-01', 12], ['2027-03-01', 10], ['2027-03-02', 10]],
    'a value that returns is added again, so the last row of a day is always what the source says now');
});

test('bars: a missing high or low is stored as null and reported', () => {
  const r = appendBars([], [bar('2027-03-01', 10, { high: null })]);
  assert.deepEqual(r.rows, [['2027-03-01', 10, null, 10, 10, 10, 'eodhd']]);
  assert.deepEqual(r.noHighLow, ['2027-03-01']);
});

test('bars: days with more than one value are listed, within the last two weeks of the series', () => {
  const rows = appendBars(appendBars([], [bar('2027-01-04', 9), bar('2027-03-01', 10), bar('2027-03-02', 11)]).rows,
    [bar('2027-01-04', 8), bar('2027-03-01', 12)]).rows;
  assert.deepEqual(changedDates(rows), ['2027-03-01']);
});

// A day the source revised without moving its close (seen 13 Dec 2026, fixed the same day). Made-up figures of the
// same shape: the low from 95.38 to 94.0403, the volume from 52591 to 79993, the close 95.56 both times.
/** @type {import('../providers/http.js').DailyBar} */
const firstSeen = { date: '2027-03-01', open: 95.2, high: 96.1, low: 95.38, close: 95.56, volume: 52591 };
const lowAndVolume = { ...firstSeen, low: 94.0403, volume: 79993 };

test('bars: a revised low and volume with the same close is kept beside the first and reported, but is not a change', () => {
  const r = appendBars(appendBars([], [firstSeen]).rows, [lowAndVolume]);
  assert.deepEqual(r.rows.map((x) => [x[0], x[3], x[4], x[5]]), [['2027-03-01', 95.38, 95.56, 52591], ['2027-03-01', 94.0403, 95.56, 79993]]);
  assert.deepEqual(r.changed, []);
  assert.deepEqual(r.revised, [{ date: '2027-03-01', fields: ['low', 'volume'] }]);
  assert.deepEqual(changedDates(r.rows), []);
  // a high, or an open, the same: only the close counts
  const others = appendBars(r.rows, [{ ...lowAndVolume, open: 95.1, high: 96.4 }]);
  assert.deepEqual([others.changed, others.revised], [[], [{ date: '2027-03-01', fields: ['open', 'high'] }]]);
  assert.deepEqual(changedDates(others.rows), []);
});

test('bars: a close that moves is a change, even after a revision that left it; one that only gains digits below a cent is not', () => {
  const revised = appendBars(appendBars([], [firstSeen]).rows, [lowAndVolume]).rows;
  const moved = appendBars(revised, [{ ...lowAndVolume, close: 95.61 }]);
  assert.deepEqual([moved.changed, moved.revised], [['2027-03-01'], []]);
  assert.deepEqual(changedDates(moved.rows), ['2027-03-01']);
  // the index on the same day, in made-up figures: a close of 5046.57 came back as 5046.5723
  const finer = appendBars(appendBars([], [{ ...firstSeen, close: 5046.57 }]).rows, [{ ...firstSeen, close: 5046.5723, volume: 52600 }]);
  assert.deepEqual([finer.changed, finer.revised], [[], [{ date: '2027-03-01', fields: ['close', 'volume'] }]]);
  assert.deepEqual(changedDates(finer.rows), []);
  assert.deepEqual(changedDates(appendBars(finer.rows, [{ ...firstSeen, close: 5046.58 }]).rows), ['2027-03-01'], 'a cent is a change');
});

test('trimming keeps 400 calendar days up to the latest row', () => {
  const rows = [row('2026-01-31', 1), row('2026-02-01', 2), row('2027-03-08', 3)];
  assert.deepEqual(trimDays(rows).map((r) => r[0]), ['2026-02-01', '2027-03-08']);
  assert.deepEqual(trimDays([]), []);
});
