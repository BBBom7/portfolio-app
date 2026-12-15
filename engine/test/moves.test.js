// Value moves: the portfolio's value day by day, and how much it moved over a day, a week and a month apart from
// money paid in. Made-up funds and prices. These tests came from the app's chart tests (Phase 4) when the
// calculation moved into the engine on December 15, 2026, so the phone and the weekly summary agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { valueSeries, moves } from '../moves.js';

const PRICES = /** @type {any} */ ({
  funds: {
    AAA: [['2027-01-04', 10, 10], ['2027-01-05', 10, 11], ['2027-01-06', 11, 12], ['2027-01-07', 12, 12]],
    BBB: [['2027-01-04', 50, 50], ['2027-01-06', 50, 40], ['2027-01-07', 40, 44]],
  },
});
const PLAN = [{ ticker: 'AAA' }, { ticker: 'BBB' }];

test('the value line: shares held on each day times that day\'s close, from the first purchase on', () => {
  const v = valueSeries({ plan: PLAN, prices: PRICES, holdings: [], buys: [
    { id: 'b1', ticker: 'AAA', date: '2027-01-05', shares: 10, price: 11, fee: 3 },
    { id: 'b2', ticker: 'BBB', date: '2027-01-06', shares: 2, price: 41, fee: 3 },
  ] });
  // 4 Jan: nothing owned yet, so the line starts on the 5th. BBB has no bar on the 5th, and is not owned then.
  // beside the value, what was put in by then: every purchase's cost so far, fees included
  assert.deepEqual(v.points, [
    { date: '2027-01-05', value: 110, putIn: 113 },
    { date: '2027-01-06', value: 10 * 12 + 2 * 40, putIn: 113 + 85 },
    { date: '2027-01-07', value: 10 * 12 + 2 * 44, putIn: 113 + 85 },
  ]);
  assert.deepEqual(v.purchases, [{ date: '2027-01-05', index: 0, usd: 113 }, { date: '2027-01-06', index: 1, usd: 85 }]);
});

test('the value line: starting holdings count from the first day, a missing bar takes the last close, a repeated date takes the later row', () => {
  const prices = /** @type {any} */ ({ funds: { AAA: [['2027-01-04', 10, 10], ['2027-01-05', 10, 11], ['2027-01-05', 10, 11.5]], BBB: [['2027-01-04', 50, 50], ['2027-01-06', 50, 40]] } });
  const v = valueSeries({ plan: PLAN, prices, holdings: [{ ticker: 'BBB', shares: 1 }], buys: [{ id: 'b1', ticker: 'AAA', date: '2027-01-03', shares: 2, price: 9, fee: 0 }] });
  // starting holdings have no recorded cost, so they add to the value and not to what was put in
  assert.deepEqual(v.points, [
    { date: '2027-01-04', value: 2 * 10 + 50, putIn: 18 },
    { date: '2027-01-05', value: 2 * 11.5 + 50, putIn: 18 },   // BBB has no bar: its last close stands
    { date: '2027-01-06', value: 2 * 11.5 + 40, putIn: 18 },   // AAA has no bar: its last close stands
  ]);
  // bought before the first price: the dot sits on the first day
  assert.deepEqual(v.purchases, [{ date: '2027-01-03', index: 0, usd: 18 }]);
});

test('the value line: two purchases on one day are one dot; a purchase that cannot be read, or of a fund not in the plan, is left out; nothing owned draws nothing', () => {
  const v = valueSeries({ plan: PLAN, prices: PRICES, holdings: [], buys: [
    { id: 'b1', ticker: 'AAA', date: '2027-01-05', shares: 1, price: 11, fee: 1 },
    { id: 'b2', ticker: 'BBB', date: '2027-01-05', shares: 1, price: 50, fee: 1 },
    { id: 'b3', ticker: 'AAA', date: 'soon', shares: 1, price: 11, fee: 1 },
    { id: 'b4', ticker: 'ZZZ', date: '2027-01-06', shares: 1, price: 5, fee: 0 },
  ] });
  // the engine counts no purchase of a fund outside the plan, so neither does the line
  assert.deepEqual(v.purchases, [{ date: '2027-01-05', index: 0, usd: 63 }]);
  assert.equal(v.points[0].value, 11 + 50);
  assert.equal(v.points.at(-1)?.putIn, 63);
  assert.deepEqual(valueSeries({ plan: PLAN, prices: PRICES, holdings: [], buys: [] }), { points: [], purchases: [] });
});

