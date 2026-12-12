// The design tokens (Phase 4, step 1). The colors of both color schemes are the plan's table, value for value,
// and they live in one file. Brass marks the brand, the buying window and the one action to take, and nothing
// else: every rule that uses it is on the list below, so a new use is a reviewed change to this test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../site-files.mjs';

const read = (/** @type {string} */ p) => readFileSync(join(REPO, p), 'utf8');
const noComments = (/** @type {string} */ css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * The custom properties of one rule, by name.
 * @param {string} css
 * @param {string} selector
 * @returns {Record<string, string>}
 */
function tokens(css, selector) {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at >= 0, `no "${selector}" rule`);
  const body = css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at));
  return Object.fromEntries([...body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

/**
 * Every rule of a style sheet as its selector and its declarations. Enough for these checks: the rules inside
 * an at-rule are read as rules of their own.
 * @param {string} css
 * @returns {Array<{ selector: string, body: string }>}
 */
function rules(css) {
  return [...noComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].replace(/\s+/g, ' ').trim(), body: m[2] }));
}

const sheet = noComments(read('app/css/tokens.css'));
const dark = tokens(sheet, ':root');
const light = tokens(sheet, ':root[data-scheme="light"]');

// The plan's table, "Visual system: CapitalOS, brass on ink", with one value B changed on 12 Dec 2026: the light
// gain green is #047857, because the table's #059669 measures 3.5:1 on the light background and text needs 4.5:1.
const TABLE = /** @type {const} */ ([
  ['--bg', '#0A0D13', '#F6F7F9'],
  ['--surface', '#11151D', '#FFFFFF'],
  ['--raised', '#181D27', '#FFFFFF'],
  ['--text', '#F2F4F8', '#0B0E14'],
  ['--text-2', '#9AA3B2', '#5B6472'],
  ['--accent', '#E7B45B', '#86610F'],
  ['--on-accent', '#0A0D13', '#FFFFFF'],
  ['--gain', '#34D399', '#047857'],
  ['--loss', '#F87171', '#DC2626'],
  ['--hairline', 'rgb(255 255 255 / 8%)', 'rgb(0 0 0 / 8%)'],
]);

test('the colors of both color schemes are the plan\'s table, value for value', () => {
  for (const [name, d, l] of TABLE) {
    assert.equal(dark[name], d, `${name}, dark`);
    assert.equal(light[name], l, `${name}, light`);
  }
});

test('dark is the default, and each scheme tells the browser which one it is', () => {
  assert.match(sheet, /:root \{[^}]*color-scheme: dark;/);
  assert.match(sheet, /:root\[data-scheme="light"\] \{[^}]*color-scheme: light;/);
});

test('the light scheme defines every color token the dark one does, and no other', () => {
  assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).filter((n) => !/^--(?:r-|space-|type-|font$|badge-|on-badge$|logo-tile$)/.test(n)).sort());
});

test('the page loads the tokens before the styles that use them', () => {
  const page = read('app/index.html');
  const at = (/** @type {string} */ href) => page.indexOf(`<link rel="stylesheet" href="${href}">`);
  assert.ok(at('css/tokens.css') > 0, 'tokens.css is not linked');
  assert.ok(at('css/tokens.css') < at('css/app.css'), 'tokens.css must come first');
});

test('colors are written in tokens.css only: no other style sheet holds a color value', () => {
  const others = readdirSync(join(REPO, 'app/css')).filter((f) => f.endsWith('.css') && f !== 'tokens.css');
  assert.ok(others.includes('app.css'));
  for (const file of others) {
    const css = noComments(read(`app/css/${file}`));
    assert.deepEqual(css.match(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab|color-mix)\(/g) ?? [], [], `${file} holds a color value`);
  }
});

// Brass: the brand (the name and the current tab, as drawn on the design canvas), the buying window, and the one
// action to take. Never a warning, an error, stale data, a dip level or a gauge.
const BRASS = new Set([
  '.wordmark span',
  '.tab[aria-current="page"]',
  'button.primary, .button.primary',
  // the buying window: its sessions, and the buying day
  '.daymarks [data-kind="open"] .daymark',
  '.daymarks [data-kind="today"] .daymark, .daymarks [data-kind="next"] .daymark',
  '.open-dot',
]);

test('brass is used only where the list above allows it', () => {
  for (const file of readdirSync(join(REPO, 'app/css')).filter((f) => f.endsWith('.css') && f !== 'tokens.css')) {
    const using = rules(read(`app/css/${file}`)).filter((r) => /var\(--(?:accent|on-accent)\)/.test(r.body)).map((r) => r.selector);
    assert.ok(using.length > 0, `${file}: the scan found no use of brass at all`);
    for (const selector of using) assert.ok(BRASS.has(selector), `${file}: "${selector}" uses brass and is not on the list`);
  }
});

// Step 3, shapes. Card 20 px, sheet 28 px, buttons 16 px, day-marks and inputs 12 px, and from step 5 a tick box
// at 7 px and bars at 3 px, as drawn on the design canvas. Screen gutters 20 px on a
// 4-point grid. Depth comes from the surface steps and hairlines, never from a drop shadow.
const SHAPES = /** @type {const} */ ([
  ['--r-card', '20px'], ['--r-sheet', '28px'], ['--r-button', '16px'], ['--r-mark', '12px'], ['--r-small', '7px'], ['--r-bar', '3px'], ['--r-badge', '31%'],
  ['--space-1', '4px'], ['--space-2', '8px'], ['--space-3', '12px'], ['--space-4', '16px'], ['--space-5', '20px'], ['--space-6', '24px'], ['--space-8', '32px'],
  ['--space-gutter', '20px'],
]);

test('the shape and spacing tokens hold the plan\'s values, and are the same in both color schemes', () => {
  for (const [name, value] of SHAPES) {
    assert.equal(dark[name], value, name);
    assert.equal(light[name], undefined, `${name} must not change with the color scheme`);
  }
});

test('every corner radius is a shape token: no style sheet writes its own', () => {
  for (const file of readdirSync(join(REPO, 'app/css')).filter((f) => f.endsWith('.css') && f !== 'tokens.css')) {
    const radii = rules(read(`app/css/${file}`)).flatMap((r) => [...r.body.matchAll(/border(?:-[a-z]+)*-radius\s*:\s*([^;]+)/g)].map((m) => ({ selector: r.selector, value: m[1].trim() })));
    assert.ok(radii.length > 0, `${file}: the scan found no corner radius at all`);
    for (const { selector, value } of radii) for (const corner of value.split(/\s+/)) assert.match(corner, /^(?:var\(--r-(?:card|sheet|button|mark|small|bar|badge)\)|50%|0)$/, `${file}: "${selector}" has the radius ${value}`);
  }
});

test('no drop shadows: depth comes from surface steps and hairlines', () => {
  for (const file of readdirSync(join(REPO, 'app/css')).filter((f) => f.endsWith('.css'))) {
    for (const r of rules(read(`app/css/${file}`))) {
      assert.doesNotMatch(r.body, /text-shadow|drop-shadow\(/, `${file}: "${r.selector}"`);
      for (const m of r.body.matchAll(/box-shadow\s*:\s*([^;]+)/g)) {
        for (const layer of m[1].split(/,(?![^(]*\))/)) assert.match(layer, /^\s*(?:none|inset\b)/, `${file}: "${r.selector}" has a drop shadow`);
      }
    }
  }
});
