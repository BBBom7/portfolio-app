// The logo, the app icons made from it, and the page's install tags.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ICONS, SOURCES, png, source } from '../make-icons.mjs';
import { REPO } from '../site-files.mjs';

const read = (/** @type {string} */ p) => readFileSync(join(REPO, p));
const html = read('app/index.html').toString('utf8');
const manifest = JSON.parse(read('app/manifest.webmanifest').toString('utf8'));

const INK = [0x0a, 0x0d, 0x13], TEXT = [0xf2, 0xf4, 0xf8], BRASS = [0xe7, 0xb4, 0x5b];

/**
 * The pixels of a PNG this repo's script wrote: 8 bits a channel, RGB or RGBA, no filtering, no interlace.
 * @param {Buffer} file
 */
function pixels(file) {
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20), channels = file[25] === 6 ? 4 : 3;
  const parts = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at), type = file.subarray(at + 4, at + 8).toString('latin1');
    if (type === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const rows = inflateSync(Buffer.concat(parts)), stride = width * channels + 1;
  /** @param {number} x @param {number} y @returns {number[]} red, green, blue, and how solid (255 when the file has no such channel) */
  const at = (x, y) => {
    assert.equal(rows[y * stride], 0, 'a filtered row');
    const i = y * stride + 1 + x * channels;
    return [rows[i], rows[i + 1], rows[i + 2], channels === 4 ? rows[i + 3] : 255];
  };
  return { width, height, at };
}

/** @param {number[]} a @param {number[]} b */
const far = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

const byName = Object.fromEntries(ICONS.map((i) => [i.file, i]));

test('the icon set is complete: tab icons, touch icon, manifest icons, maskable icons and a launch image for each phone size', () => {
  assert.deepEqual(ICONS.map((i) => `${i.file} ${i.width}x${i.height}`), [
    'favicon-16.png 16x16',
    'favicon-32.png 32x32',
    'apple-touch-icon-180.png 180x180',
    'icon-192.png 192x192',
    'icon-512.png 512x512',
    'icon-maskable-512.png 512x512',
    'icon-maskable-1024.png 1024x1024',
    'launch-1125x2436.png 1125x2436',
    'launch-1179x2556.png 1179x2556',
    'launch-1206x2622.png 1206x2622',
    'launch-1320x2868.png 1320x2868',
  ]);
  assert.deepEqual(readdirSync(join(REPO, 'app/icons')).sort(), ICONS.map((i) => i.file).sort(), 'app/icons holds another file, or lacks one');
});

test('each icon file is a PNG of its stated size, and is what the script writes', () => {
  for (const i of ICONS) {
    const file = read(`app/icons/${i.file}`);
    assert.equal(file.subarray(1, 4).toString('latin1'), 'PNG', i.file);
    assert.equal(file.readUInt32BE(16), i.width, `${i.file} width`);
    assert.equal(file.readUInt32BE(20), i.height, `${i.file} height`);
    assert.ok(file.equals(png(i)), `${i.file} was not written by scripts/make-icons.mjs`);
  }
});

