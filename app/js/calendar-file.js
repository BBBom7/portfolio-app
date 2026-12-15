/**
 * The calendar file Info offers: one repeating event that reminds the owner when the buying window opens. A web
 * app cannot add an event to Calendar itself, so it hands over a file to open once. The event is in London time,
 * as the window is, so it stays right through both countries' clock changes. It names no amount and no fund.
 *
 * @module app/calendar-file
 */

export const FILE_NAME = 'CapitalOS-buying-window.ics';

/**
 * Lines are at most 75 bytes; a longer one continues on the next line after one space.
 * @param {string} line
 * @returns {string[]}
 */
function fold(line) {
  /** @param {string} s */
  const bytes = (s) => new TextEncoder().encode(s).length;
  const out = [];
  let rest = line;
  while (bytes(rest) > 75) {
    let cut = 75;
    while (bytes(rest.slice(0, cut)) > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ' ' + rest.slice(cut);
  }
  out.push(rest);
  return out;
}

/** The text of the file: fixed, so adding it twice replaces the event rather than doubling it. */
export function buyingWindowIcs() {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CapitalOS//Buying window//EN',
    'CALSCALE:GREGORIAN',
    // London's own clock: summer time from the last Sunday of March, winter time from the last Sunday of October
    'BEGIN:VTIMEZONE',
    'TZID:Europe/London',
    'BEGIN:DAYLIGHT',
    'TZOFFSETFROM:+0000',
    'TZOFFSETTO:+0100',
    'TZNAME:BST',
    'DTSTART:19700329T010000',
    'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
    'END:DAYLIGHT',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0100',
    'TZOFFSETTO:+0000',
    'TZNAME:GMT',
    'DTSTART:19701025T020000',
    'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    'UID:buying-window-opens@capitalos',
    'DTSTAMP:20261215T000000Z',
    'SUMMARY:CapitalOS: buying window opens',
    'DESCRIPTION:The buying window opens at 14:30 London time. There is no window on a London market holiday. Open CapitalOS for the order tickets.',
    // the first day is a Friday the 1st: a day the rule below picks itself
    'DTSTART;TZID=Europe/London:20270101T142500',
    'DTEND;TZID=Europe/London:20270101T161500',
    // weekdays among the first seven days of each month
    'RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYMONTHDAY=1,2,3,4,5,6,7',
    'TRANSP:TRANSPARENT',
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    'DESCRIPTION:CapitalOS: buying window opens',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.flatMap(fold).join('\r\n') + '\r\n';
}
