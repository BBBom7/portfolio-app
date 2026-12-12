// The seven days of the buying window, as the day-marks draw them. Made-up dates; the holidays are passed in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buyingWindow } from '../js/window.js';

const NEW_YEAR = ['2027-01-01'];
const kinds = (/** @type {ReturnType<typeof buyingWindow>} */ w) => w.days.map((d) => d.kind);

test('on a buying day: closed days, then today, then the sessions still to come', () => {
  const w = buyingWindow('2027-01-04', NEW_YEAR);
  assert.equal(w.ym, '2027-01');
  assert.deepEqual(w.days.map((d) => d.date), ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07']);
  assert.deepEqual(w.days.map((d) => d.day), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(w.days.map((d) => d.letter), ['F', 'S', 'S', 'M', 'T', 'W', 'T']);
  assert.deepEqual(kinds(w), ['closed', 'closed', 'closed', 'today', 'open', 'open', 'open']);
  assert.equal(w.caption, 'January. London is closed on the 1st and the weekend.');
  assert.equal(w.label, 'January 1 to 7. London is closed on the 1st and the weekend. Today is Monday the 4th, a buying day.');
});

test('sessions that have gone by are told apart from the ones still to come', () => {
  assert.deepEqual(kinds(buyingWindow('2027-01-06', NEW_YEAR)), ['closed', 'closed', 'closed', 'past', 'past', 'today', 'open']);
});

test('on a closed day inside the window, the next session is the one marked', () => {
  const w = buyingWindow('2027-01-02', NEW_YEAR);
  assert.deepEqual(kinds(w), ['closed', 'closed', 'closed', 'next', 'open', 'open', 'open']);
  assert.equal(w.label, 'January 1 to 7. London is closed on the 1st and the weekend. The next buying day is Monday the 4th.');
});

test('after the 7th the window shown is next month\'s, with its first session marked', () => {
  const w = buyingWindow('2026-12-12', NEW_YEAR);
  assert.equal(w.ym, '2027-01');
  assert.deepEqual(kinds(w), ['closed', 'closed', 'closed', 'next', 'open', 'open', 'open']);
  const feb = buyingWindow('2027-01-08', NEW_YEAR);
  assert.equal(feb.ym, '2027-02');
  assert.deepEqual(feb.days.map((d) => d.letter), ['M', 'T', 'W', 'T', 'F', 'S', 'S']);
  assert.deepEqual(kinds(feb), ['next', 'open', 'open', 'open', 'open', 'closed', 'closed']);
  assert.equal(feb.caption, 'February. London is closed on the weekend.');
});

test('when no session is left in the window, no day is marked', () => {
  const w = buyingWindow('2027-03-07', []);
  assert.equal(w.ym, '2027-03');
  assert.deepEqual(kinds(w), ['past', 'past', 'past', 'past', 'past', 'closed', 'closed']);
  assert.equal(w.label, 'March 1 to 7. London is closed on the weekend. No session is left in this window.');
});

test('two holidays in one window are both named', () => {
  const w = buyingWindow('2026-04-01', ['2026-04-03', '2026-04-06']);
  assert.deepEqual(kinds(w), ['today', 'open', 'closed', 'closed', 'closed', 'closed', 'open']);
  assert.equal(w.caption, 'April. London is closed on the 3rd, the 6th and the weekend.');
});

test('a holiday that falls on the weekend is not named twice', () => {
  assert.equal(buyingWindow('2027-05-03', ['2027-05-01', '2027-05-03']).caption, 'May. London is closed on the 3rd and the weekend.');
});

test('a named month is shown whatever the date: a late month shows its own window, all gone by', () => {
  const late = buyingWindow('2027-02-10', [], '2027-02');
  assert.equal(late.ym, '2027-02');
  assert.deepEqual(kinds(late), ['past', 'past', 'past', 'past', 'past', 'closed', 'closed']);
  assert.equal(late.label, 'February 1 to 7. London is closed on the weekend. No session is left in this window.');
  // done early in the month: next month's window, with its first session marked
  const next = buyingWindow('2027-02-03', [], '2027-03');
  assert.equal(next.ym, '2027-03');
  assert.deepEqual(kinds(next), ['next', 'open', 'open', 'open', 'open', 'closed', 'closed']);
  assert.equal(next.nextDay, 'Monday, 01 Mar 2027');
  assert.equal(buyingWindow('2027-03-07', []).nextDay, null);
  assert.throws(() => buyingWindow('2027-02-10', [], 'March'), /month/);
});

test('a date that is not a date is refused', () => {
  assert.throws(() => buyingWindow('today', []), /date/);
});
