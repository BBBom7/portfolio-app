// How a span of days is named under a line (B, 18 Dec 2026): a span that crosses a year names the years.
import test from 'node:test';
import assert from 'node:assert/strict';
import { daySpan } from '../js/format.js';

test('a span inside one year is two short days; one that crosses a year names both years', () => {
  assert.deepEqual(daySpan('2026-12-10', '2026-12-17'), ['10 Dec', '17 Dec']);
  // a year's span would otherwise read as one day to the next
  assert.deepEqual(daySpan('2025-12-16', '2026-12-17'), ['16 Dec 2025', '17 Dec 2026']);
  assert.deepEqual(daySpan('2026-12-30', '2027-01-04'), ['30 Dec 2026', '04 Jan 2027']);
});
