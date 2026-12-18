// The design tokens (Phase 4, step 1; the look of 18 Dec 2026: draft G from Phase 12a, then draft H in the "Rich"
// tone from Phase 12b). The colors of both color schemes are held here value for value, and they live in one file.
// Brass marks the name, the open buying window and its one action, and nothing else: every rule that uses it is on
// the list below, so a new use is a reviewed change to this test.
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

/** The ink card's scope: the card itself, and the top bar while that card is behind it. */
const INK = ':root[data-scheme="light"] .ink-card, :root[data-scheme="light"] .over-ink';

const sheet = noComments(read('app/css/tokens.css'));
const dark = tokens(sheet, ':root');
const light = tokens(sheet, ':root[data-scheme="light"]');

// The dark scheme in the "Rich" tone B chose on 18 Dec 2026 ("richer and darkening the background"): a darker
// ground and a fuller green, red and brass than the plan's first table. The light scheme kept its values: the gain
// green is #047857 (the table's #059669 measures 3.5:1 on the light background), and the accent is brass with ink
// lettering. The table's dark brown light accent was rejected.
const TABLE = /** @type {const} */ ([
  ['--bg', '#05070B', '#EDEFF3'],   // light: a step darker than the table's #F6F7F9, B's choice of 12 Dec 2026 ("bold")
  ['--surface', '#0F131B', '#FFFFFF'],   // a card, a sheet
  ['--raised', '#1A202C', '#EDEFF3'],    // what sits on a card or a sheet; in light, the page's own grey
  ['--text', '#F5F7FA', '#0B0E14'],
  ['--text-2', '#8E98A9', '#5B6472'],
  ['--accent', '#EFB84F', '#E7B45B'],
  ['--on-accent', '#05070B', '#0B0E14'],
  ['--gain', '#1FDB8B', '#047857'],
  ['--loss', '#FF5C62', '#B91C1C'],   // light: the table's #DC2626 is 4.2:1 on the darker page
  ['--hairline', 'rgb(255 255 255 / 8%)', 'rgb(0 0 0 / 8%)'],
]);

test('the colors of both color schemes: the dark scheme in the Rich tone of draft H, the light scheme as it was, value for value', () => {
  for (const [name, d, l] of TABLE) {
    assert.equal(dark[name], d, `${name}, dark`);
    assert.equal(light[name], l, `${name}, light`);
  }
});

