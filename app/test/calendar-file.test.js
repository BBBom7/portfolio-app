// The calendar file Info offers: one repeating event for the buying window, which a web app cannot add itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buyingWindowIcs, FILE_NAME } from '../js/calendar-file.js';

const text = buyingWindowIcs();
const lines = text.split('\r\n');
const event = lines.slice(lines.indexOf('BEGIN:VEVENT'), lines.indexOf('END:VEVENT') + 1);

test('the file is a calendar of one event, with the line ends and the version the standard asks for', () => {
  assert.equal(lines[0], 'BEGIN:VCALENDAR');
  assert.equal(lines.at(-2), 'END:VCALENDAR');
  assert.equal(lines.at(-1), '', 'the last line must end with a line end');
  assert.ok(lines.includes('VERSION:2.0'));
  assert.ok(lines.some((l) => l.startsWith('PRODID:')));
  assert.equal(text.match(/BEGIN:VEVENT/g)?.length, 1);
  assert.equal(/(?<!\r)\n/.test(text), false, 'a bare line feed');
  assert.equal(FILE_NAME, 'CapitalOS-buying-window.ics');
});

test('the event: 14:25 London time, repeating on weekdays among the first seven days of each month, alerting at the start', () => {
  assert.ok(event.includes('SUMMARY:CapitalOS: buying window opens'));
  assert.ok(event.includes('DTSTART;TZID=Europe/London:20270101T142500'));
  assert.ok(event.includes('DTEND;TZID=Europe/London:20270101T161500'), 'the window closes at 16:15');
  assert.ok(event.includes('RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYMONTHDAY=1,2,3,4,5,6,7'));
  const alarm = event.slice(event.indexOf('BEGIN:VALARM'), event.indexOf('END:VALARM') + 1);
  assert.ok(alarm.includes('TRIGGER:PT0M'));
  assert.ok(alarm.includes('ACTION:DISPLAY'));
  assert.ok(alarm.some((l) => l.startsWith('DESCRIPTION:')), 'a display alarm needs a description');
});

test('the first day of the event is itself a day the rule picks, so no calendar adds or drops an extra one', () => {
  const start = /DTSTART;TZID=Europe\/London:(\d{4})(\d{2})(\d{2})T/.exec(text);
  assert.ok(start);
  const at = new Date(Date.UTC(Number(start[1]), Number(start[2]) - 1, Number(start[3])));
  assert.ok(at.getUTCDate() <= 7);
  assert.ok(at.getUTCDay() >= 1 && at.getUTCDay() <= 5);
});

test('the file names London\'s clock changes itself, so 14:25 stays London time all year', () => {
  const zone = lines.slice(lines.indexOf('BEGIN:VTIMEZONE'), lines.indexOf('END:VTIMEZONE') + 1);
  assert.ok(zone.includes('TZID:Europe/London'));
  assert.ok(zone.includes('RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU'));
  assert.ok(zone.includes('RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU'));
  assert.ok(zone.includes('TZOFFSETTO:+0100') && zone.includes('TZOFFSETTO:+0000'));
});

test('it carries no amount, no fund and nothing personal, and every line fits the 75 bytes a calendar reads', () => {
  assert.doesNotMatch(text, /\$|%|DEM[A-Z]|\d{3,}\.\d\d/);
  for (const line of lines) assert.ok(Buffer.byteLength(line) <= 75, `too long: ${line}`);
  // the same file every time, so adding it twice replaces rather than doubles
  assert.equal(buyingWindowIcs(), text);
  assert.match(text, /UID:[a-z0-9-]+@capitalos\r\n/);
});

test('a calendar cannot skip London\'s market holidays, so the event says there is no window on one', () => {
  const unfolded = text.replace(/\r\n /g, '');
  assert.match(unfolded, /\r\nDESCRIPTION:The buying window opens at 14:30 London time\. There is no window on a London market holiday\./);
});
