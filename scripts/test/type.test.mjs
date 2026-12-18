// Type (Phase 4, step 2). Geist Sans, served from this site with its license beside it, in the plan's five
// sizes, with tabular figures on every element.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, siteFiles } from '../site-files.mjs';

const read = (/** @type {string} */ p) => readFileSync(join(REPO, p), 'utf8');
const noComments = (/** @type {string} */ css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const sheets = readdirSync(join(REPO, 'app/css')).filter((f) => f.endsWith('.css'));

/**
 * Every rule of a style sheet as its selector and its declarations; the rules inside an at-rule are read as
 * rules of their own.
 * @param {string} css
 * @returns {Array<{ selector: string, body: string }>}
 */
function rules(css) {
  return [...noComments(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].replace(/\s+/g, ' ').trim(), body: m[2] }));
}

/**
 * @param {string} body
 * @param {string} property
 * @returns {string | undefined}
 */
const value = (body, property) => body.match(new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*([^;]+)`))?.[1].trim();

const FONT = 'app/fonts/Geist-Variable.woff2';
const LICENSE = 'app/fonts/OFL.txt';

test('the font file is the one released as Geist v1.9.2, byte for byte', () => {
  // packages/next/dist/fonts/geist-sans/Geist-Variable.woff2 at the tag v1.9.2 of github.com/vercel/geist-font.
  const bytes = readFileSync(join(REPO, FONT));
  assert.equal(bytes.length, 69760);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), '2ffebe993e969069a9789d15164b7715d42491b5835516c5e3b935d5f81b05f1');
});

test('the font\'s license sits beside it and is published with it', () => {
  const text = read(LICENSE);
  assert.match(text, /The Geist Project Authors/);
  assert.match(text, /SIL OPEN FONT LICENSE Version 1\.1/);
  const published = siteFiles().map((f) => f.to);
  assert.ok(published.includes('fonts/Geist-Variable.woff2'), 'the font is not published');
  assert.ok(published.includes('fonts/OFL.txt'), 'the license is not published');
});

test('one font face, Geist, loaded from this site and from nowhere else', () => {
  const faces = sheets.flatMap((f) => rules(read(`app/css/${f}`)).filter((r) => r.selector === '@font-face').map((r) => ({ file: f, body: r.body })));
  assert.equal(faces.length, 1);
  const [face] = faces;
  assert.equal(face.file, 'tokens.css');
  assert.equal(value(face.body, 'font-family'), '"Geist"');
  assert.equal(value(face.body, 'src'), 'url("../fonts/Geist-Variable.woff2") format("woff2")');
  assert.equal(value(face.body, 'font-weight'), '100 900');
  assert.equal(value(face.body, 'font-display'), 'swap');
  for (const f of sheets) {
    const css = noComments(read(`app/css/${f}`));
    assert.doesNotMatch(css, /@import|https?:|\/\/[a-z]/i, `${f} reaches outside the site`);
    assert.deepEqual((css.match(/url\([^)]*\)/g) ?? []).filter((u) => u !== 'url("../fonts/Geist-Variable.woff2")'), [], `${f} loads another file`);
  }
});

test('the page asks for the font early, from this site', () => {
  assert.ok(read('app/index.html').includes('<link rel="preload" href="fonts/Geist-Variable.woff2" as="font" type="font/woff2" crossorigin>'));
});

// The plan: "Headline 46/600 with tight tracking, hero figure 56/600, title 17/600, body 16/400, caption 12/500."
// Tracking and line height are the design canvas's.
const TYPE = /** @type {const} */ ([
  ['--font', '"Geist", system-ui, -apple-system, "Segoe UI", sans-serif'],
  // the lead figure of 18 Dec 2026 (draft G): the overall gain on Today
  ['--type-lead-size', '64px'], ['--type-lead-weight', '600'], ['--type-lead-tracking', '-0.035em'],
  ['--type-hero-size', '56px'], ['--type-hero-weight', '600'], ['--type-hero-tracking', '-0.045em'],
  ['--type-headline-size', '46px'], ['--type-headline-weight', '600'], ['--type-headline-tracking', '-0.04em'],
  ['--type-title-size', '17px'], ['--type-title-weight', '600'],
  ['--type-body-size', '16px'], ['--type-body-weight', '400'],
  ['--type-caption-size', '12px'], ['--type-caption-weight', '500'],
]);

test('the type tokens hold the plan\'s sizes and weights', () => {
  const root = rules(read('app/css/tokens.css')).find((r) => r.selector === ':root');
  assert.ok(root);
  for (const [name, v] of TYPE) assert.equal(value(root.body, name), v, name);
});

test('the page is set in Geist at the body size, with tabular figures', () => {
  const root = rules(read('app/css/app.css')).find((r) => r.selector === ':root');
  assert.ok(root);
  assert.equal(value(root.body, 'font-family'), 'var(--font)');
  assert.equal(value(root.body, 'font-size'), 'var(--type-body-size)');
  assert.equal(value(root.body, 'font-weight'), 'var(--type-body-weight)');
  assert.equal(value(root.body, 'font-variant-numeric'), 'tabular-nums');
});

test('nothing turns tabular figures off or brings in another typeface', () => {
  for (const f of sheets.filter((s) => s !== 'tokens.css')) {
    for (const r of rules(read(`app/css/${f}`))) {
      if (r.selector !== ':root') {
        assert.equal(value(r.body, 'font-family'), undefined, `${f}: "${r.selector}" sets its own typeface`);
        assert.equal(value(r.body, 'font-variant-numeric'), undefined, `${f}: "${r.selector}" changes the figures`);
      }
      assert.equal(value(r.body, 'font-variant'), undefined, `${f}: "${r.selector}" changes the figures`);
      assert.equal(value(r.body, 'font-feature-settings'), undefined, `${f}: "${r.selector}" changes the figures`);
      // The font shorthand sets the figures back to proportional on its element. "inherit" is the one safe value.
      const short = value(r.body, 'font');
      if (short !== undefined) assert.equal(short, 'inherit', `${f}: "${r.selector}" uses the font shorthand`);
    }
  }
});

// One more weight exists, by B's direction of 12 Dec 2026: the ticker in a pill is 650. It is a token, and only
// the pill may use it.
test('every weight is one of the plan\'s three, but for the ticker in a pill', () => {
  let pills = 0;
  for (const f of sheets.filter((s) => s !== 'tokens.css')) {
    for (const r of rules(read(`app/css/${f}`))) {
      const w = value(r.body, 'font-weight');
      if (w === 'var(--pill-weight)') { assert.equal(r.selector, '.ticker-pill', `${f}: "${r.selector}" uses the pill's weight`); pills += 1; continue; }
      if (w !== undefined) assert.match(w, /^(?:400|500|600|var\(--type-(?:lead|hero|headline|title|body|caption)-weight\))$/, `${f}: "${r.selector}" has the weight ${w}`);
    }
  }
  assert.equal(pills, 1);
  const root = rules(read('app/css/tokens.css')).find((r) => r.selector === ':root');
  assert.ok(root);
  assert.equal(value(root.body, '--pill-weight'), '650');
  assert.equal(value(root.body, '--pill-tracking'), '0.02em');
});

