// Rare-discount grades: how rare a fall is in a fund's own history and in the market's. Research only.
// Every series here is made up: no real fund, price or date.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  discountDays, fallFromHigh, fallFromRecord, insertSorted, levelFrom, nextTurnGrade, normalVolatility, rankBelow,
  todayLevel, turned, volAdjustedLevel,
} from '../chart/discount.js';
import { DISCOUNT } from '../chart/config.js';
import { mulberry32, walk, weekdayAt } from './chart-helpers.js';

/** Weekday bars from closes, the open equal to the close. @param {number[]} closes @param {number} [from] */
const fromCloses = (closes, from = 0) => closes.map((c, i) => ({ date: weekdayAt(from + i), o: c, h: c, l: c, c }));

test('levelFrom counts the cut-offs reached, each one inclusive', () => {
  const cuts = [90, 95, 99];
  assert.equal(levelFrom(89.9, cuts), 0);
  assert.equal(levelFrom(90, cuts), 1);
  assert.equal(levelFrom(95, cuts), 2);
  assert.equal(levelFrom(98.99, cuts), 2);
  assert.equal(levelFrom(99, cuts), 3);
  assert.equal(levelFrom(100, cuts), 3);
});

test('levelFrom gives no level for a missing reading', () => {
  assert.equal(levelFrom(null, [1, 2, 3]), 0);
  assert.equal(levelFrom(NaN, [1, 2, 3]), 0);
});

test('fallFromHigh measures the last close against the highest close of the window', () => {
  assert.equal(fallFromHigh([80, 100, 90, 75], 3, 3), 25);
  assert.equal(fallFromHigh([80, 100, 90, 120], 3, 3), 0);
});

test('fallFromHigh ignores a higher close before the window and closes after the last bar', () => {
  assert.equal(fallFromHigh([200, 100, 90, 75, 500], 3, 3), 25);
});

test('fallFromHigh has no reading until the window is full', () => {
  assert.equal(fallFromHigh([100, 90], 1, 3), null);
});

test('fallFromRecord measures against the highest close up to the last bar, never after it', () => {
  assert.equal(fallFromRecord([100, 120, 90, 500], 2), 25);
  assert.equal(fallFromRecord([100], 0), 0);
  assert.equal(fallFromRecord([], -1), null);
});

test('rankBelow is the share of earlier readings strictly smaller, in percent', () => {
  assert.equal(rankBelow([1, 2, 3, 4], 3), 50);
  assert.equal(rankBelow([1, 2, 3, 4], 5), 100);
  assert.equal(rankBelow([3, 3, 3, 3], 3), 0);
  assert.equal(rankBelow([], 3), null);
});

test('insertSorted keeps the list in order, duplicates included', () => {
  const xs = [1, 3, 5];
  insertSorted(xs, 4);
  insertSorted(xs, 3);
  insertSorted(xs, 0);
  insertSorted(xs, 9);
  assert.deepEqual(xs, [0, 1, 3, 3, 4, 5, 9]);
});

test('turned: the last close above the highest close of the bars before it', () => {
  assert.equal(turned([5, 9, 7, 8, 10], 4, 3), true);
  assert.equal(turned([5, 9, 7, 8, 9], 4, 3), false);
  assert.equal(turned([5, 9, 7, 8, 10, 1], 4, 3), true, 'a close after the last bar is not read');
  assert.equal(turned([9, 10], 1, 3), false, 'too few bars');
});

test('nextTurnGrade: a turn takes the best grade, then the grade holds, capped by the best, until it lapses', () => {
  assert.equal(nextTurnGrade(0, 2, false), 0, 'no turn yet: no grade');
  assert.equal(nextTurnGrade(0, 2, true), 2, 'the turn takes the best grade');
  assert.equal(nextTurnGrade(2, 3, false), 2, 'a deeper fall needs a new turn');
  assert.equal(nextTurnGrade(2, 3, true), 3);
  assert.equal(nextTurnGrade(3, 1, false), 1, 'capped by the best grade of the window');
  assert.equal(nextTurnGrade(1, 0, false), 0, 'lapses when the window holds no grade');
});

test('normalVolatility is the sample standard deviation of the daily log changes ending at the given bar', () => {
  const a = Math.log(1.1);
  const v = /** @type {number} */ (normalVolatility([100, 110, 100, 110, 100], 4, 4));
  assert.ok(Math.abs(v - a * Math.sqrt(4 / 3)) < 1e-12);
  assert.equal(normalVolatility([100, 101, 102.01, 103.0301], 3, 3) !== null, true);
  assert.ok(/** @type {number} */ (normalVolatility([100, 101, 102.01, 103.0301], 3, 3)) < 1e-12, 'steady growth: no volatility');
});

