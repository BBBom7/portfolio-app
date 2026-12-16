// London and New York overlap, by date, from the time-zone database. Made-up dates only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionOverlap, zonedInstant, wallClock } from '../chart/session.js';
import { SESSIONS } from '../chart/config.js';

test('winter overlap: both countries on standard time, 18:30 to 20:30 in Muscat', () => {
  assert.deepEqual(sessionOverlap('2027-01-12', 'Asia/Muscat'), {
    start: '18:30', end: '20:30', startUtc: '2027-01-12T14:30:00.000Z', endUtc: '2027-01-12T16:30:00.000Z', minutes: 120,
  });
});

test('summer overlap: both countries on daylight time, 17:30 to 19:30 in Muscat', () => {
  assert.deepEqual(sessionOverlap('2027-07-13', 'Asia/Muscat'), {
    start: '17:30', end: '19:30', startUtc: '2027-07-13T13:30:00.000Z', endUtc: '2027-07-13T15:30:00.000Z', minutes: 120,
  });
});

test('spring weeks when New York has changed its clocks and London has not: 180 minutes', () => {
  assert.deepEqual(sessionOverlap('2027-03-15', 'Asia/Muscat'), {
    start: '17:30', end: '20:30', startUtc: '2027-03-15T13:30:00.000Z', endUtc: '2027-03-15T16:30:00.000Z', minutes: 180,
  });
});

test('autumn week when London has changed back and New York has not: 180 minutes', () => {
  assert.deepEqual(sessionOverlap('2027-11-01', 'Asia/Muscat'), {
    start: '17:30', end: '20:30', startUtc: '2027-11-01T13:30:00.000Z', endUtc: '2027-11-01T16:30:00.000Z', minutes: 180,
  });
});

test('the overlap is the same instants whatever zone it is shown in', () => {
  const o = sessionOverlap('2027-01-12', 'Europe/London');
  assert.deepEqual([o?.start, o?.end, o?.startUtc], ['14:30', '16:30', '2027-01-12T14:30:00.000Z']);
});

test('a wall-clock time converts to its instant in each zone', () => {
  assert.equal(new Date(zonedInstant('2027-01-12', '14:30', 'America/New_York')).toISOString(), '2027-01-12T19:30:00.000Z');
  assert.equal(new Date(zonedInstant('2027-07-13', '08:00', 'Europe/London')).toISOString(), '2027-07-13T07:00:00.000Z');
  assert.equal(wallClock(Date.UTC(2027, 0, 12, 14, 30), 'Asia/Muscat'), '18:30');
});

test('no overlap gives null when one session ends before the other opens', () => {
  const saved = SESSIONS.london.close;
  try {
    SESSIONS.london.close = '09:00';
    assert.equal(sessionOverlap('2027-01-12', 'Asia/Muscat'), null);
  } finally {
    SESSIONS.london.close = saved;
  }
});
