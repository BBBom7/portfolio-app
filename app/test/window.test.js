// The seven days of the buying window, as the day-marks draw them. Made-up dates; the holidays are passed in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buyingWindow, sessionNote } from '../js/window.js';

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
  assert.equal(next.nextDate, '2027-03-01');
  assert.equal(buyingWindow('2027-03-07', []).nextDay, null);
  assert.equal(buyingWindow('2027-03-07', []).nextDate, null);
  assert.throws(() => buyingWindow('2027-02-10', [], 'March'), /month/);
});

// The buying session: 14:30 to 16:15 London time on a day London trades. Shown in Muscat time, which is four
// hours ahead of London in winter and three in summer. Display only.
test('in winter the session is 18:30 to 20:15 in Muscat: before it, during it, and after it', () => {
  // Tuesday 2 Feb 2027. London is on GMT.
  assert.deepEqual(sessionNote('2027-02-02T09:00:00Z', []), { state: 'before', text: 'Opens today at 18:30, Muscat time.', changesAt: '2027-02-02T14:30:00.000Z' });
  assert.deepEqual(sessionNote('2027-02-02T14:29:59Z', [])?.state, 'before');
  assert.deepEqual(sessionNote('2027-02-02T14:30:00Z', []), { state: 'open', text: 'Open now until 20:15, Muscat time.', changesAt: '2027-02-02T16:15:00.000Z' });
  assert.deepEqual(sessionNote('2027-02-02T16:14:59Z', [])?.state, 'open');
  assert.equal(sessionNote('2027-02-02T16:15:00Z', []), null);
  assert.equal(sessionNote('2027-02-02T22:00:00Z', []), null);
});

test('in summer London is an hour ahead, so the session is 17:30 to 19:15 in Muscat', () => {
  // Tuesday 1 Jun 2027. London is on British Summer Time: 14:30 there is 13:30 UTC.
  assert.deepEqual(sessionNote('2027-06-01T08:00:00Z', []), { state: 'before', text: 'Opens today at 17:30, Muscat time.', changesAt: '2027-06-01T13:30:00.000Z' });
  assert.deepEqual(sessionNote('2027-06-01T13:30:00Z', []), { state: 'open', text: 'Open now until 19:15, Muscat time.', changesAt: '2027-06-01T15:15:00.000Z' });
  assert.equal(sessionNote('2027-06-01T15:15:00Z', []), null);
});

// A phone's clock has seconds. The line is the same at :00, :30 and :59 of a minute, in both periods.
test('the line and the moment it changes do not move with the seconds of the clock, in winter or in summer', () => {
  for (const s of ['00', '29', '30', '45', '59']) {
    assert.deepEqual(sessionNote(`2027-02-02T09:00:${s}Z`, []), { state: 'before', text: 'Opens today at 18:30, Muscat time.', changesAt: '2027-02-02T14:30:00.000Z' }, `09:00:${s} GMT`);
    assert.deepEqual(sessionNote(`2027-02-02T14:29:${s}Z`, []), { state: 'before', text: 'Opens today at 18:30, Muscat time.', changesAt: '2027-02-02T14:30:00.000Z' }, `14:29:${s} GMT`);
    assert.deepEqual(sessionNote(`2027-02-02T14:30:${s}Z`, []), { state: 'open', text: 'Open now until 20:15, Muscat time.', changesAt: '2027-02-02T16:15:00.000Z' }, `14:30:${s} GMT`);
    assert.deepEqual(sessionNote(`2027-02-02T16:14:${s}Z`, []), { state: 'open', text: 'Open now until 20:15, Muscat time.', changesAt: '2027-02-02T16:15:00.000Z' }, `16:14:${s} GMT`);
    assert.equal(sessionNote(`2027-02-02T16:15:${s}Z`, []), null, `16:15:${s} GMT`);
    assert.deepEqual(sessionNote(`2027-06-01T08:00:${s}Z`, []), { state: 'before', text: 'Opens today at 17:30, Muscat time.', changesAt: '2027-06-01T13:30:00.000Z' }, `09:00:${s} BST`);
    assert.deepEqual(sessionNote(`2027-06-01T13:29:${s}Z`, []), { state: 'before', text: 'Opens today at 17:30, Muscat time.', changesAt: '2027-06-01T13:30:00.000Z' }, `14:29:${s} BST`);
    assert.deepEqual(sessionNote(`2027-06-01T13:30:${s}Z`, []), { state: 'open', text: 'Open now until 19:15, Muscat time.', changesAt: '2027-06-01T15:15:00.000Z' }, `14:30:${s} BST`);
    assert.deepEqual(sessionNote(`2027-06-01T15:14:${s}Z`, []), { state: 'open', text: 'Open now until 19:15, Muscat time.', changesAt: '2027-06-01T15:15:00.000Z' }, `16:14:${s} BST`);
    assert.equal(sessionNote(`2027-06-01T15:15:${s}Z`, []), null, `16:15:${s} BST`);
  }
  // and to the millisecond, just before each change
  assert.equal(sessionNote('2027-02-02T14:29:59.999Z', [])?.state, 'before');
  assert.equal(sessionNote('2027-06-01T15:14:59.999Z', [])?.text, 'Open now until 19:15, Muscat time.');
});

test('the clocks change on the last Sunday of March: the Friday before is winter time, the Monday after is summer time', () => {
  assert.equal(sessionNote('2027-03-26T15:00:00Z', [])?.text, 'Open now until 20:15, Muscat time.');
  assert.equal(sessionNote('2027-03-29T14:00:00Z', [])?.text, 'Open now until 19:15, Muscat time.');
});

test('there is no session on a weekend or a London holiday, and the day is London\'s own', () => {
  assert.equal(sessionNote('2027-02-06T15:00:00Z', []), null);                 // a Saturday
  assert.equal(sessionNote('2027-02-02T15:00:00Z', ['2027-02-02']), null);     // a holiday
  // 21:00 UTC on a Sunday is already Monday in Muscat, and still Sunday in London: nothing opens "today"
  assert.equal(sessionNote('2027-02-07T21:00:00Z', []), null);
});

test('a date that is not a date is refused', () => {
  assert.throws(() => buyingWindow('today', []), /date/);
});
