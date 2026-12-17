// The parts of the views that decide something without drawing: when a pulled sheet closes, how a gap is worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settle } from '../js/views/sheet.js';
import { gapText, gapSide, barScale } from '../js/views/bars.js';
import { focusAt } from '../js/views/dips.js';
import { FAMILY, familyName, familyVars, familyRows } from '../js/views/families.js';
import { extraLine, noExtraReason, stepsLine } from '../js/views/gauge.js';
import { newOrderLine, noOrderLine, footerLine } from '../js/views/tickets.js';
import { valueBox, VALUE_LINE_DAYS } from '../js/views/charts.js';
import { moveOver, dayTitle } from '../js/views/today.js';
import { linePath } from '../js/chart.js';
import { moves } from '../../engine/index.js';

test('a sheet let go closes when it is more than 30% of the way down, or flicked down, and otherwise goes back', () => {
  assert.equal(settle({ dy: 0, vy: 0, height: 600 }), 'stay');
  assert.equal(settle({ dy: 180, vy: 0, height: 600 }), 'stay');     // exactly 30% is not more than 30%
  assert.equal(settle({ dy: 181, vy: 0, height: 600 }), 'close');
  assert.equal(settle({ dy: 60, vy: 0.6, height: 600 }), 'close');   // a flick
  assert.equal(settle({ dy: 60, vy: 0.4, height: 600 }), 'stay');    // too slow to be one
  assert.equal(settle({ dy: 20, vy: 3, height: 600 }), 'stay');      // a twitch, not a pull
  assert.equal(settle({ dy: 60, vy: -2, height: 600 }), 'stay');     // moving back up
});

test('a gap is said in whole dollars, under or over the target; within 50 cents it is on target', () => {
  assert.equal(gapText(215.4), '$215 under target');
  assert.equal(gapText(-288.2), '$288 over target');
  assert.equal(gapText(0.49), 'On target');
  assert.equal(gapText(-0.49), 'On target');
  assert.equal(gapText(null), '');
  assert.equal(gapText(Number.NaN), '');
});

test('the bars in one list share a scale a little past the largest weight or target', () => {
  assert.ok(Math.abs(barScale([{ weight: 45, target: 40 }, { weight: 5, target: 10 }]) - 49.5) < 1e-9);
  assert.equal(barScale([]), 0);
});

test('a dip says the most extra it suggests, or that it suggests none', () => {
  assert.equal(extraLine(/** @type {any} */ ({ no_extra: false, range_high: 750 })), 'Extra up to $750');
  assert.equal(extraLine(/** @type {any} */ ({ no_extra: true, range_high: 0, capped: true, cap_usd: 120, weight: 19 })), 'No extra: near twice its target');
});

test('why a dip suggests no extra: near twice its target, nothing owned yet, or an amount too small', () => {
  assert.equal(noExtraReason({ capped: true, cap_usd: 120, weight: 19, base_high: 750 }), 'near twice its target');
  assert.equal(noExtraReason({ capped: true, cap_usd: 0, weight: 0, base_high: 750 }), 'nothing is owned yet');
  assert.equal(noExtraReason({ capped: false, cap_usd: null, weight: 5, base_high: 140 }), 'the amount is too small');
});

const DIP = { t1: 10, t2: 15, t3: 22, set_by: '1m', set_drop: 15.7, level: 2 };

test('the line under a dip\'s steps says the drop, its period and where the next level starts', () => {
  assert.equal(stepsLine(/** @type {any} */ (DIP)), 'Down 15.7% over a month. Next level, Exceptional, at 22%.');
  assert.equal(stepsLine(/** @type {any} */ ({ ...DIP, level: 1, set_drop: 10 })), 'Down 10% over a month. Next level, Very good, at 15%.');
  assert.equal(stepsLine(/** @type {any} */ ({ ...DIP, set_by: '3m', set_drop: 24.26, level: 2 })), 'Down 24.3% over three months. Next level, Exceptional, at 33%.');
  assert.equal(stepsLine(/** @type {any} */ ({ ...DIP, level: 3, set_drop: 31 })), 'Down 31% over a month. The deepest level.');
});

const TOTAL = { amount: 1000, spend: 978.15, fees: 6, left: 15.85, orders: 3 };

