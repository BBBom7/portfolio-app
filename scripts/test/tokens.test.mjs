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

// The plan's table, "Visual system: CapitalOS, brass on ink", with the values B changed on 12 Dec 2026 for the
// light color scheme: the gain green is #047857 (the table's #059669 measures 3.5:1 on the light background), and
// the accent is the dark scheme's own brass with ink lettering. The table's dark brown light accent was rejected.
const TABLE = /** @type {const} */ ([
  ['--bg', '#0A0D13', '#EDEFF3'],   // light: a step darker than the table's #F6F7F9, B's choice of 12 Dec 2026 ("bold")
  ['--surface', '#11151D', '#FFFFFF'],
  ['--raised', '#181D27', '#FFFFFF'],
  ['--text', '#F2F4F8', '#0B0E14'],
  ['--text-2', '#9AA3B2', '#5B6472'],
  ['--accent', '#E7B45B', '#E7B45B'],
  ['--on-accent', '#0A0D13', '#0B0E14'],
  ['--gain', '#34D399', '#047857'],
  ['--loss', '#F87171', '#B91C1C'],   // light: the table's #DC2626 is 4.2:1 on the darker page
  ['--hairline', 'rgb(255 255 255 / 8%)', 'rgb(0 0 0 / 8%)'],
]);

test('the colors of both color schemes are the plan\'s table, value for value', () => {
  for (const [name, d, l] of TABLE) {
    assert.equal(dark[name], d, `${name}, dark`);
    assert.equal(light[name], l, `${name}, light`);
  }
});

// Where brass and ink go, by role. In the dark scheme every role is the brass it always was. In the light scheme
// (direction 8, "Ink hero card", docs/design/light-accent in the data repository): the buying day is ink with a
// brass number, open sessions are outlined in ink, the button is brass with ink lettering, the decision card on
// Today is ink, the current tab's label is ink with a small brass dot, and the logo's brass is a deeper one.
const ROLES = /** @type {const} */ ([
  ['--brand', '#E7B45B', '#C99A3E'],
  ['--brand-dot', '#E7B45B', '#D9A54A'],
  ['--tab-current', '#E7B45B', '#0B0E14'],
  ['--tab-dot-size', '0px', '6px'],
  ['--mark-fill', '#E7B45B', '#0B0E14'],
  ['--on-mark', '#0A0D13', '#E7B45B'],
  ['--mark-edge', '#E7B45B', '#0B0E14'],
  ['--hero-bg', '#11151D', '#0B0E14'],
  ['--hero-text', '#F2F4F8', '#F2F4F8'],
  ['--hero-text-2', '#9AA3B2', '#9AA3B2'],
  ['--hero-line', 'rgb(255 255 255 / 8%)', 'rgb(255 255 255 / 8%)'],
  ['--hero-shadow', 'none', '0 18px 40px -22px rgb(11 14 20 / 60%)'],
  // 12 Dec 2026, the polish round: "Mark Filled" is a filled button that is not the one brass action; a dip level
  // that has been reached is filled in the text color; a filled order carries a check on a green dot
  ['--fill-2', '#2A3240', '#0B0E14'],
  ['--on-fill-2', '#F2F4F8', '#FFFFFF'],
  // Dips, dark scheme (B, 12 Dec 2026): a reached level is the raised surface with white lettering and a small
  // check; the current level adds a ring in the text color; a level not reached is outlined and dim, on the page.
  // Light scheme (B, 12 Dec 2026, "bold"): a reached level is a light ink tint with ink lettering and a check; the
  // current level is solid ink with white lettering; a level not reached is outlined on its card, its name quiet.
  ['--step-on', '#2A3140', 'rgb(11 14 20 / 7%)'],
  ['--on-step-on', '#FFFFFF', '#0B0E14'],
  ['--step-check', 'block', 'block'],
  ['--step-ring', '#F2F4F8', '#0B0E14'],
  ['--step-current', '#2A3140', '#0B0E14'],
  ['--on-step-current', '#FFFFFF', '#FFFFFF'],
  ['--step-current-edge', '#F2F4F8', '#0B0E14'],
  ['--step-off-bg', '#0A0D13', 'rgb(255 255 255 / 0%)'],
  ['--step-off-text', '#9AA3B2', '#5B6472'],
  ['--step-off-edge', 'rgb(255 255 255 / 22%)', 'rgb(0 0 0 / 10%)'],   // the outline in dark, the hairline in light
  // a weight as a bar: the text color in dark, a step quieter than its ink target line in light; the panel that
  // holds a dip's suggested extra: the page, under its card
  ['--bar-fill', '#F2F4F8', '#5B6472'],
  ['--panel', '#0A0D13', '#EDEFF3'],
  ['--on-gain', '#0A0D13', '#FFFFFF'],
  // "I Bought Some" on a dip's card (B, 13 Dec 2026): light grey with ink lettering in the dark scheme and on the
  // light scheme's ink card, ink with white lettering on a white card
  ['--card-action', '#D3D7DE', '#0B0E14'],
  ['--on-card-action', '#0A0D13', '#FFFFFF'],
]);