// Where brass and ink go, by role. In the dark scheme every role is the brass it always was. In the light scheme
// (direction 8, "Ink hero card", as drafts G and H of 18 Dec 2026 carry it): one ink card on each screen, on the dark
// scheme's own ground; the buying day is brass with an ink number and sessions to come are ringed in a deeper brass;
// the button is brass with ink lettering; and the logo's brass is a deeper one.
const ROLES = /** @type {const} */ ([
  ['--brand', '#EFB84F', '#C99A3E'],
  ['--brand-dot', '#EFB84F', '#D9A54A'],
  ['--mark-fill', '#EFB84F', '#E7B45B'],
  ['--on-mark', '#05070B', '#0B0E14'],
  ['--mark-edge', '#EFB84F', '#D9A54A'],
  ['--hero-bg', '#0F131B', '#05070B'],
  ['--hero-shadow', 'none', '0 18px 40px -22px rgb(11 14 20 / 60%)'],
  // glass (B, 18 Dec 2026, draft H): the fill of a control that floats over the page, a solid fill where a browser
  // cannot blur, the lens behind the tab in use, and the lettering of a tab not in use at 72% of the text color
  ['--glass', 'rgb(14 18 26 / 70%)', 'rgb(255 255 255 / 80%)'],
  ['--glass-solid', '#0E121A', '#FFFFFF'],
  ['--lens', 'rgb(255 255 255 / 11%)', 'rgb(11 14 20 / 7%)'],
  ['--tab-text', 'rgb(245 247 250 / 72%)', 'rgb(11 14 20 / 72%)'],
  // a column of "Gain by fund": lit at its free end, 64% of its color over the page at its foot
  ['--col-gain-top', '#43E19E', '#2C8E72'],
  ['--col-gain-foot', '#168F5D', '#58A38F'],
  ['--col-loss-top', '#FF7075', '#C13737'],
  ['--col-loss-foot', '#A53D43', '#CC6869'],
  // the soft light behind the headline; the light scheme's page has none, its ink card sets its own
  ['--aura-gain', 'rgb(31 219 139 / 15%)', 'rgb(4 120 87 / 0%)'],
  ['--aura-loss', 'rgb(255 92 98 / 15%)', 'rgb(185 28 28 / 0%)'],
  ['--span-track', '#393E47', '#B6BAC2'],
  // Dips, dark scheme (B, 12 Dec 2026): a reached level is the raised surface with white lettering and a small
  // check; the current level adds a ring in the text color; a level not reached is outlined and dim, on the page.
  // Light scheme (B, 12 Dec 2026, "bold"): a reached level is a light ink tint with ink lettering and a check; the
  // current level is solid ink with white lettering; a level not reached is outlined on its card, its name quiet.
  ['--step-on', '#2A3140', 'rgb(11 14 20 / 7%)'],
  ['--on-step-on', '#FFFFFF', '#0B0E14'],
  ['--step-check', 'block', 'block'],
  ['--step-ring', '#F5F7FA', '#0B0E14'],
  ['--step-current', '#2A3140', '#0B0E14'],
  ['--on-step-current', '#FFFFFF', '#FFFFFF'],
  ['--step-current-edge', '#F5F7FA', '#0B0E14'],
  ['--step-off-bg', '#05070B', 'rgb(255 255 255 / 0%)'],
  ['--step-off-text', '#8E98A9', '#5B6472'],
  ['--step-off-edge', 'rgb(255 255 255 / 22%)', 'rgb(0 0 0 / 10%)'],   // the outline in dark, the hairline in light
  // a weight as a bar: the text color in dark, a step quieter than its ink target line in light; the panel that
  // holds a dip's suggested extra: the page, under its card
  ['--bar-fill', '#F5F7FA', '#5B6472'],
  ['--panel', '#05070B', '#EDEFF3'],
  // "I Bought Some" on a dip's card (B, 13 Dec 2026): light grey with ink lettering in the dark scheme and on the
  // light scheme's ink card, ink with white lettering on a white card
  ['--card-action', '#D3D7DE', '#0B0E14'],
  ['--on-card-action', '#05070B', '#FFFFFF'],
]);

test('brass and ink by role: the dark scheme as it always was, the light scheme as direction 8 draws it', () => {
  for (const [name, d, l] of ROLES) {
    assert.equal(dark[name], d, `${name}, dark`);
    assert.equal(light[name], l, `${name}, light`);
  }
  // in the dark scheme each role is the surface, the ground or the brass that was drawn before
  assert.equal(dark['--hero-bg'], dark['--surface']);
  for (const role of ['--brand', '--brand-dot', '--mark-fill', '--mark-edge']) assert.equal(dark[role], dark['--accent'], role);
  assert.equal(dark['--on-mark'], dark['--on-accent']);
  for (const role of ['--on-accent', '--step-off-bg', '--panel', '--on-card-action']) assert.equal(dark[role], dark['--bg'], role);
  for (const role of ['--step-ring', '--step-current-edge', '--bar-fill']) assert.equal(dark[role], dark['--text'], role);
  assert.equal(dark['--step-off-text'], dark['--text-2']);
  // the buying day is brass with ink lettering in both schemes, as the one button is
  assert.equal(light['--mark-fill'], light['--accent']);
  assert.equal(light['--on-mark'], light['--on-accent']);
  // the light scheme's ink card stands on the dark scheme's own ground
  assert.equal(light['--hero-bg'], dark['--bg']);
  // nothing of the tab bar is brass, and the gone roles are gone
  for (const gone of ['--tab-current', '--tab-dot-size', '--hero-text', '--hero-text-2', '--hero-line', '--fill-2', '--on-fill-2', '--on-gain', '--glass-edge']) {
    assert.equal(dark[gone], undefined, gone);
    assert.equal(light[gone], undefined, gone);
  }
});

