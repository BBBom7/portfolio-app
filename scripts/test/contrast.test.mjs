// The contrast check (Phase 4, step 10): WCAG AA, 4.5:1 for text and 3:1 for large text and chart marks, over
// every text and chart color in both color schemes and over every badge tile with its white glyph.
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
  // the badge tiles and their white glyph are checked tile by tile, at both ends: see the last test
  const used = new Set(['--on-badge', ...PAIRS.flatMap((p) => [p.fg, ...(Array.isArray(p.bg) ? p.bg : [p.bg])]), ...EDGES.map((e) => e.fg), ...EDGES.map((e) => e.bg)]);
  for (const name of colors) assert.ok(used.has(name) || name.startsWith('--badge-'), `${name} is in the tokens and in no check`);
  for (const name of Object.keys(light)) if (/^#|^rgb\(/.test(light[name])) assert.ok(used.has(name), `${name} (light) is in no check`);
});

// The plan's own table gives the light color scheme a gain green that cannot pass as text. It is kept as the
// plan gives it until B decides (asked on 12 Dec 2026). This list is that one known failure, and nothing else.
const KNOWN = ['light: gain on bg'];

test('every text and chart pair passes in both color schemes, but for the one pair the plan\'s table itself fails', () => {
  const rows = check();
  assert.ok(rows.filter((r) => r.kind === 'pair').length >= 30);
  const failing = rows.filter((r) => r.kind !== 'edge' && !r.pass).map((r) => `${r.scheme}: ${r.fg.replace('--', '')} on ${r.bg.replace('--', '')}`);
  assert.deepEqual(failing, KNOWN);
  for (const r of rows.filter((x) => x.kind === 'pair')) assert.ok(r.bar === 4.5 || r.bar === 3, `${r.fg} on ${r.bg} has no bar`);
});

test('a white glyph keeps 4.5:1 on both ends of every badge tile', () => {
  const badges = check().filter((r) => r.kind === 'badge');
  assert.equal(badges.length, 28, 'thirteen colors and the plain tile, two ends each');
  for (const r of badges) assert.ok(r.pass && r.ratio >= 4.5, `${r.bg}: ${r.ratio.toFixed(2)}`);
});