test('normalVolatility reads only the changes that end at the given bar', () => {
  const base = [100, 110, 100, 110, 100];
  assert.equal(normalVolatility([...base, 1], 4, 4), normalVolatility([...base, 1e6], 4, 4));
  assert.equal(normalVolatility(base, 3, 4), null, 'too few changes');
});

test('volAdjustedLevel grades the larger of the two drops in units of normal volatility', () => {
  const sigma = 2 / (100 * Math.sqrt(DISCOUNT.monthBars)); // one month's normal move is 2%
  assert.equal(volAdjustedLevel(3.01, 0, sigma, [1.5, 2, 2.5]), 1, 'one month: 3% is 1.5 normal moves');
  assert.equal(volAdjustedLevel(2.99, 0, sigma, [1.5, 2, 2.5]), 0);
  const quarter = 2 * Math.sqrt(DISCOUNT.quarterBars / DISCOUNT.monthBars);
  assert.equal(volAdjustedLevel(3.01, 2.51 * quarter, sigma, [1.5, 2, 2.5]), 3, 'three months: the larger decides');
  assert.equal(volAdjustedLevel(-5, -5, sigma, [1.5, 2, 2.5]), 0, 'a rise is no drop');
  assert.equal(volAdjustedLevel(null, null, sigma, [1.5, 2, 2.5]), 0, 'no drop reading counts as no drop');
});

test('volAdjustedLevel gives no reading without a normal volatility', () => {
  assert.equal(volAdjustedLevel(10, 10, null, [1.5, 2, 2.5]), null);
  assert.equal(volAdjustedLevel(10, 10, 0, [1.5, 2, 2.5]), null);
});

test("todayLevel applies Dip watch's sleeve thresholds to the one-month drop", () => {
  const bars = fromCloses([...new Array(129).fill(100), 82]); // 18% under the open 30 days back
  assert.equal(todayLevel(bars, 'Core', []), 3);
  assert.equal(todayLevel(bars, 'Growth', []), 2);
  assert.equal(todayLevel(bars, 'Theme', []), 1);
  assert.equal(todayLevel(bars, 'Unknown', []), 1, 'an unknown sleeve gets the theme values');
});

test("todayLevel counts a three-month drop at 1.5 times the one-month threshold", () => {
  // Steady fall: about 7.5% in a month, about 21% over three months. Core: 1m short of 12, 3m 21 >= 18 (12 x 1.5).
  const closes = Array.from({ length: 130 }, (_, i) => 100 * Math.pow(0.9963, i));
  const bars = fromCloses(closes);
  assert.equal(todayLevel(bars, 'Core', []), 2);
});

test('todayLevel reads no change from a flagged open', () => {
  const bars = fromCloses([...new Array(129).fill(100), 90]);
  const hurt = bars.map((b) => ({ ...b, open_ok: false }));
  assert.equal(todayLevel(bars, 'Core', []), 1);
  assert.equal(todayLevel(hurt, 'Core', []), 0);
});

test('todayLevel is 0 with no bars', () => {
  assert.equal(todayLevel([], 'Core', []), 0);
});

// The day sequence: a made-up stand-in from weekday 0, a fund line from weekday 1100, a market from weekday 0.
const standIn = walk(11, 1700);
const fund = walk(12, 600).map((b, i) => ({ ...b, date: weekdayAt(1100 + i) }));
const market = walk(13, 1700, 1000);
const input = { fund, standIn, market, sleeve: 'Core', holidays: { fund: [], standIn: [] } };
const days = discountDays(input);

test('discountDays runs on stand-in days before the fund line starts, then on fund days', () => {
  assert.equal(days.length, 1100 + 600);
  assert.equal(days[0].on, 'stand-in');
  assert.equal(days[1099].on, 'stand-in');
  assert.equal(days[1100].on, 'fund');
  assert.equal(days[1100].index, 0);
  assert.equal(days[1100].date, fund[0].date);
  assert.equal(days[1699].index, 599);
});

test('discountDays with no fund line runs on every stand-in day', () => {
  const only = discountDays({ ...input, fund: [] });
  assert.equal(only.length, standIn.length);
  assert.ok(only.every((d) => d.on === 'stand-in'));
});

test('a rarity grade needs a year of bars and three years of earlier readings', () => {
  const first = days.findIndex((d) => d.grades.R1 !== null);
  // Readings start on the day with 252 bars before it; the rank needs 756 earlier readings.
  assert.equal(first, DISCOUNT.yearBars + DISCOUNT.minReadings);
  assert.equal(days[first].eligible, true);
  assert.equal(days[first - 1].eligible, false);
});