test('an order at IBKR\'s price says the new order, its cost, the order it replaces, and that the month\'s amount still covers it', () => {
  const planned = { shares: 2, limit: 215.05, cost: 430.1 };
  assert.deepEqual(newOrderLine({ shares: 2, limit: 217.4, cost: 434.8 }, planned, TOTAL, 1000),
    { lead: 'New order: ', order: '2 shares at 217.40', rest: ', $434.80 (was 2 at 215.05). Still within this month\u2019s $1,000.' });
  assert.deepEqual(newOrderLine({ shares: 1, limit: 217.4, cost: 217.4 }, planned, TOTAL, 1000),
    { lead: 'New order: ', order: '1 share at 217.40', rest: ', $217.40 (was 2 at 215.05). Still within this month\u2019s $1,000.' });
  // an amount that is not whole dollars is said to the cent
  assert.equal(newOrderLine({ shares: 3, limit: 140, cost: 420 }, planned, TOTAL, 1250.5)?.rest, ', $420.00 (was 2 at 215.05). Still within this month\u2019s $1,250.50.');
  // the month's amount is the month's own: with one order already filled, the total's amount is only what is left
  assert.equal(newOrderLine({ shares: 3, limit: 140, cost: 420 }, planned, { ...TOTAL, amount: 654.64 }, 1000)?.rest, ', $420.00 (was 2 at 215.05). Still within this month\u2019s $1,000.');
  // the last sentence is said only when the engine's total says so
  assert.equal(newOrderLine({ shares: 1, limit: 217.4, cost: 217.4 }, planned, { ...TOTAL, left: -0.01 }, 1000)?.rest, ', $217.40 (was 2 at 215.05).');
  assert.equal(newOrderLine({ shares: 1, limit: 217.4, cost: 217.4 }, planned, undefined, 1000)?.rest, ', $217.40 (was 2 at 215.05).');
  assert.equal(newOrderLine({ shares: 1, limit: 217.4, cost: 217.4 }, planned, TOTAL, null)?.rest, ', $217.40 (was 2 at 215.05).');
  // a fund that was not on the planned list replaces nothing
  assert.equal(newOrderLine({ shares: 1, limit: 217.4, cost: 217.4 }, null, TOTAL, 1000)?.rest, ', $217.40. Still within this month\u2019s $1,000.');
  // the same order as planned is not a new order, and neither is nothing to buy
  assert.equal(newOrderLine({ shares: 2, limit: 215.05, cost: 430.1 }, planned, TOTAL, 1000), null);
  assert.equal(newOrderLine({ shares: 0, limit: 500, cost: 0 }, planned, TOTAL, 1000), null);
  // the old words are gone
  for (const text of Object.values(newOrderLine({ shares: 1, limit: 217.4, cost: 217.4 }, planned, TOTAL, 1000) ?? {})) assert.doesNotMatch(text, /sized|budget/i);
});

test('an order that another fund\'s price took off the list says so, with the order it was', () => {
  assert.deepEqual(noOrderLine({ shares: 23, limit: 9.13, cost: 209.99 }), { lead: 'Nothing to buy now ', order: '', rest: '(was 23 at 9.13).' });
  assert.equal(noOrderLine({ shares: 1, limit: 215.05, cost: 215.05 })?.rest, '(was 1 at 215.05).');
  // nothing was planned, so nothing was taken away
  assert.equal(noOrderLine(null), null);
  assert.equal(noOrderLine({ shares: 0, limit: 9.13, cost: 0 }), null);
});

test('the line under the tickets says what is left to place, what is filled, and what is left over this month', () => {
  const two = { amount: 1000, spend: 644.79, fees: 4, left: 5.85, orders: 2 };
  assert.equal(footerLine(two, 1), '2 orders to place, $648.79 with fees. 1 filled. $5.85 left over this month.');
  assert.equal(footerLine({ ...TOTAL, spend: 983.45, left: 10.55 }, 0), '3 orders to place, $989.45 with fees. $10.55 left over this month.');
  assert.equal(footerLine({ ...two, orders: 1 }, 2), '1 order to place, $648.79 with fees. 2 filled. $5.85 left over this month.');
  // nothing left to place: only what is filled is said
  assert.equal(footerLine({ ...two, orders: 0, spend: 0, fees: 0 }, 3), '3 filled.');
  assert.equal(footerLine(undefined, 3), '3 filled.');
  assert.equal(footerLine(undefined, 0), '');
  assert.equal(footerLine({ ...two, orders: 0 }, 0), '');
});

