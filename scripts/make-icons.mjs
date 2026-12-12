#!/usr/bin/env node
// Draws the CapitalOS logo and every icon made from it.
//
// The mark is two rings: a C in the text color that runs behind a smaller O in brass. Its geometry is written
// once, below, and this script turns it into the SVG sources in brand/ and the PNG files in app/icons/. The
// PNGs are drawn here, pixel by pixel, with plain arithmetic, so the same files come out on every machine
// and a test can compare them byte for byte.
//
// Usage: node scripts/make-icons.mjs     (rewrites brand/*.svg and app/icons/*.png)

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO } from './site-files.mjs';

/** @typedef {[number, number, number]} Rgb */

/** @type {Rgb} */ const INK = [0x0a, 0x0d, 0x13];
/** @type {Rgb} */ const TILE_TOP = [0x16, 0x1b, 0x25];
/** @type {Rgb} */ const TEXT = [0xf2, 0xf4, 0xf8];
/** @type {Rgb} */ const BRASS = [0xe7, 0xb4, 0x5b];
const hex = (/** @type {Rgb} */ c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

// The C is open by 40 degrees each side of east. Written out, so no machine works these out its own way.
const COS40 = 0.766044443118978, SIN40 = 0.642787609686539;

/**
 * One drawing of the mark, in a box 120 units square. Each ring has a middle, a radius to the middle of its
 * line, and the line's width. `gap` is the clear space kept around the O where the C runs behind it.
 * @typedef {{ c: Ring, o: Ring, gap: number }} Mark
 * @typedef {{ cx: number, cy: number, r: number, w: number }} Ring
 */

/** @type {Record<'regular' | 'small', Mark>} */
export const MARK = {
  regular: { c: { cx: 45, cy: 60, r: 25, w: 10.5 }, o: { cx: 71.5, cy: 60, r: 17.6, w: 10.5 }, gap: 4 },
  // For tab icons, 32 pixels and under: both rings heavier and larger, so the O stays a ring.
  small: { c: { cx: 44, cy: 60, r: 27, w: 16 }, o: { cx: 76, cy: 60, r: 20, w: 15 }, gap: 5.5 },
};

/** The mark's left edge, right edge and width, in its own units. @param {Mark} m */
const span = (m) => {
  const left = m.c.cx - m.c.r - m.c.w / 2, right = m.o.cx + m.o.r + m.o.w / 2;
  return { left, right, width: right - left, middle: (left + right) / 2 };
};

/**
 * Which part of the mark a point is on.
 * @param {Mark} m
 * @param {number} x
 * @param {number} y
 * @returns {0 | 1 | 2} nothing, the C, the O
 */
function part(m, x, y) {
  const ox = x - m.o.cx, oy = y - m.o.cy, od = ox * ox + oy * oy;
  const oIn = m.o.r - m.o.w / 2, oOut = m.o.r + m.o.w / 2;
  if (od >= oIn * oIn && od <= oOut * oOut) return 2;
  const clearIn = oIn - m.gap, clearOut = oOut + m.gap;
  if (od >= clearIn * clearIn && od <= clearOut * clearOut) return 0;
  const cx = x - m.c.cx, cy = y - m.c.cy, cd = cx * cx + cy * cy;
  const cIn = m.c.r - m.c.w / 2, cOut = m.c.r + m.c.w / 2;
  if (cd < cIn * cIn || cd > cOut * cOut) return 0;
  if (cx > 0 && Math.abs(cy) * COS40 < cx * SIN40) return 0;   // the C's opening
  return 1;
}

/**
 * @typedef {object} Icon
 * @property {string} file
 * @property {number} width
 * @property {number} height
 * @property {'regular' | 'small'} mark
 * @property {number} share       the mark's width as a share of the picture's width
 * @property {'step' | 'flat'} tile  the background: one quiet step from top to bottom, or the app's own ink
 * @property {number} [corner]    corners cut away, as a share of the width; the file then carries how solid each pixel is
 */

/** @type {Icon[]} */
export const ICONS = [
  { file: 'favicon-16.png', width: 16, height: 16, mark: 'small', share: 0.82, tile: 'flat', corner: 0.22 },
  { file: 'favicon-32.png', width: 32, height: 32, mark: 'small', share: 0.82, tile: 'flat', corner: 0.22 },
  { file: 'apple-touch-icon-180.png', width: 180, height: 180, mark: 'regular', share: 0.65, tile: 'step' },
  { file: 'icon-192.png', width: 192, height: 192, mark: 'regular', share: 0.65, tile: 'step' },
  { file: 'icon-512.png', width: 512, height: 512, mark: 'regular', share: 0.65, tile: 'step' },
  // A launcher may cut a maskable icon down to its middle circle, 80% across: the mark stays well inside it.
  { file: 'icon-maskable-512.png', width: 512, height: 512, mark: 'regular', share: 0.54, tile: 'step' },
  { file: 'icon-maskable-1024.png', width: 1024, height: 1024, mark: 'regular', share: 0.54, tile: 'step' },
  // What an iPhone shows while the app starts, at three pixels to the point: 375x812, 393x852, 402x874, 440x956.
  { file: 'launch-1125x2436.png', width: 1125, height: 2436, mark: 'regular', share: 0.28, tile: 'flat' },
  { file: 'launch-1179x2556.png', width: 1179, height: 2556, mark: 'regular', share: 0.28, tile: 'flat' },
  { file: 'launch-1206x2622.png', width: 1206, height: 2622, mark: 'regular', share: 0.28, tile: 'flat' },
  { file: 'launch-1320x2868.png', width: 1320, height: 2868, mark: 'regular', share: 0.28, tile: 'flat' },
];

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

/** @param {Buffer} buf */
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @param {string} type @param {Buffer} data */
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/**
 * @param {Icon} icon
 * @returns {Buffer} a PNG file
 */
export function png(icon) {
  const { width: W, height: H } = icon, m = MARK[icon.mark], s = span(m);
  const alpha = icon.corner !== undefined, channels = alpha ? 4 : 3, stride = W * channels + 1;
  const rows = Buffer.alloc(H * stride);
  const k = (icon.share * W) / s.width;                 // pixels to one unit of the mark
  const N = W <= 64 ? 8 : 4, samples = N * N;           // points tried in each pixel, for smooth edges
  // The mark's own rectangle, in pixels: nothing outside it needs more than the background.
  const x0 = Math.floor(W / 2 - (s.width / 2) * k) - 1, x1 = Math.ceil(W / 2 + (s.width / 2) * k) + 1;
  const reach = m.c.r + m.c.w / 2, y0 = Math.floor(H / 2 - reach * k) - 1, y1 = Math.ceil(H / 2 + reach * k) + 1;
  const radius = (icon.corner ?? 0) * W;

  for (let y = 0; y < H; y++) {
    const row = y * stride;
    const step = (/** @type {number} */ i) => Math.round(TILE_TOP[i] + ((INK[i] - TILE_TOP[i]) * y) / (H - 1));
    /** @type {Rgb} */
    const ground = icon.tile === 'flat' ? INK : [step(0), step(1), step(2)];
    for (let x = 0; x < W; x++) {
      let c = 0, o = 0;
      if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const p = part(m, (x + (i + 0.5) / N - W / 2) / k + s.middle, (y + (j + 0.5) / N - H / 2) / k + 60);
          if (p === 1) c++; else if (p === 2) o++;
        }
      }
      const at = row + 1 + x * channels;
      for (let i = 0; i < 3; i++) rows[at + i] = Math.round((ground[i] * (samples - c - o) + TEXT[i] * c + BRASS[i] * o) / samples);
      if (alpha) {
        // How much of the pixel lies inside the tile's rounded corners.
        let inside = 0;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const px = x + (i + 0.5) / N, py = y + (j + 0.5) / N;
          const dx = Math.max(radius - px, px - (W - radius), 0), dy = Math.max(radius - py, py - (H - radius), 0);
          if (dx * dx + dy * dy <= radius * radius) inside++;
        }
        rows[at + 3] = Math.round((255 * inside) / samples);
      }
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(W, 0);
  header.writeUInt32BE(H, 4);
  header.set([8, alpha ? 6 : 2, 0, 0, 0], 8); // 8 bits a channel; RGB, or RGB with how solid
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * @typedef {object} Source
 * @property {string} file
 * @property {'regular' | 'small'} mark
 * @property {string} c        the C's color
 * @property {string} o        the O's color
 * @property {Icon} [tile]     drawn as this icon, on its tile; without it, the mark alone
 */

/** @type {Source[]} */
export const SOURCES = [
  { file: 'monogram.svg', mark: 'regular', c: hex(TEXT), o: hex(BRASS) },
  { file: 'monogram-on-light.svg', mark: 'regular', c: '#0B0E14', o: '#C99A3E' },
  { file: 'monogram-one-color.svg', mark: 'regular', c: 'currentColor', o: 'currentColor' },
  { file: 'monogram-small.svg', mark: 'small', c: hex(TEXT), o: hex(BRASS) },
  { file: 'icon.svg', mark: 'regular', c: hex(TEXT), o: hex(BRASS), tile: ICONS[4] },
  { file: 'icon-maskable.svg', mark: 'regular', c: hex(TEXT), o: hex(BRASS), tile: ICONS[5] },
  { file: 'favicon.svg', mark: 'small', c: hex(TEXT), o: hex(BRASS), tile: ICONS[1] },
];

const n = (/** @type {number} */ v) => String(Number(v.toFixed(3)));

/**
 * The mark as SVG shapes: the C, cut where it runs behind the O, then the O.
 * @param {Mark} m @param {string} c @param {string} o
 */
function shapes(m, c, o) {
  const x = m.c.cx + m.c.r * COS40, dy = m.c.r * SIN40;
  const ring = `cx="${n(m.o.cx)}" cy="${n(m.o.cy)}" r="${n(m.o.r)}" fill="none"`;
  return `<mask id="behind-o" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120"><rect width="120" height="120" fill="#fff"/><circle ${ring} stroke="#000" stroke-width="${n(m.o.w + m.gap * 2)}"/></mask>`
    + `<path d="M${n(x)} ${n(m.c.cy + dy)}A${n(m.c.r)} ${n(m.c.r)} 0 1 1 ${n(x)} ${n(m.c.cy - dy)}" fill="none" stroke="${c}" stroke-width="${n(m.c.w)}" mask="url(#behind-o)"/>`
    + `<circle ${ring} stroke="${o}" stroke-width="${n(m.o.w)}"/>`;
}

/**
 * @param {Source} s
 * @returns {string} an SVG file
 */
export function source(s) {
  const m = MARK[s.mark], sp = span(m), open = '<svg xmlns="http://www.w3.org/2000/svg" ';
  if (!s.tile) return `${open}viewBox="${n(sp.middle - 60)} 0 120 120">${shapes(m, s.c, s.o)}</svg>\n`;
  const k = (s.tile.share * 120) / sp.width;
  const ground = s.tile.tile === 'flat'
    ? `<rect width="120" height="120"${s.tile.corner ? ` rx="${n(s.tile.corner * 120)}"` : ''} fill="${hex(INK)}"/>`
    : `<linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hex(TILE_TOP)}"/><stop offset="1" stop-color="${hex(INK)}"/></linearGradient><rect width="120" height="120" fill="url(#tile)"/>`;
  return `${open}viewBox="0 0 120 120">${ground}<g transform="translate(60 60) scale(${n(k)}) translate(${n(-sp.middle)} -60)">${shapes(m, s.c, s.o)}</g></svg>\n`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  mkdirSync(join(REPO, 'app/icons'), { recursive: true });
  mkdirSync(join(REPO, 'brand'), { recursive: true });
  for (const icon of ICONS) writeFileSync(join(REPO, 'app/icons', icon.file), png(icon));
  for (const s of SOURCES) writeFileSync(join(REPO, 'brand', s.file), source(s));
  console.log(`make-icons: ${ICONS.length} icons written to app/icons/, ${SOURCES.length} sources to brand/`);
}