test('the logo\'s sources are what the script writes, in ink, the text color and brass, and nothing else', () => {
  assert.deepEqual(readdirSync(join(REPO, 'brand')).sort(), SOURCES.map((s) => s.file).sort());
  for (const s of SOURCES) {
    const svg = read(`brand/${s.file}`).toString('utf8');
    assert.equal(svg, source(s), `brand/${s.file} was not written by scripts/make-icons.mjs`);
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[-0-9. ]+">/);
    // "#fff" and "#000" belong to the mask that cuts the C where it runs behind the O; they are never drawn.
    const colors = new Set((svg.match(/#[0-9A-Fa-f]{3,8}\b/g) ?? []).filter((c) => c !== '#fff' && c !== '#000'));
    for (const c of colors) assert.ok(['#0A0D13', '#161B25', '#F2F4F8', '#E7B45B', '#0B0E14', '#C99A3E'].includes(c), `brand/${s.file} holds the color ${c}`);
    assert.doesNotMatch(svg, /<(?:script|image|text|foreignObject|style)\b|href=|url\((?!#)/, `brand/${s.file} holds more than shapes`);
  }
});

test('the one-color logo takes its one color from where it is used', () => {
  const svg = read('brand/monogram-one-color.svg').toString('utf8');
  assert.deepEqual((svg.match(/#[0-9A-Fa-f]{3,8}\b/g) ?? []).filter((c) => c !== '#fff' && c !== '#000'), []);
  assert.equal((svg.match(/stroke="currentColor"/g) ?? []).length, 2);
});

test('at 16 pixels both letters are there: a C in the text color and a brass ring with a dark middle', () => {
  for (const name of ['favicon-16.png', 'favicon-32.png']) {
    const p = pixels(read(`app/icons/${name}`));
    let c = 0, o = 0;
    /** @type {number[]} */
    const brassX = [], brassY = [];
    for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
      const px = p.at(x, y);
      if (far(px, TEXT) < 40) c++;
      if (far(px, BRASS) < 40) { o++; brassX.push(x); brassY.push(y); }
    }
    const area = p.width * p.height;
    assert.ok(c >= area * 0.08, `${name}: the C is ${c} pixels of ${area}`);
    assert.ok(o >= area * 0.07, `${name}: the O is ${o} pixels of ${area}`);
    // the O is a ring, not a blob: the pixel in the middle of the brass is dark
    const mid = p.at(Math.round(brassX.reduce((a, b) => a + b, 0) / o), Math.round(brassY.reduce((a, b) => a + b, 0) / o));
    assert.ok(far(mid, INK) < 60, `${name}: the middle of the O is ${mid}`);
    // the tile's corners are cut away
    assert.equal(p.at(0, 0)[3], 0, `${name}: the corner is not see-through`);
    assert.equal(p.at(p.width >> 1, p.height >> 1)[3], 255);
  }
});

test('the home-screen icons are solid squares, corner to corner, with the mark in the middle', () => {
  for (const name of ['apple-touch-icon-180.png', 'icon-192.png', 'icon-512.png']) {
    const p = pixels(read(`app/icons/${name}`));
    for (const [x, y] of [[0, 0], [p.width - 1, 0], [0, p.height - 1], [p.width - 1, p.height - 1]]) {
      const px = p.at(x, y);
      assert.equal(px[3], 255, `${name}: a see-through corner`);
      assert.ok(far(px, INK) < 20, `${name}: the corner is ${px}`);
    }
    let left = p.width, right = 0, top = p.height, bottom = 0;
    for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
      const px = p.at(x, y);
      if (far(px, TEXT) < 40 || far(px, BRASS) < 40) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
    }
    assert.ok(Math.abs((left + right) / 2 - (p.width - 1) / 2) <= 1, `${name}: the mark is off-center, ${left} to ${right}`);
    assert.ok(Math.abs((top + bottom) / 2 - (p.height - 1) / 2) <= 1, `${name}: the mark is off-center, ${top} to ${bottom}`);
    const share = (right - left + 1) / p.width;
    assert.ok(share > 0.6 && share < 0.7, `${name}: the mark is ${share.toFixed(2)} of the tile`);
  }
});

test('the maskable icons keep the whole mark inside the middle circle every launcher shows', () => {
  for (const name of ['icon-maskable-512.png', 'icon-maskable-1024.png']) {
    const p = pixels(read(`app/icons/${name}`)), mid = (p.width - 1) / 2, safe = p.width * 0.4;
    let seen = 0;
    for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
      const px = p.at(x, y);
      if (far(px, TEXT) < 40 || far(px, BRASS) < 40) { seen++; assert.ok(Math.hypot(x - mid, y - mid) <= safe, `${name}: the mark reaches (${x}, ${y})`); }
    }
    assert.ok(seen > p.width * p.height * 0.05, `${name}: no mark found`);
    assert.ok(far(p.at(0, 0), INK) < 20 && p.at(0, 0)[3] === 255);
  }
});

test('each launch image is the app\'s own background with the mark in the middle', () => {
  for (const i of ICONS.filter((x) => x.file.startsWith('launch-'))) {
    const p = pixels(read(`app/icons/${i.file}`));
    for (const [x, y] of [[0, 0], [p.width - 1, 0], [0, p.height - 1], [p.width - 1, p.height - 1], [p.width >> 1, 40]]) assert.deepEqual(p.at(x, y), [...INK, 255], `${i.file} at (${x}, ${y})`);
    let left = p.width, right = 0, top = p.height, bottom = 0;
    const y0 = Math.round(p.height / 2 - p.width / 4), y1 = Math.round(p.height / 2 + p.width / 4);
    for (let y = y0; y < y1; y++) for (let x = 0; x < p.width; x++) {
      const px = p.at(x, y);
      if (far(px, TEXT) < 40 || far(px, BRASS) < 40) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
    }
    assert.ok(Math.abs((left + right) / 2 - (p.width - 1) / 2) <= 1.5, `${i.file}: the mark is off-center, ${left} to ${right}`);
    assert.ok(Math.abs((top + bottom) / 2 - (p.height - 1) / 2) <= 1.5, `${i.file}: the mark is off-center, ${top} to ${bottom}`);
  }
});

test('the manifest: CapitalOS, standalone, started and scoped at its own folder, ink colors, four icons', () => {
  assert.equal(manifest.name, 'CapitalOS');
  assert.equal(manifest.short_name, 'CapitalOS');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.equal(manifest.theme_color, '#0A0D13');
  assert.equal(manifest.background_color, '#0A0D13');
  assert.deepEqual(manifest.icons.map((/** @type {any} */ i) => [i.src, i.sizes, i.purpose ?? 'any']), [
    ['icons/icon-192.png', '192x192', 'any'], ['icons/icon-512.png', '512x512', 'any'],
    ['icons/icon-maskable-512.png', '512x512', 'maskable'], ['icons/icon-maskable-1024.png', '1024x1024', 'maskable'],
  ]);
  for (const i of manifest.icons) {
    const known = byName[i.src.replace('icons/', '')];
    assert.ok(known, `${i.src} is not an icon the script writes`);
    assert.equal(i.sizes, `${known.width}x${known.height}`);
  }
});

test('the page names the tab icons, the touch icon and one launch image for each phone size', () => {
  assert.match(html, /<link rel="icon" type="image\/png" sizes="32x32" href="icons\/favicon-32\.png">/);
  assert.match(html, /<link rel="icon" type="image\/png" sizes="16x16" href="icons\/favicon-16\.png">/);
  const launch = [...html.matchAll(/<link rel="apple-touch-startup-image" media="\(device-width: (\d+)px\) and \(device-height: (\d+)px\) and \(-webkit-device-pixel-ratio: 3\) and \(orientation: portrait\)" href="icons\/(launch-(\d+)x(\d+)\.png)">/g)];
  assert.deepEqual(launch.map((m) => `${m[1]}x${m[2]}`), ['375x812', '393x852', '402x874', '440x956']);
  for (const m of launch) {
    assert.ok(byName[m[3]], `${m[3]} is not an icon the script writes`);
    assert.equal(Number(m[4]), Number(m[1]) * 3, `${m[3]}: three pixels to the point`);
    assert.equal(Number(m[5]), Number(m[2]) * 3, `${m[3]}: three pixels to the point`);
  }
  for (const m of html.matchAll(/href="icons\/([^"]+)"/g)) assert.ok(existsSync(join(REPO, 'app/icons', m[1])), `${m[1]} is named by the page and missing`);
});

// The plan's policy, with two additions decided on 11 Dec 2026, and Google's sheet addresses for live prices (B, 16 Dec 2026): connect-src also names the site itself, because
// browsers load JSON modules (the data schemas and the holiday list, shared with the jobs) under that rule; and
// form-action 'none', because no form in the app is ever sent to an address. Phase 4 named a logo service in
// img-src for a day; B dropped the service on 12 Dec 2026, and the policy is Phase 3's again.
test('the page carries the iPhone tags and the content security policy, word for word', () => {
  assert.match(html, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(html, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">/);
  assert.match(html, /<meta name="viewport" content="[^"]*viewport-fit=cover[^"]*">/);
  assert.match(html, /<link rel="apple-touch-icon" href="icons\/apple-touch-icon-180\.png">/);
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest">/);
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1];
  assert.equal(csp, "default-src 'self'; connect-src 'self' https://api.github.com https://docs.google.com https://*.googleusercontent.com; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'");
});

test('every address in the page is relative, and nothing runs or is styled inline', () => {
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) assert.doesNotMatch(m[1], /^(\/|[a-z]+:)/i, `${m[1]} is not relative`);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, 'an inline script');
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=/, 'an inline style or handler');
});