// The value line (B, 12 Dec 2026): a loss of a few dollars is drawn small, and the line waits for a week of prices.
test('a small gap between the value and what was put in is drawn small, and a wide one fills the drawing', () => {
  // two days, 79 dollars under the 5,000 put in: 1.6%
  const points = [{ value: 5000.5, putIn: 5000 }, { value: 4921, putIn: 5000 }];
  const box = valueBox(points);
  assert.ok(box.max - box.min >= 500.05 - 1e-9, 'the scale spans at least a tenth of the largest value');
  const y = (/** @type {number} */ v) => linePath([v], box).points[0].y;
  const inner = box.height - 2 * box.pad;
  assert.ok(Math.abs(y(4921) - y(5000)) / inner <= 0.16, 'the 79 dollar gap takes at most 16% of the height');
  // a wide range is drawn as it is, from the bottom edge to the top
  const wide = valueBox([{ value: 1000, putIn: 1000 }, { value: 6000, putIn: 5000 }]);
  assert.deepEqual([wide.min, wide.max], [1000, 6000]);
  assert.equal(VALUE_LINE_DAYS, 5);
});

// Portfolio's rows (B, 13 Dec 2026): each row's gap is a tag, drawn by the side of its target the holding is on.
test('a gap\'s side: under its target (the side the monthly money goes to), over it, or on it within half a dollar', () => {
  assert.equal(gapSide(214.4), 'under');
  assert.equal(gapSide(-0.6), 'over');
  assert.equal(gapSide(0.49), 'on');
  assert.equal(gapSide(-0.49), 'on');
  for (const nothing of [null, undefined, Number.NaN, Infinity]) assert.equal(gapSide(nothing), null);
  // the tag's words and its side agree
  assert.match(gapText(214.4), /under target$/);
  assert.match(gapText(-0.6), /over target$/);
  assert.equal(gapText(0.49), 'On target');
});

// Dips (B, 13 Dec 2026): the ink card follows the reader down the page.
test('the dip in view: the card under a line 40% down the screen, the first at the top of the page, the last at its foot', () => {
  const screen = { height: 800, atTop: false, atFoot: false };   // the line is at 320
  const cards = [{ top: -500, bottom: 100 }, { top: 112, bottom: 700 }, { top: 712, bottom: 1300 }];
  assert.equal(focusAt(cards, screen), 1, 'the second card covers the line');
  assert.equal(focusAt([{ top: -500, bottom: 330 }, { top: 342, bottom: 900 }], screen), 0, 'the first card still covers the line');
  // the line falls in the gap between two cards: the nearer one
  assert.equal(focusAt([{ top: -500, bottom: 310 }, { top: 326, bottom: 900 }], screen), 1);
  assert.equal(focusAt([{ top: -500, bottom: 316 }, { top: 328, bottom: 900 }], screen), 0);
  // at the top of the page the deepest dip, first in the list; at the foot the last, however short it is
  assert.equal(focusAt(cards, { ...screen, atTop: true }), 0);
  assert.equal(focusAt(cards, { ...screen, atFoot: true }), 2);
  assert.equal(focusAt(cards, { ...screen, atTop: true, atFoot: true }), 0, 'a page too short to scroll keeps the first');
  assert.equal(focusAt([{ top: 900, bottom: 1500 }], screen), 0, 'one dip is always the one');
  assert.equal(focusAt([], screen), -1);
});

// Portfolio's families (B, 13 Dec 2026): a family's color follows its sleeve key, so a renamed sleeve keeps its color.
test('a family\'s color follows its sleeve key, never its label or its place; a fund in no sleeve is drawn plain', () => {
  assert.deepEqual(FAMILY, { Core: 'core', Growth: 'growth', Theme: 'theme' });
  assert.equal(familyName('Theme'), 'theme');
  for (const stray of ['Ideas', 'theme', '', 'constructor', 'toString']) assert.equal(familyName(stray), 'other', stray);
  assert.deepEqual(familyVars('Growth'), {
    '--family': 'var(--family-growth)', '--family-deep': 'var(--family-growth-deep)', '--family-tint': 'var(--family-growth-tint)', '--family-ink': 'var(--family-growth-ink)',
  });
});

