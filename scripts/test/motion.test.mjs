// Motion (Phase 4, step 9): short, and none at all under Reduce Motion.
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

test('every move takes between 150 and 300 milliseconds', () => {
  const times = [...moving.matchAll(/(?:transition|animation-duration|animation)\s*:[^;]*?(\d+)ms/g)].map((m) => Number(m[1]));
  assert.ok(times.length >= 4, 'the scan found too few moves to be reading the style sheet');
  for (const ms of times) assert.ok(ms >= 150 && ms <= 300, `a move takes ${ms} ms`);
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

test('between screens the page cross-fades, while the app bar and the tab bar hold still', () => {
  assert.match(moving, /\.tabs \{[^}]*view-transition-name: tabs;/);
  assert.match(moving, /\.shell > header \{[^}]*view-transition-name: bar;/);
  assert.match(moving, /::view-transition-old\(root\), ::view-transition-new\(root\) \{[^}]*animation-duration: \d+ms;/);
  assert.match(calm, /::view-transition-group\(\*\), ::view-transition-old\(\*\), ::view-transition-new\(\*\) \{[^}]*animation: none/);
});