test('brass and ink by role: the dark scheme as it always was, the light scheme as direction 8 draws it', () => {
  for (const [name, d, l] of ROLES) {
    assert.equal(dark[name], d, `${name}, dark`);
    assert.equal(light[name], l, `${name}, light`);
  }
  // in the dark scheme nothing changed: each role is the surface, text or brass that was drawn before
  assert.equal(dark['--hero-bg'], dark['--surface']);
  assert.equal(dark['--hero-text'], dark['--text']);
  assert.equal(dark['--hero-text-2'], dark['--text-2']);
  assert.equal(dark['--hero-line'], dark['--hairline']);
  for (const role of ['--brand', '--brand-dot', '--tab-current', '--mark-fill', '--mark-edge']) assert.equal(dark[role], dark['--accent'], role);
  assert.equal(dark['--on-mark'], dark['--on-accent']);
});

test('the light accent B rejected appears nowhere in this repository', () => {
  const rejected = new RegExp('#8661' + '0f', 'i');   // written in two pieces, so that this file does not hold it either
  /** @param {string} dir @returns {string[]} */
  const walk = (dir) => readdirSync(join(REPO, dir), { withFileTypes: true }).flatMap((e) => {
    if (['node_modules', '.git', 'test-results', 'site', 'coverage', 'playwright-report'].includes(e.name)) return [];
    const path = dir ? `${dir}/${e.name}` : e.name;
    return e.isDirectory() ? walk(path) : /\.(?:css|js|mjs|json|html|svg|md|webmanifest|yml|txt)$/.test(e.name) ? [path] : [];
  });
  const files = walk('');
  assert.ok(files.length > 100, 'the scan read too few files');
  for (const file of files) assert.doesNotMatch(read(file), rejected, file);
});

test('dark is the default, and each scheme tells the browser which one it is', () => {
  assert.match(sheet, /:root \{[^}]*color-scheme: dark;/);
  assert.match(sheet, /:root\[data-scheme="light"\] \{[^}]*color-scheme: light;/);
});

test('the light scheme defines every color token the dark one does, and no other', () => {
  assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).filter((n) => !/^--(?:r-|space-|type-|font$|pill-|on-pill$)/.test(n)).sort());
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
  '.tab[aria-current="page"] > span:not(.tab-dot)::before',
  'button.primary, .button.primary',
  // the buying window: its sessions, and the buying day
  '.daymarks [data-kind="open"] .daymark',
  '.daymarks [data-kind="today"] .daymark, .daymarks [data-kind="next"] .daymark',
  '.open-dot',
]);

test('brass is used only where the list above allows it', () => {
  for (const file of readdirSync(join(REPO, 'app/css')).filter((f) => f.endsWith('.css') && f !== 'tokens.css')) {
    const using = rules(read(`app/css/${file}`)).filter((r) => /var\(--(?:accent|on-accent|brand|brand-dot|tab-current|mark-fill|on-mark|mark-edge)\)/.test(r.body)).map((r) => r.selector);
    assert.ok(using.length > 0, `${file}: the scan found no use of brass at all`);
    for (const selector of using) assert.ok(BRASS.has(selector), `${file}: "${selector}" uses brass and is not on the list`);
  }
});

// Step 3, shapes. Card 20 px, sheet 28 px, buttons 16 px, day-marks and inputs 12 px, and from step 5 a tick box
// at 7 px and bars at 3 px, as drawn on the design canvas. Screen gutters 20 px on a
// 4-point grid. Depth comes from the surface steps and hairlines, never from a drop shadow.
const SHAPES = /** @type {const} */ ([
  ['--r-card', '20px'], ['--r-sheet', '28px'], ['--r-button', '16px'], ['--r-mark', '12px'], ['--r-small', '7px'], ['--r-bar', '3px'], ['--r-pill', '999px'],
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
    for (const { selector, value } of radii) for (const corner of value.split(/\s+/)) assert.match(corner, /^(?:var\(--r-(?:card|sheet|button|mark|small|bar|pill)\)|50%|0)$/, `${file}: "${selector}" has the radius ${value}`);
  }
});

