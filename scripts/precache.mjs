#!/usr/bin/env node
// Run after changing any published file: rewrites the PRECACHE list in app/sw.js and sets VERSION to the
// fingerprint of the published files. The app is served only from the cache named by VERSION, so a release
// under an old VERSION would never reach a phone; a test compares the two.
//
// Usage: node scripts/precache.mjs

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { siteFiles, REPO, WORKER } from './site-files.mjs';

/**
 * 'capitalos-' and 12 hex digits: the fingerprint of every published file except the worker, which carries it.
 * The stamp file is read as it is in the repo, without a commit, so the fingerprint is known before the commit.
 * @param {string} [root]
 * @returns {string}
 */
export function releaseVersion(root = REPO) {
  const hash = createHash('sha256');
  for (const { from, to } of siteFiles(root)) {
    if (to === WORKER) continue;
    hash.update(to).update('\0').update(readFileSync(join(root, from))).update('\0');
  }
  return `capitalos-${hash.digest('hex').slice(0, 12)}`;
}

/**
 * What the worker stores for offline use: the page under both its names and every published file, except the
 * worker itself and the probe, which has its own worker.
 * @param {string} [root]
 * @returns {string[]}
 */
export function precacheList(root = REPO) {
  const rest = siteFiles(root).map((f) => f.to).filter((p) => p !== WORKER && p !== 'index.html' && !p.startsWith('probe/'));
  return ['./', 'index.html', ...rest];
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const file = join(REPO, 'app/sw.js');
  const list = precacheList().map((p) => `  '${p}',`).join('\n');
  const version = releaseVersion();
  const before = readFileSync(file, 'utf8');
  const after = before
    .replace(/const PRECACHE = \[[\s\S]*?\];/, `const PRECACHE = [\n${list}\n];`)
    .replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
  if (after !== before) writeFileSync(file, after);
  console.log(`precache: ${precacheList().length} entries, version ${version}${after === before ? ' (unchanged)' : ''}`);
}