// A column's two ends are worked out, not chosen: its free end is its color with a little white (16% for a gain, 12%
// for a loss), and its foot is 64% of its color over the page, in each scheme.
test('a column is lit at its free end and falls to 64% of its color over the page', () => {
  /** @param {string} hex */
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  /** `share` of one color over another. @param {string} color @param {string} under @param {number} share */
  const mix = (color, under, share) => '#' + rgb(color).map((c, i) => Math.round(c * share + rgb(under)[i] * (1 - share)).toString(16).padStart(2, '0')).join('').toUpperCase();
  for (const [scheme, t] of /** @type {const} */ ([['dark', dark], ['light', { ...dark, ...light }]])) {
    assert.equal(t['--col-gain-top'], mix('#FFFFFF', t['--gain'], 0.16), `gain's free end, ${scheme}`);
    assert.equal(t['--col-loss-top'], mix('#FFFFFF', t['--loss'], 0.12), `loss's free end, ${scheme}`);
    assert.equal(t['--col-gain-foot'], mix(t['--gain'], t['--bg'], 0.64), `gain's foot, ${scheme}`);
    assert.equal(t['--col-loss-foot'], mix(t['--loss'], t['--bg'], 0.64), `loss's foot, ${scheme}`);
  }
  const css = rules(read('app/css/app.css'));
  assert.match(css.find((r) => r.selector === '.col-up .col-bar')?.body ?? '', /background: linear-gradient\(to bottom, var\(--col-gain-top\), var\(--gain\) 40%, var\(--col-gain-foot\)\);/);
  assert.match(css.find((r) => r.selector === '.col-down .col-bar')?.body ?? '', /background: linear-gradient\(to top, var\(--col-loss-top\), var\(--loss\) 40%, var\(--col-loss-foot\)\);/);
  // the soft light a column throws on the line it stands on is the dark scheme's alone
  assert.ok(css.some((r) => r.selector === '[data-scheme="light"] .col-bar::after' && /content: none;/.test(r.body)));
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
  // the fund colors and a tile's light are the same in both schemes, as the shapes and the type are
  assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).filter((n) => !/^--(?:r-|space-|type-|font$|fund-|on-tile$|tile-)/.test(n)).sort());
  // a glass control's rim and shadow, and the lens's rim: each scheme sets its own
  for (const rim of ['--glass-rim', '--lens-rim']) assert.ok(dark[rim] && light[rim] && dark[rim] !== light[rim], rim);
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

// Brass: the name, the open buying window, and the one action to take (18 Dec 2026: "brass keeps one meaning"). Never
// a warning, an error, stale data, a dip level, a gauge, or the tab in use. A window that is not open (next month's,
// on the orders sheet once this month is done) is drawn without it: the rules name the open window only.
const BRASS = new Set([
  '.wordmark span',
  'button.primary, .button.primary',
  // the buying notice in the top bar: its dot, only while the window is open and a buy is due
  '.bar-pill[data-window-open]::before',
  // the buying window: its sessions, and the buying day
  '.window:not([data-quiet]) .daymarks [data-kind="open"] .daymark',
  '.window:not([data-quiet]) .daymarks [data-kind="today"] .daymark, .window:not([data-quiet]) .daymarks [data-kind="next"] .daymark',
  '.open-dot',
]);

test('brass is used only where the list above allows it', () => {
  for (const file of readdirSync(join(REPO, 'app/css')).filter((f) => f.endsWith('.css') && f !== 'tokens.css')) {
    const using = rules(read(`app/css/${file}`)).filter((r) => /var\(--(?:accent|on-accent|brand|brand-dot|mark-fill|on-mark|mark-edge)\)/.test(r.body)).map((r) => r.selector);
    assert.ok(using.length > 0, `${file}: the scan found no use of brass at all`);
    for (const selector of using) assert.ok(BRASS.has(selector), `${file}: "${selector}" uses brass and is not on the list`);
    for (const selector of BRASS) assert.ok(using.includes(selector), `${file}: "${selector}" is on the list and uses no brass`);
  }
});

