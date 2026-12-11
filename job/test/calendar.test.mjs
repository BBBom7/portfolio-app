// Trading days, the day whose close should be available, and the scheduled start times.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addDays, previousTradingDay, expectedCloseDate, plannedStart, localParts } from '../calendar.js';
import { isTradingDay } from '../../engine/index.js';

const { holidays } = JSON.parse(readFileSync(new URL('../holidays-london.json', import.meta.url), 'utf8'));

test('the holiday list covers 2026 to 2028, eight days a year, all weekdays', () => {
  assert.equal(holidays.length, 24);
  for (const y of ['2026', '2027', '2028']) assert.equal(holidays.filter((/** @type {string} */ d) => d.startsWith(y)).length, 8);
  for (const d of holidays) assert.equal(isTradingDay(d), true, `${d} is a weekend`);
});

test('previous trading day skips weekends and holidays', () => {
  assert.equal(previousTradingDay('2027-03-30', holidays), '2027-03-25');   // Easter Monday and Good Friday
  assert.equal(previousTradingDay('2027-03-08', holidays), '2027-03-05');   // a weekend
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
});

test('the close of a trading day is expected from 17:00 London time', () => {
  assert.equal(expectedCloseDate('2027-03-03T16:59:00Z', holidays), '2027-03-02');
  assert.equal(expectedCloseDate('2027-03-03T17:00:00Z', holidays), '2027-03-03');
  // British Summer Time: 16:00 UTC is 17:00 in London.
  assert.equal(expectedCloseDate('2027-06-02T15:59:00Z', holidays), '2027-06-01');
  assert.equal(expectedCloseDate('2027-06-02T16:00:00Z', holidays), '2027-06-02');
});

test('month end: the morning of the first expects the last trading day of the month before', () => {
  // 06:40 in Muscat on Saturday, May 1, 2027 is 02:40 UTC. Friday April 30 is the close.
  assert.equal(expectedCloseDate('2027-05-01T02:40:00Z', holidays), '2027-04-30');
  // Monday, May 3 is a holiday, so Tuesday morning still expects April 30.
  assert.equal(expectedCloseDate('2027-05-04T02:40:00Z', holidays), '2027-04-30');
});

test('holidays: over Christmas the last close stays the expected one', () => {
  assert.equal(expectedCloseDate('2026-12-28T21:10:00Z', holidays), '2026-12-24');
});

test('a late start still expects the close of the day it was meant for', () => {
  // The night run for Wednesday starts at 03:00 UTC on Thursday.
  assert.equal(expectedCloseDate('2027-03-04T03:00:00Z', holidays), '2027-03-03');
});

test('planned start of the night run: the latest Monday to Friday 21:10 in London', () => {
  assert.equal(plannedStart('night', '2027-03-03T21:15:00Z'), '2027-03-03T21:10:00.000Z');
  assert.equal(plannedStart('night', '2027-03-04T03:00:00Z'), '2027-03-03T21:10:00.000Z');
  assert.equal(plannedStart('night', '2027-03-08T09:00:00Z'), '2027-03-05T21:10:00.000Z');
  assert.equal(plannedStart('night', '2027-06-02T20:30:00Z'), '2027-06-02T20:10:00.000Z');   // summer time
});

test('planned start of the morning run: the latest Monday to Saturday 06:40 in Muscat', () => {
  assert.equal(plannedStart('morning', '2027-03-04T02:45:00Z'), '2027-03-04T02:40:00.000Z');
  assert.equal(plannedStart('morning', '2027-03-07T05:00:00Z'), '2027-03-06T02:40:00.000Z');   // Sunday: Saturday's
  assert.equal(plannedStart('morning', '2027-03-04T02:00:00Z'), '2027-03-03T02:40:00.000Z');
});

test('local date and time in a named zone', () => {
  assert.deepEqual(localParts('2027-03-03T21:00:00Z', 'Asia/Muscat'), { date: '2027-03-04', time: '01:00' });
});