test('the families come from the result: each sleeve\'s weight, target and gap, its funds behind it, and the funds in no family set apart', () => {
  const result = /** @type {any} */ ({
    summary: [{ total: 1000 }],
    sleeves: [{ sleeve: 'Wide', weight: 50, target: 60, value: 500 }, { sleeve: 'Soft', weight: 40, target: 40, value: 400 }, { sleeve: 'Ideas', weight: 0, target: 0, value: 0 }],
    positions: [
      { ticker: 'AAA', label: 'A fund', sleeve: 'Core', weight: 30, target: 35, value: 300 }, { ticker: 'BBB', label: '', sleeve: 'Core', weight: 20, target: 25, value: 200 },
      { ticker: 'CCC', label: 'C fund', sleeve: 'Growth', weight: 40, target: 40, value: 400 }, { ticker: 'LOOS', label: 'Loose', sleeve: 'Odd', weight: 10, target: 0, value: 100 },
    ],
  });
  const { rows, other } = familyRows(result, [{ key: 'Core', label: 'Wide' }, { key: 'Growth', label: 'Soft' }, { key: 'Theme', label: 'Ideas' }]);
  assert.deepEqual(rows.map((r) => [r.key, r.label, r.weight, r.target, r.gapUsd, r.count]), [['Core', 'Wide', 50, 60, 100, 2], ['Growth', 'Soft', 40, 40, 0, 1], ['Theme', 'Ideas', 0, 0, 0, 0]]);
  assert.deepEqual(rows[0].behind().inputs, [['Value', '$500.00'], ['Weight', '50.0%'], ['Target', '60.0%'], ['Gap', '$100 under target'], ['AAA A fund', '$300.00, 30.0%'], ['BBB', '$200.00, 20.0%']]);
  assert.equal(rows[0].behind().rule, 'sleeves');
  assert.equal(rows[0].behind().note, undefined);
  // with the close named, the sheet says its money is at that close, as the weights and gaps are (17 Dec 2026, review I1):
  // beside fund cards at the live prices, an unlabeled close value read as the same fund at two prices
  const named = familyRows(result, [{ key: 'Core', label: 'Wide' }, { key: 'Growth', label: 'Soft' }, { key: 'Theme', label: 'Ideas' }], '2026-12-16');
  assert.deepEqual(named.rows[0].behind().inputs[0], ['Value at the 16 Dec close', '$500.00']);
  assert.equal(named.rows[0].behind().note, 'Values, weights and gaps at the 16 Dec close, as the orders use them.');
  assert.deepEqual(other, { weight: 10, target: 0 });
  // with nothing bought there is no gap to say; with every fund in a family, nothing is set apart
  const empty = familyRows({ ...result, summary: [{ total: 0 }], positions: result.positions.slice(0, 3) });
  assert.deepEqual(empty.rows.map((r) => r.gapUsd), [null, null, null]);
  assert.equal(empty.other, null);
  assert.deepEqual(empty.rows.map((r) => r.key), ['Core', 'Growth', 'Theme']);   // the engine's own order when no labels are given
});

// Today's two moves (rule 12; B, 16 Dec 2026): both end on the latest stored close, so "today" and "this month"
// are said only while that close is today's and this month's.
/**
 * The two labels on a date, when these are the stored closes.
 * @param {string} today
 * @param {string[]} closes
 */
const labels = (today, closes) => {
  const m = moves({ points: closes.map((date) => ({ date, value: 100, putIn: 0 })), purchases: [] });
  return [m.day && moveOver('day', m.day.to, today), m.month && moveOver('month', m.month.to, today)];
};

test('the day\'s move says "today" when its close is dated today, and names the close from the next morning', () => {
  const closes = ['2026-11-30', '2026-12-15', '2026-12-16'];
  assert.deepEqual(labels('2026-12-16', closes), ['today', 'this month']);
  assert.deepEqual(labels('2026-12-17', closes), ['on 16 Dec', 'this month']);
});

test('over a weekend the day\'s move names Friday\'s close, and on Monday until Monday\'s close arrives', () => {
  const closes = ['2026-11-30', '2026-12-17', '2026-12-18'];
  for (const today of ['2026-12-19', '2026-12-20', '2026-12-21']) assert.deepEqual(labels(today, closes), ['on 18 Dec', 'this month'], today);
  assert.deepEqual(labels('2026-12-21', [...closes, '2026-12-21']), ['today', 'this month']);
});

