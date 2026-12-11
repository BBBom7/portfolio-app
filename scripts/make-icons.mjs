#!/usr/bin/env node
// Writes the placeholder icons: a brass disc on the app's ink background. They stand in until Phase 4 draws
// the logo. The disc sits inside the middle 80%, so the same picture is safe as a maskable icon.
//
// Usage: node scripts/make-icons.mjs     (rewrites app/icons/*.png; the output is the same every time)

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO } from './site-files.mjs';

const INK = [0x0a, 0x0d, 0x13], BRASS = [0xe7, 0xb4, 0x5b];

export const ICONS = [
  { file: 'icon-192.png', size: 192 },
  { file: 'icon-512.png', size: 512 },
  { file: 'icon-maskable-512.png', size: 512 },
  { file: 'apple-touch-icon-180.png', size: 180 },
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
 * @param {number} size
 * @returns {Buffer} a PNG file
 */
export function icon(size) {
  const rows = Buffer.alloc(size * (size * 3 + 1));
  const center = (size - 1) / 2, radius = size * 0.26;
  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    for (let x = 0; x < size; x++) {
      // how much of the pixel the disc covers, for a smooth edge
      const cover = Math.min(1, Math.max(0, radius + 0.5 - Math.hypot(x - center, y - center)));
      for (let i = 0; i < 3; i++) rows[row + 1 + x * 3 + i] = Math.round(INK[i] + (BRASS[i] - INK[i]) * cover);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits a channel, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const dir = join(REPO, 'app/icons');
  mkdirSync(dir, { recursive: true });
  for (const { file, size } of ICONS) writeFileSync(join(dir, file), icon(size));
  console.log(`make-icons: ${ICONS.length} icons written to app/icons/`);
}