// Sentence case for headings and labels, as on the design canvas; Title Case only on buttons and tabs (decided
// 12 Dec 2026). "Add to Home Screen" is the iPhone's own name for its command and keeps its capitals.
test('headings, fact labels and sheet titles are in sentence case', () => {
  const OWN_NAMES = /\b(?:CapitalOS|GitHub|Home Screen|IBKR|Face ID|Muscat|London|iPhone|Apple Passwords|S&P|RULES\.md|January|February|March|April|May|June|July|August|September|October|November|December)\b/g;
  const views = ['app.js', 'main.js', 'install.js', ...readdirSync(join(REPO, 'app/js/views')).map((f) => `views/${f}`)];
  let found = 0;
  for (const file of views) {
    const code = read(`app/js/${file}`);
    const texts = [
      ...[...code.matchAll(/h\('h[23]', \{[^}]*?text: '([^']+)'/g)].map((m) => m[1]),      // headings
      ...[...code.matchAll(/\bfact\('([^']+)'/g)].map((m) => m[1]),                        // fact labels
      ...[...code.matchAll(/\btitle: '([^']+)'/g)].map((m) => m[1]),                       // sheet titles
      ...[...code.matchAll(/\[\s*'([A-Z][^']+)', (?:usd|percent|weight|shares|day|String|gainText|gapText|range|`)/g)].map((m) => m[1]),   // a sheet's inputs
    ];
    for (const text of texts) {
      found += 1;
      const rest = text.replace(OWN_NAMES, '').replace(/^\S+/, '');
      assert.doesNotMatch(rest, /\b[A-Z][a-z]/, `${file}: "${text}" is not in sentence case`);
    }
  }
  assert.ok(found > 60, `the scan read only ${found} headings and labels`);
});
