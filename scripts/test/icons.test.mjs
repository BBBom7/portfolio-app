// The placeholder icons and the page's install tags.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ICONS, icon } from '../make-icons.mjs';
import { REPO } from '../site-files.mjs';

const read = (/** @type {string} */ p) => readFileSync(join(REPO, p));
const html = read('app/index.html').toString('utf8');
const manifest = JSON.parse(read('app/manifest.webmanifest').toString('utf8'));

test('each icon file is a PNG of its stated size, and is what the script writes', () => {
  for (const { file, size } of ICONS) {
    const png = read(`app/icons/${file}`);
    assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG', file);
    assert.equal(png.readUInt32BE(16), size, `${file} width`);
    assert.equal(png.readUInt32BE(20), size, `${file} height`);
    assert.ok(png.equals(icon(size)), `${file} was not written by scripts/make-icons.mjs`);
  }
});

test('the manifest: CapitalOS, standalone, started and scoped at its own folder, ink colors, three icons', () => {
  assert.equal(manifest.name, 'CapitalOS');
  assert.equal(manifest.short_name, 'CapitalOS');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.theme_color, '#0A0D13');
  assert.equal(manifest.background_color, '#0A0D13');
  assert.deepEqual(manifest.icons.map((/** @type {any} */ i) => [i.src, i.sizes, i.purpose ?? 'any']), [
    ['icons/icon-192.png', '192x192', 'any'], ['icons/icon-512.png', '512x512', 'any'], ['icons/icon-maskable-512.png', '512x512', 'maskable'],
  ]);
});

// The plan's policy, with two additions decided on 11 Dec 2026: connect-src also names the site itself, because
// browsers load JSON modules (the data schemas and the holiday list, shared with the jobs) under that rule; and
// form-action 'none', because no form in the app is ever sent to an address.
test('the page carries the iPhone tags and the content security policy, word for word', () => {
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">/);
  assert.match(html, /<meta name="viewport" content="[^"]*viewport-fit=cover[^"]*">/);
  assert.match(html, /<link rel="apple-touch-icon" href="icons\/apple-touch-icon-180\.png">/);
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1];
  assert.equal(csp, "default-src 'self'; connect-src 'self' https://api.github.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'");
});

test('every address in the page is relative, and nothing runs or is styled inline', () => {
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) assert.doesNotMatch(m[1], /^(\/|[a-z]+:)/i, `${m[1]} is not relative`);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, 'an inline script');
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=/, 'an inline style or handler');
});
