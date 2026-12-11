#!/usr/bin/env node
// Assembles the published site by copying (see site-files.mjs for what goes where). The one file it writes
// itself is the stamp, which records the commit the site was made from, so the app can show it.
//
// Usage: node scripts/build-site.mjs [folder]     (default: site/ in this repo, which git ignores)
// The commit comes from GITHUB_SHA, or from git, or is left empty.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { siteFiles, REPO, STAMP, WORKER } from './site-files.mjs';

/**
 * @param {object} options
 * @param {string} options.out       the folder to fill; an earlier site there is replaced
 * @param {string} [options.commit]  40 hex digits, or empty
 * @param {string} [options.root]    a checkout of this repo
 * @returns {{ out: string, files: number, commit: string }}
 */
export function buildSite({ out, commit = '', root = REPO }) {
  if (commit && !/^[0-9a-f]{40}$/.test(commit)) throw new Error('the commit must be 40 hex digits or empty');
  const target = resolve(out);
  if (existsSync(target) && readdirSync(target).length) {
    // Only a folder this script filled before is cleared, so a wrong path can't delete anything else.
    if (!existsSync(join(target, WORKER)) || !existsSync(join(target, STAMP))) throw new Error(`${target} is not an earlier site, so it is left alone`);
    rmSync(target, { recursive: true, force: true });
  }
  const files = siteFiles(root);
  for (const { from, to } of files) {
    mkdirSync(dirname(join(target, to)), { recursive: true });
    if (to !== STAMP) { copyFileSync(join(root, from), join(target, to)); continue; }
    const source = readFileSync(join(root, from), 'utf8');
    const stamped = source.replace("export const COMMIT = '';", `export const COMMIT = '${commit}';`);
    if (commit && stamped === source) throw new Error(`${STAMP} has no empty COMMIT line to fill`);
    writeFileSync(join(target, to), stamped);
  }
  return { out: target, files: files.length, commit };
}

/** @returns {string} */
export function currentCommit() {
  if (/^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA ?? '')) return /** @type {string} */ (process.env.GITHUB_SHA);
  try {
    return execFileSync('git', ['-C', REPO, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { out, files, commit } = buildSite({ out: process.argv[2] || join(REPO, 'site'), commit: currentCommit() });
  console.log(`build-site: ${files} files copied to ${out}, commit ${commit || 'unknown'}`);
}