test('nothing of the tab bar is brass: the tab in use is the text color, heavier, on a lens; the others at 72% of it', () => {
  const css = rules(read('app/css/app.css'));
  const current = css.find((r) => r.selector === '.tab[aria-current="page"]');
  assert.ok(current);
  assert.match(current.body, /color: var\(--text\); font-weight: 600;/);
  assert.match(css.find((r) => r.selector === '.tab')?.body ?? '', /color: var\(--tab-text\);/);
  for (const r of css.filter((x) => /\.tab\b|\.tab-|\.tabs\b/.test(x.selector))) assert.doesNotMatch(r.body, /--(?:accent|brand|brand-dot|mark-)/, r.selector);
  // 72% of each scheme's own text color
  /** @param {string} hex */
  const spaced = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
  assert.equal(dark['--tab-text'], `rgb(${spaced(dark['--text'])} / 72%)`);
  assert.equal(light['--tab-text'], `rgb(${spaced(light['--text'])} / 72%)`);
});

// Step 3, shapes. Card 20 px, sheet 28 px, buttons 16 px, day-marks and inputs 12 px, and from step 5 a tick box
// at 7 px and bars at 3 px, as drawn on the design canvas. From draft G (18 Dec 2026): a row that opens a screen and
// an order ticket at 22 px, and the free end of a column at 10 px. From draft H: a fund's tile, whose corner is 29%
// of its side at every size. Screen gutters 20 px on a 4-point grid. Depth comes from the surface steps, never from
// a drop shadow but for those named below.
const SHAPES = /** @type {const} */ ([
  ['--r-card', '20px'], ['--r-row', '22px'], ['--r-sheet', '28px'], ['--r-button', '16px'], ['--r-mark', '12px'], ['--r-small', '7px'], ['--r-bar', '3px'], ['--r-col', '10px'], ['--r-tile', '29%'], ['--r-pill', '999px'],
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
    for (const { selector, value } of radii) for (const corner of value.split(/\s+/)) assert.match(corner, /^(?:var\(--r-(?:card|row|sheet|button|mark|small|bar|col|tile|pill)\)|50%|0)$/, `${file}: "${selector}" has the radius ${value}`);
  }
});