test("the fall reading uses the fund line only once it has a year of its own bars", () => {
  const atSwitch = 1100 + DISCOUNT.yearBars;
  const fundCloses = fund.map((b) => b.c);
  const expectFund = fallFromHigh(fundCloses, DISCOUNT.yearBars - 1, DISCOUNT.yearBars);
  assert.equal(days[atSwitch].readings.fall, expectFund);
  const standInBefore = standIn.filter((b) => b.date < days[atSwitch - 1].date).map((b) => b.c);
  assert.equal(days[atSwitch - 1].readings.fall, fallFromHigh(standInBefore, standInBefore.length - 1, DISCOUNT.yearBars));
});

test("today's grade uses the fund line once it has 60 bars, the stand-in before", () => {
  const bars = fund.slice(0, 60);
  assert.equal(days[1100 + 60].grades.today, todayLevel(bars.slice(-DISCOUNT.todayLookbackBars), 'Core', []));
  const before = standIn.filter((b) => b.date < days[1100 + 59].date);
  assert.equal(days[1100 + 59].grades.today, todayLevel(before.slice(-DISCOUNT.todayLookbackBars), 'Core', []));
});

test('the market grade reads the S&P closes dated before the day', () => {
  const closes = [...new Array(10).fill(100), 89, 79, 69];
  const m = fromCloses(closes);
  const s = fromCloses(new Array(13).fill(50));
  const d = discountDays({ fund: [], standIn: s, market: m, sleeve: 'Core', holidays: { fund: [], standIn: [] } });
  assert.equal(d[0].readings.market, null, 'no market close before the first day');
  assert.equal(d[0].grades.R3, null);
  assert.equal(d[10].grades.R3, 0, 'the 89 close is on that day, not before it');
  assert.equal(d[11].grades.R3, 1);
  assert.equal(d[12].grades.R3, 2);
  assert.ok(Math.abs(/** @type {number} */ (d[12].readings.market) - 21) < 1e-9);
});

test('R4 is the rarity grade only while the market is at least 10% under its record', () => {
  for (const d of days) {
    if (d.grades.R1 === null) { assert.equal(d.grades.R4, null); continue; }
    const deep = /** @type {number} */ (d.readings.market) >= DISCOUNT.marketGate;
    assert.equal(d.grades.R4, deep ? d.grades.R1 : 0, d.date);
  }
});

test('R2 takes a grade only on a turn day and never above the best rarity grade of the last 20 days', () => {
  let prev = 0;
  let checked = 0;
  for (let k = 0; k < days.length; k++) {
    const d = days[k];
    if (d.grades.R2 === null) { prev = 0; continue; }
    const best = Math.max(...days.slice(Math.max(0, k - DISCOUNT.turnHoldBars + 1), k + 1).map((x) => x.grades.R1 ?? 0));
    assert.ok(/** @type {number} */ (d.grades.R2) <= best, d.date);
    if (/** @type {number} */ (d.grades.R2) > prev) { assert.equal(d.readings.turn, true, d.date); checked++; }
    prev = /** @type {number} */ (d.grades.R2);
  }
  assert.ok(checked > 0, 'the made-up series has at least one turn signal');
});

test('eligible days have every grade', () => {
  for (const d of days) {
    const all = Object.values(d.grades).every((g) => g !== null);
    assert.equal(d.eligible, all, d.date);
  }
  assert.ok(days.some((d) => d.eligible));
});

// Proofs on made-up series: a grade never depends on a bar dated on or after its day.
const pick = mulberry32(2027);
const sample = Array.from({ length: 30 }, () => 1000 + Math.floor(pick() * 700));

/** Bars dated on or after `date`, replaced by absurd values. @param {typeof fund} list @param {string} date */
const poison = (list, date) => list.map((b) => (b.date < date ? b : { ...b, o: 5e8, h: 1e9, l: 0.0001, c: 5e8, open_ok: true }));

test('proof: the same grades from inputs cut after the day and from the whole inputs', () => {
  for (const k of sample) {
    const D = days[k].date;
    const cut = discountDays({ ...input, fund: fund.filter((b) => b.date <= D), standIn: standIn.filter((b) => b.date <= D), market: market.filter((b) => b.date <= D) });
    assert.deepEqual(cut[k], days[k], `day ${k}`);
  }
});

test('proof: absurd values on and after the day change no grade', () => {
  for (const k of sample) {
    const D = days[k].date;
    const hurt = discountDays({ ...input, fund: poison(fund, D), standIn: poison(standIn, D), market: poison(market, D) });
    assert.deepEqual(hurt[k], days[k], `day ${k}`);
  }
});
