// The test server: assembles the site into a temporary folder and serves it under /portfolio-app/, plus two
// extra pages on the same origin that are not part of the app: one that tries to read the offline copy, one
// that shows the app inside a frame, and one that mounts each component by itself with the demo's made-up data.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, currentCommit } from '../scripts/build-site.mjs';
import { createSiteServer, BASE } from '../scripts/serve.mjs';

const port = Number(process.argv[2] || 4173);
const dir = join(mkdtempSync(join(tmpdir(), 'capitalos-site-')), 'site');
const { files, commit } = buildSite({ out: dir, commit: currentCommit() });
const page = (/** @type {string} */ name) => fileURLToPath(new URL(`./pages/${name}`, import.meta.url));
const server = createSiteServer({ dir, extra: {
  '/dump.html': page('dump.html'), '/frame.html': page('frame.html'),
  '/components.html': page('components.html'), '/components.js': page('components.js'), '/components.css': page('components.css'),
}  });
server.listen(port, () => console.log(`e2e: ${files} files at http://localhost:${port}${BASE}, commit ${commit || 'unknown'}`));

const stop = () => { server.close(); rmSync(join(dir, '..'), { recursive: true, force: true }); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
