// The review of 22 Dec 2026, round 1: what the screens decide without drawing. Dips says what is true once the month's
// dip bonus is used, Today shows the best and the worst funds, the gain sheet says what the fees took, a label keeps off
// the line it names, and every share is drawn on one scale. Made-up funds and prices throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hiddenDips, nearestDips, bonusMonth, feeParts, reviewFunds } from '../js/figures.js';
import { bestAndWorst, gainLine, labelSpot } from '../js/chart.js';
import { shareScale } from '../js/views/bars.js';
import { demoFiles } from '../js/demo.js';
import { compute } from '../js/model.js';

const NOW = '2027-02-02T09:00:00Z';
/** The demo's result, with or without a dip bonus bought this month. @param {boolean} used */
function resultWith(used) {
  const demo = demoFiles(NOW);
  const extra = used ? [{ id: 'bonuspurchase00001', date: '2027-02-01', ticker: 'DEMA', shares: 1, price: 95, fee: 2, how: 'bonus' }] : [];
  return compute(demo, [...demo.buys, ...extra], NOW).result;
}

test('once the month\'s dip bonus is used, the dips the rule holds back are still named, at the same levels', () => {
  const free = resultWith(false), used = resultWith(true);
  assert.ok(free.dips.some((d) => d.level < 3), 'the demo has a dip below Exceptional');
  assert.equal(used.action[0].bonus_used, true);
  const hidden = hiddenDips(used);
  const all = [...used.dips, ...hidden].map((d) => `${d.ticker} ${d.level}`).sort();
  assert.deepEqual(all, free.dips.map((d) => `${d.ticker} ${d.level}`).sort());
  // an exceptional dip is open whatever was bought, so it is never counted as hidden
  for (const d of hidden) assert.ok(d.level < 3 && !used.dips.some((x) => x.ticker === d.ticker), d.ticker);
});

test('with the month\'s bonus still free, nothing is hidden', () => {
  assert.deepEqual(hiddenDips(resultWith(false)), []);
});

/** A position as the engine gives it, as far as a dip reads it. @param {Record<string, unknown>} o */
const fund = (o) => ({ ticker: 'AAA', label: 'Made up', sleeve: 'Theme', price: 10, status: 'On target', month: 0, quarter: 0, ...o });
/** @param {any[]} positions @param {any[]} [dips] */
const near = (positions, dips = []) => nearestDips(/** @type {any} */ ({ positions, dips }), dips);

test('the funds closest to a dip: by the period that is further along, nearest first, three at most', () => {
  const rows = near([
    fund({ ticker: 'AAA', month: -6.6, quarter: -1 }),     // 6.6 of 12 over a month
    fund({ ticker: 'BBB', month: -2, quarter: -16.2 }),    // 16.2 of 18 over three months
    fund({ ticker: 'CCC', month: -9, quarter: -3 }),       // 9 of 12
    fund({ ticker: 'DDD', month: -7.2, quarter: 0 }),      // 7.2 of 12
  ]);
  assert.deepEqual(rows.map((r) => r.ticker), ['BBB', 'CCC', 'DDD']);
  assert.deepEqual({ ...rows[0], share: Math.round(rows[0].share * 100) }, { ticker: 'BBB', share: 90, drop: -16.2, from: 18, period: '3 months', month: -2, quarter: -16.2 });
  assert.equal(rows[1].period, '1 month');
  assert.equal(rows[1].from, 12);
});

test('a fund counts as close only past half of the way, and never when it is in a dip, over its target, rising or without a price', () => {
  const dip = fund({ ticker: 'DIP', month: -13 });
  assert.deepEqual(near([
    fund({ ticker: 'HALF', month: -6 }),
    dip,
    fund({ ticker: 'OVER', month: -11, status: 'Above target' }),
    fund({ ticker: 'RISE', month: 8, quarter: 20 }),
    fund({ ticker: 'NONE', price: null, month: -11 }),
    fund({ ticker: 'NEW', month: null, quarter: null }),
  ], [dip]), []);
  // each group has its own first level: 7% over a month is Good for the core
  assert.equal(near([fund({ ticker: 'CORE', sleeve: 'Core', month: -5 })])[0]?.from, 7);
});