// Two drop shadows are allowed, both by B's direction of 12 Dec 2026: the ink card on Today in the light color
// scheme, and one soft pixel under a ticker pill. Each is a token, and only its own parts may use it. The ink card
// is the orders card on a buying day and the decision header on any other day (B's choice B, 12 Dec 2026).
test('no drop shadows but two: the ink card in the light scheme, and a soft pixel under a pill', () => {
  let heroes = 0, pills = 0;
  for (const file of readdirSync(join(REPO, 'app/css')).filter((f) => f.endsWith('.css'))) {
    for (const r of rules(read(`app/css/${file}`))) {
      assert.doesNotMatch(r.body, /text-shadow|drop-shadow\(/, `${file}: "${r.selector}"`);
      for (const m of r.body.matchAll(/(?:^|[;\s])box-shadow\s*:\s*([^;]+)/g)) {
        if (m[1].trim() === 'var(--hero-shadow)') { assert.ok(['.orders-card', '[data-scheme="light"] .decision.ink-card', '[data-scheme="light"] .card.ink-card'].includes(r.selector), `${file}: "${r.selector}" uses the card's shadow`); heroes += 1; continue; }
        for (const layer of m[1].split(/,(?![^(]*\))/)) {
          if (layer.trim() === 'var(--pill-shadow)') { assert.equal(r.selector, '.ticker-pill', `${file}: "${r.selector}" uses the pill's shadow`); pills += 1; continue; }
          assert.match(layer, /^\s*(?:none|inset\b)/, `${file}: "${r.selector}" has a drop shadow`);
        }
      }
    }
  }
  assert.equal(heroes, 3);
  assert.equal(pills, 1);
  assert.equal(dark['--hero-shadow'], 'none');
  assert.equal(dark['--pill-shadow'], '0 1px 1px rgb(11 14 20 / 20%)');
});

// The ink card in the light scheme is the dark scheme inside one card: each value it sets is the dark scheme's own,
// so the buying window, the gain and loss, the chart and the dip levels on it are drawn exactly as the dark scheme
// draws them. Only the card's own surfaces differ: the card itself, and the panel inside it. The dark scheme sets
// no such block.
test('inside the light scheme\'s ink card every color is the dark scheme\'s own, and the dark scheme has no ink card', () => {
  const ink = tokens(sheet, ':root[data-scheme="light"] .ink-card');
  const SURFACES = { '--bg': 'var(--hero-bg)', '--surface': 'var(--hero-bg)', '--panel': 'rgb(255 255 255 / 6%)' };
  assert.deepEqual(Object.keys(ink).sort(), ['--brand-dot', '--closed', '--hairline', '--mark-edge', '--mark-fill', '--on-mark', '--outline', '--text', '--text-2',
    '--bg', '--surface', '--panel', '--gain', '--loss', '--chart-line', '--chart-fill', '--track', '--bar-fill',
    '--step-on', '--on-step-on', '--step-check', '--step-ring', '--step-off-text', '--step-off-edge', '--step-current', '--on-step-current', '--step-current-edge', '--step-off-bg',
    '--card-action', '--on-card-action'].sort());   // "I Bought Some" on the ink card: the dark scheme's own (B, 13 Dec 2026)
  for (const [name, value] of Object.entries(ink)) assert.equal(value, name in SURFACES ? SURFACES[/** @type {keyof typeof SURFACES} */ (name)] : dark[name], `${name} inside the ink card`);
  // it sits on the card's own ink, and it is the light scheme's alone
  assert.equal(light['--hero-bg'], '#0B0E14');
  const inkRules = rules(sheet).filter((r) => r.selector.includes('.ink-card'));
  assert.deepEqual(inkRules.map((r) => r.selector), [':root[data-scheme="light"] .ink-card']);
  const drawn = rules(read('app/css/app.css')).filter((r) => r.selector.includes('.ink-card'));
  assert.ok(drawn.length > 0);
  for (const r of drawn) assert.match(r.selector, /^\[data-scheme="light"\] /, `app.css: "${r.selector}" applies in the dark scheme too`);
});

// Families (B, 13 Dec 2026): each sleeve a color of its own, from the pill hues, checked as a set for color vision
// (blue, emerald, violet). The color and its deep shade are the same in both schemes, as a pill's are; the tint and
// the ink each scheme sets for itself, and in the light scheme the ink is the deep shade.
test('each family has its color, deep shade, tint and ink in both schemes, each color and deep shade a pill\'s own', () => {
  for (const f of ['core', 'growth', 'theme', 'other']) {
    for (const part of ['', '-deep', '-tint', '-ink']) {
      assert.ok(dark[`--family-${f}${part}`], `--family-${f}${part}, dark`);
      assert.ok(light[`--family-${f}${part}`], `--family-${f}${part}, light`);
    }
    assert.equal(light[`--family-${f}-ink`], light[`--family-${f}-deep`], `--family-${f}-ink, light`);
  }
  for (const [f, hue] of [['core', 'blue'], ['growth', 'emerald'], ['theme', 'violet']]) {
    assert.equal(dark[`--pill-${hue}`], `linear-gradient(180deg, ${dark[`--family-${f}`]}, ${dark[`--family-${f}-deep`]})`, f);
    assert.equal(light[`--family-${f}`], dark[`--family-${f}`], `--family-${f}`);
    assert.equal(light[`--family-${f}-deep`], dark[`--family-${f}-deep`], `--family-${f}-deep`);
  }
  for (const shared of ['--on-family', '--on-family-2', '--family-track', '--family-chip', '--family-mark']) assert.equal(light[shared], dark[shared], shared);
});
