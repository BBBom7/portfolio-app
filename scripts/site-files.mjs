// Which repo files make up the published site, and where each one sits in it.
//
// The site is assembled by copying, with no other build step:
//   app/**            -> the top of the site (index.html, sw.js, manifest, styles, icons, probe/), as before;
//   app/js/**         -> app/js/**      the one exception: the app's code keeps its repo path,
//   engine/*.js       -> engine/*.js    so that its imports of the engine and of the shared job files
//   job/<shared>      -> job/<shared>   ("../../engine/index.js") are the same path in the repo and on the site.
// Tests are never published. Of job/, only the files below are: they read no file, no key and no clock.

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../', import.meta.url));

/** The job files the app shares with the jobs. */
export const SHARED_JOB_FILES = ['job/schema-core.js', 'job/quotes.js', 'job/calendar.js', 'job/holidays-london.json'];

/** The service worker, by its site path. It carries the fingerprint of the other files. */
export const WORKER = 'sw.js';

/** The one file the assembly writes instead of copying: it holds the commit the site was made from. */
export const STAMP = 'app/js/build.js';

/**
 * @param {string} dir
 * @param {string} [base]
 * @returns {string[]} forward-slash paths under dir
 */
function walk(dir, base = '') {
  return readdirSync(join(dir, base), { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return e.name === 'test' ? [] : walk(dir, `${base}${e.name}/`);
    return e.isFile() ? [`${base}${e.name}`] : [];
  });
}

/**
 * @param {string} [root] a checkout of this repo
 * @returns {Array<{ from: string, to: string }>} repo path and site path of every published file, sorted by site path
 */
export function siteFiles(root = REPO) {
  const out = [
    ...walk(join(root, 'app')).map((p) => ({ from: `app/${p}`, to: p.startsWith('js/') ? `app/${p}` : p })),
    ...readdirSync(join(root, 'engine'), { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith('.js')).map((e) => ({ from: `engine/${e.name}`, to: `engine/${e.name}` })),
    ...SHARED_JOB_FILES.map((p) => ({ from: p, to: p })),
    ...walk(join(root, 'job/schemas')).map((p) => ({ from: `job/schemas/${p}`, to: `job/schemas/${p}` })),
  ].sort((a, b) => (a.to < b.to ? -1 : a.to > b.to ? 1 : 0));
  const seen = new Set();
  for (const { to, from } of out) {
    if (seen.has(to)) throw new Error(`two files would be published as ${to} (one is ${from})`);
    seen.add(to);
  }
  return out;
}
