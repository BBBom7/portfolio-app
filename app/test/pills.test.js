// Ticker pills: a fund is shown as its ticker in a pill of its own color. The colors are generic; which fund
// gets which is a data file. No picture of a fund is ever asked of another site. Made-up funds throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { HUES, hueFor } from '../js/views/pill.js';
import { checkFile, SCHEMAS } from '../js/schemas.js';
import { demoFiles } from '../js/demo.js';

const FILE = { funds: { AAA: { color: 'blue' }, BBB: { color: 'red' } } };

test('a fund gets the color its data file gives it', () => {
  assert.equal(hueFor('AAA', FILE), 'blue');
  assert.equal(hueFor('BBB', FILE), 'red');
});

test('a fund the file does not name, no file at all, or a color the app does not know gets the plain pill', () => {
  assert.equal(hueFor('ZZTOP', FILE), null);
  assert.equal(hueFor('AAA', null), null);
  assert.equal(hueFor('AAA', undefined), null);
  assert.equal(hueFor('AAA', { funds: { AAA: { color: 'plaid' } } }), null);
  assert.equal(hueFor('toString', FILE), null);
});

test('the schema allows exactly the colors the app can draw', () => {
  const fund = /** @type {any} */ (SCHEMAS.badges).properties.funds.additionalProperties.properties;
  assert.deepEqual(Object.keys(fund), ['color']);
  assert.deepEqual([...fund.color.enum].sort(), [...HUES].sort());
  assert.equal(HUES.length, 13);
});

test('the pills file: funds by ticker, each with a known color, and nothing else', () => {
  assert.doesNotThrow(() => checkFile('badges', FILE, 'badges.json'));
  assert.doesNotThrow(() => checkFile('badges', { funds: {} }, 'badges.json'));
  const KEY = 'pk_' + 'madeupkey0001';
  const bad = [
    {}, [], { funds: [] },
    { funds: { AAA: {} } },                                             // no color
    { funds: { AAA: { color: '#1C75D6' } } },                           // a color is a name from the list, never a value
    { funds: { AAA: { color: 'blue', note: 'x' } } },
    { funds: { 'not a ticker': { color: 'blue' } } },
    // what the glyph tiles and the logo service needed is gone from the file
    { funds: { AAA: { color: 'blue', glyph: 'globe' } } },
    { funds: { AAA: { color: 'blue', text: 'AB' } } },
    { funds: { AAA: { color: 'blue', domain: 'issuer.example' } } },
    { logos: { key: KEY }, funds: {} },
    { funds: {}, more: 1 },
  ];
  for (const file of bad) assert.throws(() => checkFile('badges', file, 'badges.json'), /badges\.json/, JSON.stringify(file));
});

test('the demo gives each of its funds a color of its own, and its file passes the schema', () => {
  const demo = demoFiles('2027-02-02T09:00:00Z');
  assert.doesNotThrow(() => checkFile('badges', demo.badges, 'badges.json'));
  const hues = demo.plan.map((/** @type {{ ticker: string }} */ p) => hueFor(p.ticker, demo.badges));
  assert.ok(hues.every((/** @type {string | null} */ x) => x !== null));
  assert.equal(new Set(hues).size, hues.length);
});

// Contrast and lightness, read from the tokens. WCAG AA for the white ticker: 4.5:1 on every part of every pill.
const css = readFileSync(new URL('../css/tokens.css', import.meta.url), 'utf8');
/** @param {string} hex */
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Flat since 18 Dec 2026 (B's answer to Q4 of the redesign): the fall from a base to a deep shade, and the line of
// light along the top, went with the "Gem" pill of 12 Dec. Each pill is its base color alone.
test('every pill color is a token: one flat color, darker than brass, a white ticker at 4.5:1 on it', () => {
  const brass = luminance(/** @type {RegExpExecArray} */ (/--accent: (#[0-9A-F]{6});/.exec(css))[1]);
  assert.match(css, /--on-pill: #FFFFFF;/);
  for (const hue of [...HUES, 'plain']) {
    const m = new RegExp(`--pill-${hue}: (#[0-9A-F]{6});`).exec(css);
    assert.ok(m, `no pill color for ${hue}`);
    const l = luminance(m[1]);
    assert.ok(1.05 / (l + 0.05) >= 4.5, `${hue} ${m[1]}: white on it is ${(1.05 / (l + 0.05)).toFixed(2)}:1`);
    assert.ok(l < brass, `${hue} ${m[1]} is not darker than brass`);
    // one lightness: every color sits in one narrow band
    if (hue !== 'plain') assert.ok(l > 0.1 && l < 0.19, `${hue} ${m[1]} is out of the band`);
  }
  assert.equal((css.match(/--pill-[a-z]+: #[0-9A-F]{6};/g) ?? []).length, HUES.length + 1, 'one for each color, and the plain one');
  // no gloss: no fall of color, no line of light, no rim and no shadow belongs to a pill any more
  assert.doesNotMatch(css, /--pill-[a-z]+: linear-gradient|--pill-shine|--pill-rim|--pill-shadow/);
  assert.doesNotMatch(css, /--badge-|--logo-tile|--on-badge/);
});

test('the glyph tiles, the official logos and the logo service are gone: the app draws no picture of a fund and asks no other site for one', () => {
  assert.equal(existsSync(new URL('../js/logos.js', import.meta.url)), false);
  assert.equal(existsSync(new URL('../js/views/badge.js', import.meta.url)), false);
  const dirs = ['../js/', '../js/views/', '../css/'];
  const texts = dirs.flatMap((d) => readdirSync(new URL(d, import.meta.url), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => [d + e.name, readFileSync(new URL(d + e.name, import.meta.url), 'utf8')]));
  texts.push(['../index.html', readFileSync(new URL('../index.html', import.meta.url), 'utf8')]);
  for (const [name, text] of texts) {
    assert.doesNotMatch(text, /logo\.dev|referrerpolicy|logoFor|logoUrl|GLYPHS|data-glyph/i, name);
    if (name.endsWith('.js')) assert.doesNotMatch(text, /h\('img'/, `${name} draws a picture`);
  }
});
