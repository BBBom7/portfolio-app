// Motion (Phase 4, step 9): short, and none at all under Reduce Motion. The upper bound was 300 ms until Phase 12
// (18 Dec 2026), whose brief sets 150 to 400 ms: the tab bar's lens slides in 360 ms and a column grows in 320 ms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../site-files.mjs';

const css = readFileSync(join(REPO, 'app/css/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The style sheet with the Reduce Motion blocks taken out, and those blocks by themselves. */
const REDUCE = /@media \(prefers-reduced-motion: reduce\) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g;
const calm = [...css.matchAll(REDUCE)].map((m) => m[1]).join('\n');
const moving = css.replace(REDUCE, '');
const rules = (/** @type {string} */ text) => [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: m[1].split(',').map((s) => s.replace(/\s+/g, ' ').trim()), body: m[2] }));

test('every move takes between 150 and 400 milliseconds', () => {
  const times = [...moving.matchAll(/(?:transition|animation-duration|animation)\s*:[^;]*?(\d+)ms/g)].map((m) => Number(m[1]));
  assert.ok(times.length >= 4, 'the scan found too few moves to be reading the style sheet');
  for (const ms of times) assert.ok(ms >= 150 && ms <= 400, `a move takes ${ms} ms`);
  assert.doesNotMatch(moving, /(?:transition|animation)[^;]*\d(?:\.\d+)?s\b/, 'a time written in seconds');
});

test('with Reduce Motion on, nothing moves: every rule that moves has a rule that stops it', () => {
  const stopped = new Set(rules(calm).filter((r) => /(?:transition|animation)\s*:\s*none/.test(r.body)).flatMap((r) => r.selectors));
  const movers = rules(moving).filter((r) => /(?:^|[;\s])(?:transition|animation(?:-duration)?)\s*:/.test(r.body) && !/(?:transition|animation)\s*:\s*none/.test(r.body));
  assert.ok(movers.length >= 4);
  for (const r of movers) for (const selector of r.selectors) {
    assert.ok(stopped.has(selector) || (selector.startsWith('::view-transition') && [...stopped].some((s) => s.startsWith('::view-transition'))), `"${selector}" still moves under Reduce Motion`);
  }
});

// Decided 12 Dec 2026: no view transition between screens. In WebKit's test build it crashed the page after a
// save and left a tab tap doing nothing after a sheet closed. To be tried again after a check on the real phone.
test('one screen gives way to the next at once: nothing asks the browser for a view transition', () => {
  assert.doesNotMatch(css, /view-transition/);
  for (const file of ['app/js/app.js', 'app/js/main.js', 'app/js/views/sheet.js']) assert.doesNotMatch(readFileSync(join(REPO, file), 'utf8'), /startViewTransition/, file);
});

test('the sheet still slides, the digits still roll, the tab bar\'s lens slides and the columns grow', () => {
  assert.match(moving, /\.sheet \{[^}]*transition: transform \d+ms/);
  assert.match(moving, /\.roll-strip \{[^}]*transition: transform \d+ms/);
  assert.match(moving, /\.tab-lens \{[^}]*transition: transform 360ms/);
  assert.match(moving, /\.cols\[data-grow\] \.col-bar \{[^}]*animation: col-grow 320ms/);
});