test('the month whose bonus is used, the month after, and the day the next bonus opens, over a year\'s end too', () => {
  assert.deepEqual(bonusMonth('2026-12'), { month: 'December', next: 'January', opens: '2027-01-01' });
  assert.deepEqual(bonusMonth('2027-02'), { month: 'February', next: 'March', opens: '2027-03-01' });
});

test('what the fees took: the fees of the owned funds\' orders, and the gain before them', () => {
  const figures = /** @type {any} */ ({ gain: 49.35, funds: [{ ticker: 'AAA', shares: 3 }, { ticker: 'BBB', shares: 1 }, { ticker: 'CCC', shares: 0 }] });
  const buys = [{ ticker: 'AAA', fee: 4 }, { ticker: 'AAA', fee: '4' }, { ticker: 'BBB' }, { ticker: 'ZZZ', fee: 9 }];
  assert.deepEqual(feeParts(figures, buys), { orders: 3, fees: 8, before: 57.35 });
  assert.equal(feeParts(/** @type {any} */ ({ gain: null, funds: [] }), buys), null, 'no gain, nothing to split');
  assert.equal(feeParts(figures, [{ ticker: 'AAA', fee: 0 }]), null, 'no fee paid, nothing to say');
});

test('the best three and the worst three once there are more than six; every fund, in rank, until then', () => {
  const rows = [5, -1, 9, 2, -7, 4, 0].map((amount) => ({ amount }));
  const seven = bestAndWorst(rows);
  assert.equal(seven.cut, true);
  assert.deepEqual(seven.rows.map((r) => r.amount), [9, 5, 4, 0, -1, -7]);
  const six = bestAndWorst(rows.slice(0, 6));
  assert.equal(six.cut, false);
  assert.deepEqual(six.rows.map((r) => r.amount), [9, 5, 4, 2, -1, -7]);
  assert.deepEqual(bestAndWorst([]), { cut: false, rows: [] });
});

/** How close a label's box comes to a line through these points. */
function gapTo(/** @type {{ x: number, y: number }} */ spot, /** @type {Array<{ x: number, y: number }>} */ points, w = 42) {
  let gap = Infinity;
  for (let i = 1; i < points.length; i++) for (let t = 0; t <= 1; t += 0.02) {
    const x = points[i - 1].x + (points[i].x - points[i - 1].x) * t, y = points[i - 1].y + (points[i].y - points[i - 1].y) * t;
    const dx = Math.max(spot.x - w / 2 - x, 0, x - (spot.x + w / 2)), dy = Math.max(spot.y - 10 - y, 0, y - (spot.y + 3));
    gap = Math.min(gap, Math.hypot(dx, dy));
  }
  return gap;
}

test('a purchase\'s label keeps off the price line and the average cost: above, below, or further out', () => {
  const box = { width: 353, height: 196 };
  // a peak: over the mark is clear
  const peak = [{ x: 0, y: 160 }, { x: 170, y: 80 }, { x: 335, y: 160 }];
  assert.ok(labelSpot(peak[1], { ...box, points: peak }).y < 80);
  // a trough: above it the line closes in, so the label goes under
  const trough = [{ x: 140, y: 20 }, { x: 170, y: 120 }, { x: 200, y: 20 }];
  assert.ok(labelSpot(trough[1], { ...box, points: trough }).y > 120);
  // a steep fall crosses both the usual places: the label still ends up clear of the line
  const fall = [{ x: 0, y: 34 }, { x: 150, y: 60 }, { x: 170, y: 100 }, { x: 190, y: 140 }, { x: 335, y: 162 }];
  const spot = labelSpot(fall[2], { ...box, points: fall });
  assert.ok(gapTo(spot, fall) >= 4, `${JSON.stringify(spot)} is ${gapTo(spot, fall)} from the line`);
  // the average cost runs just over the mark: the label is not written across it
  const flat = [{ x: 0, y: 120 }, { x: 170, y: 120 }, { x: 335, y: 120 }];
  const under = labelSpot(flat[1], { ...box, points: flat, levels: [106] });
  assert.ok(under.y - 10 > 106 || under.y + 3 < 106, JSON.stringify(under));
  assert.ok(gapTo(under, flat) >= 4);
});