test('the day\'s move and the month\'s move are what the value changed by, less what was paid in', () => {
  const series = {
    points: [{ date: '2027-01-28', value: 1000, putIn: 0 }, { date: '2027-01-29', value: 1010, putIn: 0 }, { date: '2027-02-01', value: 1500, putIn: 503 }, { date: '2027-02-02', value: 1490, putIn: 503 }],
    purchases: [{ date: '2027-02-01', index: 2, usd: 503 }],
  };
  const m = moves(series);
  // the last day against the day before: 1490 - 1500, nothing paid in that day
  assert.deepEqual(m.day, { usd: -10, from: '2027-02-01', to: '2027-02-02', paidIn: 0, fromValue: 1500, toValue: 1490 });
  // February so far against the last day of January: 1490 - 1010 - 503 paid in
  assert.deepEqual(m.month, { usd: -23, from: '2027-01-29', to: '2027-02-02', paidIn: 503, fromValue: 1010, toValue: 1490 });
});

test('a purchase on the last day is not counted as a gain, and a line too short to compare gives no move', () => {
  const bought = moves({ points: [{ date: '2027-02-01', value: 1000, putIn: 0 }, { date: '2027-02-02', value: 1530, putIn: 503 }], purchases: [{ date: '2027-02-02', index: 1, usd: 503 }] });
  assert.deepEqual(bought.day, { usd: 27, from: '2027-02-01', to: '2027-02-02', paidIn: 503, fromValue: 1000, toValue: 1530 });
  assert.equal(bought.month, null);   // no day of an earlier month to compare against
  const none = { day: null, week: null, month: null };
  assert.deepEqual(moves({ points: [{ date: '2027-02-02', value: 5, putIn: 0 }], purchases: [] }), none);
  assert.deepEqual(moves({ points: [], purchases: [] }), none);
});

// A week is Monday to Sunday. The week's move is the last close against the last close before that Monday,
// less what was paid in since: the same calculation as the day's and the month's, over another span.
const WEEK = {
  points: [
    { date: '2027-01-29', value: 1000, putIn: 0 },
    { date: '2027-02-04', value: 1100, putIn: 0 },
    { date: '2027-02-05', value: 1120, putIn: 0 },      // the last close before the week
    { date: '2027-02-08', value: 1130, putIn: 0 },      // Monday
    { date: '2027-02-09', value: 1700, putIn: 500 },    // 500 paid in on the Tuesday
    { date: '2027-02-10', value: 1690, putIn: 500 },
  ],
  purchases: [{ date: '2027-02-09', index: 4, usd: 500 }],
};

test('the week\'s move: the last close against the last close before Monday, less what was paid in since', () => {
  const m = moves(WEEK);
  assert.deepEqual(m.week, { usd: 70, from: '2027-02-05', to: '2027-02-10', paidIn: 500, fromValue: 1120, toValue: 1690 });
  // the day and the month are worked out the same way, over their own spans
  assert.equal(m.day?.usd, -10);
  assert.deepEqual(m.month, { usd: 190, from: '2027-01-29', to: '2027-02-10', paidIn: 500, fromValue: 1000, toValue: 1690 });
});

test('the week\'s move: a purchase before the week is already in the opening value, and a Saturday run reads Friday\'s close', () => {
  const points = [
    { date: '2027-02-05', value: 1000, putIn: 0 }, { date: '2027-02-08', value: 1010, putIn: 0 },
    { date: '2027-02-12', value: 1080, putIn: 0 },
  ];
  const m = moves({ points, purchases: [] });
  assert.deepEqual(m.week, { usd: 80, from: '2027-02-05', to: '2027-02-12', paidIn: 0, fromValue: 1000, toValue: 1080 });
  // a purchase on the last close before the week is not paid in "since": it is in the value that week opened with
  const before = moves({ points: [{ date: '2027-02-05', value: 1500, putIn: 500 }, { date: '2027-02-10', value: 1520, putIn: 500 }], purchases: [{ date: '2027-02-05', index: 0, usd: 500 }] });
  assert.equal(before.week?.usd, 20);
  assert.equal(before.week?.paidIn, 0);
});

test('the week\'s move: none when the line starts inside the week; on a Monday it is against the Friday before', () => {
  const inside = moves({ points: [{ date: '2027-02-08', value: 1000, putIn: 0 }, { date: '2027-02-09', value: 1010, putIn: 0 }], purchases: [] });
  assert.equal(inside.week, null);
  assert.equal(inside.day?.usd, 10);
  const monday = moves({ points: [{ date: '2027-02-05', value: 1000, putIn: 0 }, { date: '2027-02-08', value: 990, putIn: 0 }], purchases: [] });
  assert.deepEqual(monday.week, monday.day);
});

test('the week crosses a month end: the month and the week then differ in their starting close', () => {
  const points = [
    { date: '2027-01-28', value: 900, putIn: 0 }, { date: '2027-01-29', value: 1000, putIn: 0 },
    { date: '2027-02-01', value: 1020, putIn: 0 }, { date: '2027-02-03', value: 1050, putIn: 0 },
  ];
  const m = moves({ points, purchases: [] });
  assert.equal(m.week?.from, '2027-01-29');
  assert.equal(m.month?.from, '2027-01-29');
  assert.equal(m.week?.usd, 50);
});
