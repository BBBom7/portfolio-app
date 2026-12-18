// Fund tiles (B, 18 Dec 2026, in place of the ticker pills): a fund is shown as a tile in its own color holding a
// white mark, with its ticker written beside it. The colors and the marks are generic; which fund gets which is the
// owner's data. No picture of a fund is ever asked of another site. Made-up funds throughout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { HUES, hueFor } from '../js/views/tile.js';
import { MARKS, MARK_NAMES, GROUP_MARK, PLAIN_MARK, markFor } from '../js/marks.js';
import { checkFile, SCHEMAS } from '../js/schemas.js';
import { demoFiles } from '../js/demo.js';

const FILE = { funds: { AAA: { color: 'blue' }, BBB: { color: 'red' } } };

test('a fund gets the color its data file gives it', () => {
  assert.equal(hueFor('AAA', FILE), 'blue');
  assert.equal(hueFor('BBB', FILE), 'red');
});

test('a fund the file does not name, no file at all, or a color the app does not know gets the plain tile', () => {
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

test('the colors file: funds by ticker, each with a known color, and nothing else', () => {
  assert.doesNotThrow(() => checkFile('badges', FILE, 'badges.json'));
  assert.doesNotThrow(() => checkFile('badges', { funds: {} }, 'badges.json'));
  const KEY = 'pk_' + 'madeupkey0001';
  const bad = [
    {}, [], { funds: [] },
    { funds: { AAA: {} } },                                             // no color
    { funds: { AAA: { color: '#1C75D6' } } },                           // a color is a name from the list, never a value
    { funds: { AAA: { color: 'blue', note: 'x' } } },
    { funds: { 'not a ticker': { color: 'blue' } } },
    // a fund's mark is not kept here: it is in the owner's fund details, with the phone's settings
    { funds: { AAA: { color: 'blue', glyph: 'globe' } } },
    { funds: { AAA: { color: 'blue', mark: 'globe' } } },
    { funds: { AAA: { color: 'blue', text: 'AB' } } },
    { funds: { AAA: { color: 'blue', domain: 'issuer.example' } } },
    { logos: { key: KEY }, funds: {} },
    { funds: {}, more: 1 },
  ];
  for (const file of bad) assert.throws(() => checkFile('badges', file, 'badges.json'), /badges\.json/, JSON.stringify(file));
});

test('the demo gives each of its funds a color and a mark of its own, and its files pass their schemas', () => {
  const demo = demoFiles('2027-02-02T09:00:00Z');
  assert.doesNotThrow(() => checkFile('badges', demo.badges, 'badges.json'));
  assert.doesNotThrow(() => checkFile('prefs', demo.prefs, 'prefs.json'));
  const hues = demo.plan.map((/** @type {{ ticker: string }} */ p) => hueFor(p.ticker, demo.badges));
  assert.ok(hues.every((/** @type {string | null} */ x) => x !== null));
  assert.equal(new Set(hues).size, hues.length);
  // the first six marks, one a fund
  const marks = demo.plan.map((/** @type {{ ticker: string, sleeve: string }} */ p) => markFor(p.ticker, demo.prefs.fundDetails, p.sleeve));
  assert.deepEqual(marks, MARK_NAMES.slice(0, 6));
});

// The marks (B, 18 Dec 2026): about twenty, generic, each a 24-unit drawing. A fund wears the one chosen for it, or
// its group's, so no tile is ever blank.
test('the set has twenty marks, each with a name to read out and shapes the app can draw', () => {
  assert.equal(MARK_NAMES.length, 20);
  assert.equal(new Set(MARK_NAMES).size, 20);
  for (const name of MARK_NAMES) {
    assert.match(name, /^[a-z]{2,16}$/, name);   // as the settings file's schema allows
    const { label, shapes } = MARKS[name];
    assert.match(label, /^[A-Z][a-z]+$/, `${name}: its label`);
    assert.ok(shapes.length >= 1, name);
    for (const [tag, attrs, how] of shapes) {
      assert.ok(['path', 'circle', 'ellipse'].includes(tag), `${name}: ${tag}`);
      assert.ok(how === undefined || how === 'line' || how === 'evenodd', `${name}: ${how}`);
      // every number of every shape stays inside the 24-unit square
      for (const n of String(Object.values(attrs).join(' ')).match(/-?\d*\.?\d+/g) ?? []) assert.ok(Math.abs(Number(n)) <= 24, `${name}: ${n}`);
    }
  }
});

test('a fund wears the mark chosen for it; with none chosen, or one the app cannot draw, its group\'s', () => {
  const details = /** @type {Record<string, { mark?: unknown }>} */ ({ AAA: { mark: 'ship' }, BBB: { mark: 'unicorn' }, CCC: { cost: 0.2 }, DDD: { mark: 7 } });
  assert.equal(markFor('AAA', details, 'Core'), 'ship');
  assert.equal(markFor('BBB', details, 'Core'), GROUP_MARK.Core, 'a mark the app does not know');
  assert.equal(markFor('CCC', details, 'Growth'), GROUP_MARK.Growth, 'a cost entered and no mark');
  assert.equal(markFor('DDD', details, 'Theme'), GROUP_MARK.Theme, 'a mark that is not a name');
  assert.equal(markFor('EEE', details, 'Theme'), GROUP_MARK.Theme, 'a fund the details do not name');
  assert.equal(markFor('AAA', null, 'Core'), GROUP_MARK.Core, 'no details at all');
  assert.equal(markFor('AAA', undefined, 'Elsewhere'), PLAIN_MARK, 'a fund in none of the three groups');
  assert.equal(markFor('AAA', {}, null), PLAIN_MARK);
  assert.equal(markFor('toString', details, 'Core'), GROUP_MARK.Core, 'a name every object has is not a fund');
  // every fallback is a mark of the set, and each group has its own
  const fallbacks = [...Object.values(GROUP_MARK), PLAIN_MARK];
  for (const name of fallbacks) assert.ok(Object.hasOwn(MARKS, name), name);
  assert.equal(new Set(fallbacks).size, 4);
  assert.deepEqual(Object.keys(GROUP_MARK), ['Core', 'Growth', 'Theme']);
});

// Contrast and lightness, read from the tokens. WCAG AA for the white mark: 4.5:1 on every fund color.
const css = readFileSync(new URL('../css/tokens.css', import.meta.url), 'utf8');
/** @param {string} hex */
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('every fund color is a token: one color, darker than brass, a white mark at 4.5:1 on it', () => {
  const brass = luminance(/** @type {RegExpExecArray} */ (/--accent: (#[0-9A-F]{6});/.exec(css))[1]);
  assert.match(css, /--on-tile: #FFFFFF;/);
  for (const hue of [...HUES, 'plain']) {
    const m = new RegExp(`--fund-${hue}: (#[0-9A-F]{6});`).exec(css);
    assert.ok(m, `no color for ${hue}`);
    const l = luminance(m[1]);
    assert.ok(1.05 / (l + 0.05) >= 4.5, `${hue} ${m[1]}: white on it is ${(1.05 / (l + 0.05)).toFixed(2)}:1`);
    assert.ok(l < brass, `${hue} ${m[1]} is not darker than brass`);
    // one lightness: every color sits in one narrow band
    if (hue !== 'plain') assert.ok(l > 0.1 && l < 0.19, `${hue} ${m[1]} is out of the band`);
  }
  assert.equal((css.match(/--fund-[a-z]+: #[0-9A-F]{6};/g) ?? []).length, HUES.length + 1, 'one for each color, and the plain one');
  // the pill and its tokens are gone
  assert.doesNotMatch(css, /--pill-|--on-pill|--badge-|--logo-tile|--on-badge/);
});

// The tile is lit from above (B, 18 Dec 2026: "make them look more authentic"): a little white toward its top
// corner and a little shade toward its foot, over the fund's own color, one lit line along its top and one soft shadow
// under it. The light is the same on every color, so it is three tokens, not one fall for each fund.
test('a tile\'s light is the same on every color: a lit corner, a shaded foot, a lit rim and one shadow', () => {
  assert.match(css, /--tile-lit: rgb\(255 255 255 \/ 24%\);/);
  assert.match(css, /--tile-clear: rgb\(255 255 255 \/ 0%\);/);
  assert.match(css, /--tile-shade: rgb\(0 0 0 \/ 28%\);/);
  assert.match(css, /--tile-rim: inset 0 1px 0 rgb\(255 255 255 \/ 32%\), inset 0 0 0 1px rgb\(255 255 255 \/ 8%\), 0 5px 12px -5px rgb\(0 0 0 \/ 55%\);/);
  assert.match(css, /--r-tile: 29%;/);
  const app = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  assert.match(app, /\.tile \{[^}]*border-radius: var\(--r-tile\); background: linear-gradient\(155deg, var\(--tile-lit\), var\(--tile-clear\) 52%, var\(--tile-shade\)\), var\(--tile-color, var\(--fund-plain\)\); color: var\(--on-tile\); box-shadow: var\(--tile-rim\);/);
});

test('no issuer\'s logo and no logo service: the app draws its own marks and asks no other site for a picture', () => {
  assert.equal(existsSync(new URL('../js/logos.js', import.meta.url)), false);
  assert.equal(existsSync(new URL('../js/views/badge.js', import.meta.url)), false);
  assert.equal(existsSync(new URL('../js/views/pill.js', import.meta.url)), false);
  const dirs = ['../js/', '../js/views/', '../css/'];
  const texts = dirs.flatMap((d) => readdirSync(new URL(d, import.meta.url), { withFileTypes: true }).filter((e) => e.isFile()).map((e) => [d + e.name, readFileSync(new URL(d + e.name, import.meta.url), 'utf8')]));
  texts.push(['../index.html', readFileSync(new URL('../index.html', import.meta.url), 'utf8')]);
  for (const [name, text] of texts) {
    assert.doesNotMatch(text, /logo\.dev|referrerpolicy|logoFor|logoUrl|GLYPHS|data-glyph/i, name);
    if (name.endsWith('.js')) assert.doesNotMatch(text, /h\('img'/, `${name} draws a picture`);
  }
});