test('a label stays inside the picture and off its plates', () => {
  const points = [{ x: 0, y: 100 }, { x: 335, y: 40 }], box = { width: 353, height: 196 };
  const first = labelSpot(points[0], { ...box, points });
  // the picture runs to the card's edges, so the word keeps the plates' own distance from them
  assert.ok(first.x - 21 >= 10, JSON.stringify(first));
  const plate = { left: 250, right: 341, top: 2, bottom: 24 }, last = labelSpot(points[1], { ...box, points, plates: [plate] });
  assert.ok(last.x + 21 <= 343, JSON.stringify(last));
  assert.ok(last.x + 21 <= plate.left || last.x - 21 >= plate.right || last.y - 10 >= plate.bottom || last.y + 3 <= plate.top, JSON.stringify(last));
});

test('"Put in" is written clear of the gain line: on its usual side, on the other, or further along', () => {
  const size = { width: 353, height: 104 };
  /** @param {number[]} gains */
  const drawn = (gains) => {
    const g = gainLine(gains.map((v, i) => ({ date: `2027-02-${String(i + 1).padStart(2, '0')}`, value: 1000 + v, putIn: 1000 })), Infinity, size);
    assert.ok(g);
    return { ...g, gap: gapTo({ x: g.label.x + 17, y: g.label.y }, g.points, 34) };
  };
  // mostly a gain, but a loss first: the usual side is under the level line, where the line runs
  const dip = drawn([-10, -2, 4, 5, 8, 20]);
  assert.ok(dip.gap >= 2.5, `${dip.gap} from the line`);
  assert.ok(dip.label.y < dip.zero, 'over the level line');
  // mostly a loss, but a gain first
  const rise = drawn([10, 2, -4, -5, -8, -20]);
  assert.ok(rise.gap >= 2.5, `${rise.gap} from the line`);
  assert.ok(rise.label.y > rise.zero, 'under the level line');
  // the line crosses both sides at the start: the name moves along
  const both = drawn([9, -9, 9, -9, 9, -9, 9, -9, 9, -9, 9, -9, 4, 12, 14, 15, 15, 16, 16, 17, 18, 18, 19, 20]);
  assert.ok(both.gap >= 2.5, `${both.gap} from the line`);
  assert.ok(both.label.x > 0 && both.label.x + 34 <= both.end.x);
});

test('one scale for a fund\'s share wherever it is drawn: the target sits in the middle, and a share past twice its target fills the bar', () => {
  assert.equal(shareScale({ weight: 3, target: 2 }), 4);
  assert.equal(shareScale({ weight: 35.3, target: 30 }), 60);
  assert.equal(shareScale({ weight: 9, target: 2 }), 9);
  assert.equal(shareScale({ weight: 4, target: 0 }), 4);
});

test('the funds to review are those whose two price sources differ; a corrected past close asks nothing', () => {
  assert.deepEqual(reviewFunds({ review: [{ symbol: 'IDX', reason: 'bar-changed' }, { symbol: 'AAA', reason: 'cross-check' }, { symbol: 'AAA', reason: 'cross-check' }, { symbol: 'BBB', reason: 'bar-changed' }] }), ['AAA']);
  assert.deepEqual(reviewFunds({}), []);
  assert.deepEqual(reviewFunds(null), []);
});

