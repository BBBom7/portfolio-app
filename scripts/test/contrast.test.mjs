// The contrast check (Phase 4, step 10): WCAG AA, 4.5:1 for text and 3:1 for large text and chart marks, over
// every text and chart color in both color schemes and over every fund color with the white mark its tile holds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contrast, over, readTokens, check, PAIRS, EDGES } from '../contrast-check.mjs';

test('contrast is measured as WCAG defines it', () => {
  assert.equal(contrast('#FFFFFF', '#000000'), 21);
  assert.equal(contrast('#000000', '#FFFFFF'), 21);
  assert.equal(contrast('#123456', '#123456'), 1);
  assert.equal(Number(contrast('#767676', '#FFFFFF').toFixed(2)), 4.54);   // the well-known lightest grey that passes on white
  assert.equal(Number(contrast('#777777', '#FFFFFF').toFixed(2)), 4.48);   // and the one that does not
});

test('a see-through color is measured as it lands on what is behind it', () => {
  assert.equal(over('rgb(255 255 255 / 50%)', '#000000'), '#808080');
  assert.equal(over('rgb(0 0 0 / 8%)', '#FFFFFF'), '#EBEBEB');
  assert.equal(over('#123456', '#FFFFFF'), '#123456');
});

test('every color token is either checked or named as an edge that carries no meaning alone', () => {
  const { dark, light } = readTokens();
  const colors = Object.keys(dark).filter((n) => /^#|^rgb\(|^linear-gradient/.test(dark[n]));
  assert.ok(colors.length >= 30, 'the scan found too few colors to be reading the tokens');
  // the fund colors and the white mark on them are checked color by color: see the last test
  const used = new Set(['--on-tile', ...PAIRS.flatMap((p) => [p.fg, ...(Array.isArray(p.bg) ? p.bg : [p.bg])]), ...EDGES.map((e) => e.fg), ...EDGES.map((e) => e.bg)]);
  for (const name of colors) assert.ok(used.has(name) || /^--fund-[a-z]+$/.test(name) && /^#[0-9A-F]{6}$/.test(dark[name]), `${name} is in the tokens and in no check`);
  for (const name of Object.keys(light)) if (/^#|^rgb\(/.test(light[name])) assert.ok(used.has(name), `${name} (light) is in no check`);
});

// Nothing is known to fail. The plan's first light gain green did (3.52:1); B replaced it on 12 Dec 2026.
const KNOWN = /** @type {string[]} */ ([]);

test('every text and chart pair passes in both color schemes', () => {
  const rows = check();
  assert.ok(rows.filter((r) => r.kind === 'pair').length >= 30);
  const failing = rows.filter((r) => r.kind !== 'edge' && !r.pass).map((r) => `${r.scheme}: ${r.fg.replace('--', '')} on ${r.bg.replace('--', '')}`);
  assert.deepEqual(failing, KNOWN);
  for (const r of rows.filter((x) => x.kind === 'pair')) assert.ok(r.bar === 4.5 || r.bar === 3, `${r.fg} on ${r.bg} has no bar`);
  // direction 8, as its brief measures it: ink on brass 10.2:1. The ink card's quiet text was 7.6:1 until 18 Dec 2026;
  // in the Rich tone it is a deeper grey on a darker ground, 6.9:1
  const at = (/** @type {string} */ scheme, /** @type {string} */ fg, /** @type {string} */ bg) => Number(rows.find((r) => r.scheme === scheme && r.fg === fg && r.bg === bg)?.ratio.toFixed(1));
  assert.equal(at('light', '--on-accent', '--accent'), 10.2);
  assert.equal(at('light', '--on-mark', '--mark-fill'), 10.2);
  assert.equal(at('ink', '--text-2', '--hero-bg'), 6.9);
  // the drafts' lowest measured pair was 4.6:1; nothing here is under it
  assert.ok(Number(Math.min(...rows.filter((r) => r.bar === 4.5).map((r) => r.ratio)).toFixed(1)) >= 4.6);
});

test('a white mark keeps 4.5:1 on every fund\'s tile', () => {
  const tiles = check().filter((r) => r.kind === 'tile');
  assert.equal(tiles.length, 14, 'thirteen colors and the plain one');
  for (const r of tiles) assert.ok(r.pass && r.ratio >= 4.5, `${r.bg}: ${r.ratio.toFixed(2)}`);
});