test('on a London holiday the day\'s move names the last session\'s close', () => {
  // Christmas Day, the weekend after it, and the Monday given for Boxing Day
  const closes = ['2026-11-30', '2026-12-23', '2026-12-24'];
  for (const today of ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28']) assert.deepEqual(labels(today, closes), ['on 24 Dec', 'this month'], today);
});

test('from the 1st to the 3rd, a month with no close yet names the month before', () => {
  // January 2027 opens on a holiday and a weekend: its first close is Monday the 4th
  const closes = ['2026-11-30', '2026-12-30', '2026-12-31'];
  for (const today of ['2027-01-01', '2027-01-02', '2027-01-03']) assert.deepEqual(labels(today, closes), ['on 31 Dec', 'in December'], today);
  assert.deepEqual(labels('2027-01-04', closes), ['on 31 Dec', 'in December'], 'the morning of the 4th');
  assert.deepEqual(labels('2027-01-04', [...closes, '2027-01-04']), ['today', 'this month'], 'once the close of the 4th is in');
});

test('on the 1st to the 3rd, a month is "this month" from its first close on', () => {
  // February 2027 opens on a Monday, so the 1st has a close of its own
  const january = ['2026-12-31', '2027-01-28', '2027-01-29'];
  assert.deepEqual(labels('2027-02-01', january), ['on 29 Jan', 'in January'], 'the morning of the 1st');
  assert.deepEqual(labels('2027-02-01', [...january, '2027-02-01']), ['today', 'this month'], 'the evening of the 1st');
  assert.deepEqual(labels('2027-02-02', [...january, '2027-02-01']), ['on 01 Feb', 'this month']);
  assert.deepEqual(labels('2027-02-03', [...january, '2027-02-01', '2027-02-02']), ['on 02 Feb', 'this month']);
});

test('at year end the dates are compared with their year: the same day or month of another year is not today\'s', () => {
  assert.equal(moveOver('day', '2026-12-16', '2027-12-16'), 'on 16 Dec');
  assert.equal(moveOver('month', '2026-12-31', '2027-12-01'), 'in December');
  assert.equal(moveOver('month', '2026-12-01', '2026-12-31'), 'this month');
  assert.equal(moveOver('month', '2026-12-31', '2027-01-01'), 'in December');
});

test('every month is named in full', () => {
  const names = Array.from({ length: 12 }, (_, i) => moveOver('month', `2026-${String(i + 1).padStart(2, '0')}-15`, '2027-06-15'));
  assert.deepEqual(names, ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m) => `in ${m}`));
});

// The Today tile's title (17 Dec 2026, spec rule 6): with live prices that count, the move is over the live day's
// session, named "Today" while that is the phone's today, by its day otherwise, and by the close it is told against
// when that close is older than the session before. With no live day, rule 12's words.
/**
 * A live value with only what the title reads.
 * @param {string | null} day  the live day
 * @param {string} from        the close the move is told against
 * @param {string} to          the move's last day
 */
const fig = (day, from, to) => /** @type {any} */ ({ day, move: { from, to } });
const HOLIDAYS = ['2026-12-25', '2026-12-28', '2027-01-01'];

test('the Today tile: "Today" on the live day, its date after midnight, and the close it is told against after a missed run', () => {
  assert.equal(dayTitle(fig('2026-12-17', '2026-12-16', '2026-12-17'), '2026-12-17', HOLIDAYS), 'Today');
  assert.equal(dayTitle(fig('2026-12-17', '2026-12-16', '2026-12-17'), '2026-12-18', HOLIDAYS), 'On 17 Dec');
  assert.equal(dayTitle(fig('2026-12-17', '2026-12-15', '2026-12-17'), '2026-12-17', HOLIDAYS), 'Since the 15 Dec close');
  // the session before Monday 04 Jan 2027 is Thursday 31 Dec: New Year's Day is a London holiday and then a weekend
  assert.equal(dayTitle(fig('2027-01-04', '2026-12-31', '2027-01-04'), '2027-01-04', HOLIDAYS), 'Today');
});

test('the Today tile with no live day: rule 12\'s words for the last two closes, set as a title', () => {
  assert.equal(dayTitle(fig(null, '2026-12-15', '2026-12-16'), '2026-12-17', HOLIDAYS), 'On 16 Dec');
  assert.equal(dayTitle(fig(null, '2026-12-15', '2026-12-16'), '2026-12-16', HOLIDAYS), 'Today');
  assert.equal(dayTitle(/** @type {any} */ ({ day: null, move: null }), '2026-12-16', HOLIDAYS), '');
});
