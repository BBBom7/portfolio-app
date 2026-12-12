#!/usr/bin/env node
// Serves the assembled site the way GitHub Pages does: under /portfolio-app/, with each file's own content
// type. For local use and for the browser tests; it never runs in production.
//
// Usage: node scripts/serve.mjs [port]     (assembles site/ first; default port 4173)

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, currentCommit } from './build-site.mjs';
import { REPO } from './site-files.mjs';

export const BASE = '/portfolio-app/';

/** @type {Record<string, string>} */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

/**
 * @param {object} o
 * @param {string} o.dir                        the assembled site
 * @param {Record<string, string>} [o.extra]    other pages on the same origin, by address: for tests only
 * @returns {import('node:http').Server}
 */
export function createSiteServer({ dir, extra = {} }) {
  const root = normalize(dir + sep);
  return createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    /** @type {string | null} */
    let file = null;
    if (Object.hasOwn(extra, path)) file = extra[path];
    else if (path.startsWith(BASE)) {
      const inside = normalize(join(root, path.slice(BASE.length) + (path.endsWith('/') ? 'index.html' : '')));
      if (inside.startsWith(root)) file = inside;
    }
    try {
      if (!file || !(await stat(file)).isFile()) throw new Error('not a file');
      res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(await readFile(file));
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end('Not found');
    }
  });
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const port = Number(process.argv[2] || 4173);
  const { out, files } = buildSite({ out: join(REPO, 'site'), commit: currentCommit() });
  createSiteServer({ dir: out }).listen(port, () => console.log(`serving ${files} files at http://localhost:${port}${BASE}`));
}
