#!/usr/bin/env node
// Privacy check for this public repo. Runs before every commit and in CI.
//
// It walks every file in the working tree (tracked or not, ignored or not; only .git and node_modules are skipped),
// so a personal file is caught even before it is staged. It fails on:
//   - any path with a folder named data, test-fixtures, legacy or evidence;
//   - any file named PLAN.md;
//   - any GitHub token pattern or private-key header in a file's text.
// It knows nothing personal itself. The private repo's privacy scan checks for the owner's real terms.
//
// Usage: node scripts/privacy-check.mjs [root]    (root defaults to the repo root)

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_DIRS = new Set(['.git', 'node_modules']);
const FORBIDDEN_DIRS = new Set(['data', 'test-fixtures', 'legacy', 'evidence']);
const FORBIDDEN_NAMES = new Set(['PLAN.md']);
const MAX_TEXT_BYTES = 5 * 1024 * 1024;

/** @type {{ name: string, re: RegExp }[]} */
export const SECRET_PATTERNS = [
  { name: 'GitHub classic token', re: /ghp_[A-Za-z0-9]{36}/ },
  { name: 'GitHub fine-grained token', re: /github_pat_[A-Za-z0-9_]{22,}/ },
  { name: 'GitHub OAuth token', re: /gho_[A-Za-z0-9]{36}/ },
  { name: 'Private key header', re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/ },
];

/**
 * Lists every file under root as a forward-slash relative path.
 * @param {string} root
 * @returns {string[]}
 */
export function listFiles(root) {
  /** @type {string[]} */
  const out = [];
  /** @param {string} dir */
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(join(dir, entry.name));
      } else if (entry.isFile()) {
        out.push(relative(root, join(dir, entry.name)).split(sep).join('/'));
      }
    }
  };
  walk(root);
  return out.sort();
}

/**
 * Returns the reason a path is forbidden, or null.
 * @param {string} path forward-slash relative path
 * @returns {string | null}
 */
export function pathProblem(path) {
  const parts = path.split('/');
  const name = parts[parts.length - 1];
  if (FORBIDDEN_NAMES.has(name)) return `file named ${name}`;
  const dir = parts.slice(0, -1).find((p) => FORBIDDEN_DIRS.has(p));
  if (dir) return `inside a folder named ${dir}/`;
  return null;
}

/**
 * Returns the names of secret patterns found in the text, with line numbers. Never returns the matched text.
 * @param {string} text
 * @returns {{ name: string, line: number }[]}
 */
export function secretProblems(text) {
  /** @type {{ name: string, line: number }[]} */
  const found = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    for (const p of SECRET_PATTERNS) if (p.re.test(line)) found.push({ name: p.name, line: i + 1 });
  });
  return found;
}

/**
 * Runs the whole check under root.
 * @param {string} root
 * @returns {{ files: number, problems: string[] }}
 */
export function check(root) {
  const files = listFiles(root);
  /** @type {string[]} */
  const problems = [];
  for (const f of files) {
    const why = pathProblem(f);
    if (why) problems.push(`${f}: ${why}`);
    const full = join(root, f);
    if (statSync(full).size > MAX_TEXT_BYTES) continue;
    const text = readFileSync(full, 'utf8');
    for (const s of secretProblems(text)) problems.push(`${f}:${s.line}: ${s.name}`);
  }
  return { files: files.length, problems };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..');
  const { files, problems } = check(root);
  if (problems.length) {
    console.error(`privacy-check: FAIL, ${problems.length} problem(s) in ${files} files`);
    for (const p of problems) console.error('  ' + p);
    process.exit(1);
  }
  console.log(`privacy-check: pass, ${files} files checked`);
}
