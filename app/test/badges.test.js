// Fund badges: a glyph on a colored tile. The library and its colors are generic; which fund gets which is a
// data file. Made-up funds throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLYPHS, HUES, badgeFor } from '../js/views/badge.js';
import { checkFile, SCHEMAS } from '../js/schemas.js';
import { demoFiles } from '../js/demo.js';

const FILE = { funds: { AAA: { glyph: 'globe', color: 'blue' }, BBB: { glyph: 'text', color: 'red', text: 'B2' }, CCC: { glyph: 'text', color: 'teal' } } };

test('a fund gets the glyph and the color its data file gives it', () => {
  assert.deepEqual(badgeFor('AAA', FILE), { glyph: 'globe', hue: 'blue', text: null });
  assert.deepEqual(badgeFor('BBB', FILE), { glyph: 'text', hue: 'red', text: 'B2' });
});

test('a fund the file does not name, or no file at all, gets a plain tile with the ticker\'s first letters', () => {
  assert.deepEqual(badgeFor('ZZTOP', FILE), { glyph: 'text', hue: null, text: 'ZZ' });
  assert.deepEqual(badgeFor('AAA', null), { glyph: 'text', hue: null, text: 'AA' });
  assert.deepEqual(badgeFor('AAA', undefined), { glyph: 'text', hue: null, text: 'AA' });
});

test('letters without any letters to show fall back to the ticker, and a glyph or color the app does not know is not drawn', () => {
  assert.deepEqual(badgeFor('CCC', FILE), { glyph: 'text', hue: 'teal', text: 'CC' });
  assert.deepEqual(badgeFor('AAA', { funds: { AAA: { glyph: 'unicorn', color: 'blue' } } }), { glyph: 'text', hue: 'blue', text: 'AA' });
  assert.deepEqual(badgeFor('AAA', { funds: { AAA: { glyph: 'globe', color: 'plaid' } } }), { glyph: 'globe', hue: null, text: null });
});

test('the schema allows exactly the glyphs and colors the app can draw', () => {
  const fund = /** @type {any} */ (SCHEMAS.badges).properties.funds.additionalProperties.properties;
  assert.deepEqual([...fund.glyph.enum].sort(), [...Object.keys(GLYPHS), 'text'].sort());
  assert.deepEqual([...fund.color.enum].sort(), [...HUES].sort());
  assert.ok(Object.keys(GLYPHS).length >= 20, 'the library is generic: more glyphs than any one plan needs');
  assert.equal(HUES.length, 13);
});

test('the badges file: funds by ticker, each with a known glyph and color, nothing else', () => {
  assert.doesNotThrow(() => checkFile('badges', FILE, 'badges.json'));
  assert.doesNotThrow(() => checkFile('badges', { funds: {} }, 'badges.json'));
  assert.doesNotThrow(() => checkFile('badges', { funds: { AAA: { glyph: 'atom', color: 'emerald', domain: 'issuer.example' } } }, 'badges.json'));
  const bad = [
    {}, [], { funds: [] },
    { funds: { AAA: { glyph: 'globe' } } },                                // no color
    { funds: { AAA: { glyph: 'unicorn', color: 'blue' } } },
    { funds: { AAA: { glyph: 'globe', color: '#1C75D6' } } },             // a color is a name from the list, never a value
    { funds: { AAA: { glyph: 'text', color: 'blue', text: 'four' } } },    // three characters at most, capitals and digits
    { funds: { AAA: { glyph: 'globe', color: 'blue', note: 'x' } } },
    { funds: { 'not a ticker': { glyph: 'globe', color: 'blue' } } },
    { funds: { AAA: { glyph: 'globe', color: 'blue', domain: 'https://issuer.example/logo' } } },   // a domain, not an address
    { funds: {}, more: 1 },
  ];
  for (const file of bad) assert.throws(() => checkFile('badges', file, 'badges.json'), /badges\.json/, JSON.stringify(file));
});

test('the demo gives each of its funds a badge, and its file passes the schema', () => {
  const demo = demoFiles('2027-02-02T09:00:00Z');
  assert.doesNotThrow(() => checkFile('badges', demo.badges, 'badges.json'));
  for (const { ticker } of demo.plan) assert.notEqual(badgeFor(ticker, demo.badges).hue, null, ticker);
  assert.ok(Object.values(demo.badges.funds).some((b) => /** @type {any} */ (b).glyph === 'text'), 'the demo shows a lettered badge too');
});

// Contrast and lightness, read from the tokens. WCAG AA for the white glyph: 4.5:1 on every part of every tile.
const css = readFileSync(new URL('../css/tokens.css', import.meta.url), 'utf8');
/** @param {string} hex */
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('every tile is a token, darker than brass, and a white glyph keeps 4.5:1 on all of it', () => {
  const brass = luminance(/** @type {RegExpExecArray} */ (/--accent: (#[0-9A-F]{6});/.exec(css))[1]);
  assert.match(css, /--on-badge: #FFFFFF;/);
  for (const hue of HUES) {
    const m = new RegExp(`--badge-${hue}: linear-gradient\\(165deg, (#[0-9A-F]{6}), (#[0-9A-F]{6})\\);`).exec(css);
    assert.ok(m, `no tile for ${hue}`);
    for (const stop of [m[1], m[2]]) {
      const l = luminance(stop);
      assert.ok(1.05 / (l + 0.05) >= 4.5, `${hue} ${stop}: white on it is ${(1.05 / (l + 0.05)).toFixed(2)}:1`);
      assert.ok(l < brass, `${hue} ${stop} is not darker than brass`);
    }
    // one lightness: the lighter part of every tile sits in one narrow band
    assert.ok(luminance(m[1]) > 0.1 && luminance(m[1]) < 0.19, `${hue} ${m[1]} is out of the band`);
  }
  assert.equal((css.match(/--badge-[a-z]+: linear-gradient/g) ?? []).length, HUES.length + 1, 'one tile for each color, and the plain one');
});