// Drop shadows are few, each by B's direction, each a token that only its own part may use: under the ink card of
// Portfolio and Dips in the light color scheme (12 Dec 2026); under a glass control, with its lit rim (18 Dec 2026:
// "glass effect ... more premium feel"); and under a fund's tile, with its lit rim (18 Dec 2026: "make them look
// more authentic"). The lens's rim is two lines of light inside it and no shadow. Anything else may only be drawn
// inside its own edge.
test('no drop shadows but three: the light scheme\'s ink card, a glass control and a fund\'s tile', () => {
  const OWN = /** @type {Record<string, string>} */ ({
    'var(--hero-shadow)': '[data-scheme="light"] .card.ink-card',
    'var(--glass-rim)': '.glass',
    'var(--tile-rim)': '.tile',
    'var(--lens-rim)': '.tab-lens',
  });
  const seen = /** @type {Record<string, number>} */ ({});
  for (const file of readdirSync(join(REPO, 'app/css')).filter((f) => f.endsWith('.css'))) {
    for (const r of rules(read(`app/css/${file}`))) {
      assert.doesNotMatch(r.body, /text-shadow|drop-shadow\(/, `${file}: "${r.selector}"`);
      for (const m of r.body.matchAll(/(?:^|[;\s])box-shadow\s*:\s*([^;]+)/g)) {
        const value = m[1].trim();
        if (Object.hasOwn(OWN, value)) { assert.equal(r.selector, OWN[value], `${file}: "${r.selector}" uses ${value}`); seen[value] = (seen[value] ?? 0) + 1; continue; }
        for (const layer of value.split(/,(?![^(]*\))/)) assert.match(layer, /^\s*(?:none|inset\b)/, `${file}: "${r.selector}" has a drop shadow`);
      }
    }
  }
  for (const value of Object.keys(OWN)) assert.equal(seen[value], 1, value);
  assert.equal(dark['--hero-shadow'], 'none');
  // a glass control: one lit line along its top, one hairline around it and one soft shadow under it; in light a
  // second hairline against white cards
  assert.equal(dark['--glass-rim'], 'inset 0 1px 0 rgb(255 255 255 / 20%), inset 0 0 0 1px rgb(255 255 255 / 7%), 0 10px 30px rgb(0 0 0 / 50%)');
  assert.equal(light['--glass-rim'], 'inset 0 1px 0 rgb(255 255 255 / 95%), inset 0 0 0 1px rgb(255 255 255 / 55%), 0 0 0 1px rgb(11 14 20 / 5%), 0 10px 28px rgb(11 14 20 / 16%)');
  // the lens: lines of light inside it only
  for (const t of [dark, light]) for (const layer of t['--lens-rim'].split(/,(?![^(]*\))/)) assert.match(layer, /^\s*inset\b/);
  // a tile: a lit line, a hairline, and one shadow under it
  assert.equal(dark['--tile-rim'], 'inset 0 1px 0 rgb(255 255 255 / 32%), inset 0 0 0 1px rgb(255 255 255 / 8%), 0 5px 12px -5px rgb(0 0 0 / 55%)');
});

// Glass belongs to the controls that float over the page (B, 18 Dec 2026, draft H): the top bar's parts and the tab
// bar, and nothing else. One rule draws it, at a 12 px blur, with a solid fill where a browser cannot blur; only the
// two modules that build those controls may give an element that rule. Nothing has a gloss.
test('glass is used on the floating controls and nowhere else, with a solid fill where it is not supported', () => {
  const css = read('app/css/app.css'), all = rules(css);
  const blurred = all.filter((r) => /backdrop-filter/.test(r.body)).map((r) => r.selector);
  assert.deepEqual(blurred, ['.glass']);
  const glass = all.find((r) => r.selector === '.glass');
  assert.ok(glass);
  assert.match(glass.body, /background: var\(--glass\);/);
  assert.match(glass.body, /-webkit-backdrop-filter: blur\(12px\) saturate\(1\.8\); backdrop-filter: blur\(12px\) saturate\(1\.8\); box-shadow: var\(--glass-rim\);/);
  assert.match(noComments(css), /@supports not \(\(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)\) \{\s*\.glass \{ background: var\(--glass-solid\); \}\s*\}/);
  // the glass tokens are that rule's; the lens is the tab bar's, and the notice's chevron sits on one like it
  for (const r of all.filter((x) => /var\(--(?:glass|glass-solid|glass-rim)\)/.test(x.body))) assert.equal(r.selector, '.glass', `"${r.selector}" uses the glass`);
  for (const r of all.filter((x) => /var\(--(?:lens|lens-rim)\)/.test(x.body))) assert.match(r.selector, /^(?:\.tab-lens|\.bar-pill \.go)$/, `"${r.selector}" uses the lens`);
  // which elements are glass is said in two places only: the top bar's parts and the tab bar
  /** @param {string} dir @returns {string[]} */
  const walk = (dir) => readdirSync(join(REPO, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'test' ? [] : walk(`${dir}/${e.name}`)) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []));
  // an element is given a class in one way, `class: '...'`: the files that name the glass there
  const users = walk('app/js').filter((file) => /class:\s*[`'"][^`'"\n]*\bglass\b/.test(read(file)));
  assert.deepEqual(users.sort(), ['app/js/views/tabbar.js', 'app/js/views/topbar.js']);
  // no gloss: no control is given a picture of light
  for (const selector of ['.glass', '.tab-pill', '.tab-lens', '.bar-pill', '.bar-pin', '.bar-round']) assert.doesNotMatch(all.find((r) => r.selector === selector)?.body ?? '', /gradient/, selector);
});

// The ink card in the light scheme is the dark scheme inside one card: each value it sets is the dark scheme's own,
// so the gain and loss, the chart, the chips and the dip levels on it are drawn exactly as the dark scheme draws them.
// Only the card's own ground and the panel inside it differ. The top bar takes the same scope while the ink card is
// behind it, so its glass is the dark scheme's there. The dark scheme sets no such block.
test('inside the light scheme\'s ink card every color is the dark scheme\'s own, and the dark scheme has no ink card', () => {
  const ink = tokens(sheet, INK);
  const OWN = { '--bg': 'var(--hero-bg)', '--panel': 'rgb(255 255 255 / 6%)' };
  assert.deepEqual(Object.keys(ink).sort(), ['--hairline', '--outline', '--text', '--text-2',
    '--bg', '--surface', '--raised', '--panel', '--gain', '--loss', '--chart-line', '--chart-fill', '--track', '--span-track', '--bar-fill',
    '--aura-gain', '--aura-loss', '--glass', '--glass-solid', '--glass-rim', '--lens', '--lens-rim',
    '--step-on', '--on-step-on', '--step-check', '--step-ring', '--step-off-text', '--step-off-edge', '--step-current', '--on-step-current', '--step-current-edge', '--step-off-bg',
    '--card-action', '--on-card-action'].sort());   // "I Bought Some" on the ink card: the dark scheme's own (B, 13 Dec 2026)
  for (const [name, value] of Object.entries(ink)) assert.equal(value, name in OWN ? OWN[/** @type {keyof typeof OWN} */ (name)] : dark[name], `${name} inside the ink card`);
  // it stands on the dark scheme's own ground, and it is the light scheme's alone
  assert.equal(light['--hero-bg'], dark['--bg']);
  const inkRules = rules(sheet).filter((r) => /\.ink-card|\.over-ink/.test(r.selector));
  assert.deepEqual(inkRules.map((r) => r.selector), [INK]);
  const drawn = rules(read('app/css/app.css')).filter((r) => /\.ink-card|\.over-ink/.test(r.selector));
  assert.ok(drawn.length > 0);
  for (const r of drawn) assert.match(r.selector, /^\[data-scheme="light"\] /, `app.css: "${r.selector}" applies in the dark scheme too`);
});

// Families (B, 13 Dec 2026): each sleeve a color of its own, from the fund colors, checked as a set for color vision
// (blue, emerald, violet). The color and its deep shade are the same in both schemes, as a fund's color is; the tint
// and the ink each scheme sets for itself, and in the light scheme the ink is the deep shade.
test('each family has its color, deep shade, tint and ink in both schemes, each color a fund color', () => {
  for (const f of ['core', 'growth', 'theme', 'other']) {
    for (const part of ['', '-deep', '-tint', '-ink']) {
      assert.ok(dark[`--family-${f}${part}`], `--family-${f}${part}, dark`);
      assert.ok(light[`--family-${f}${part}`], `--family-${f}${part}, light`);
    }
    assert.equal(light[`--family-${f}-ink`], light[`--family-${f}-deep`], `--family-${f}-ink, light`);
  }
  for (const [f, hue] of [['core', 'blue'], ['growth', 'emerald'], ['theme', 'violet']]) {
    assert.equal(dark[`--fund-${hue}`], dark[`--family-${f}`], f);
    assert.equal(light[`--family-${f}`], dark[`--family-${f}`], `--family-${f}`);
    assert.equal(light[`--family-${f}-deep`], dark[`--family-${f}-deep`], `--family-${f}-deep`);
  }
  for (const shared of ['--on-family', '--on-family-2', '--family-track', '--family-chip', '--family-mark']) assert.equal(light[shared], dark[shared], shared);
});
