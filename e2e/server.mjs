// The test server: assembles the site into a temporary folder and serves it under /portfolio-app/, plus two
// extra pages on the same origin that are not part of the app: one that tries to read the offline copy, one
// that shows the app inside a frame, and one that mounts each component by itself with the demo's made-up data.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, currentCommit } from '../scripts/build-site.mjs';
import { generateVapidKeys } from '../job/webpush.js';
import { createSiteServer, BASE } from '../scripts/serve.mjs';

const port = Number(process.argv[2] || 4173);
const dir = join(mkdtempSync(join(tmpdir(), 'capitalos-site-')), 'site');
const { files, commit } = buildSite({ out: dir, commit: currentCommit() });
// The tests need an alerts key in the served copy. The owner's own key is in app/js/config.js; where the file has none (an
// empty line), the served copy gets a made-up one. The repository's file is never changed.
const config = join(dir, 'app/js/config.js');
writeFileSync(config, readFileSync(config, 'utf8').replace("PUSH_PUBLIC_KEY = ''", `PUSH_PUBLIC_KEY = '${generateVapidKeys().publicKey}'`));
const page = (/** @type {string} */ name) => fileURLToPath(new URL(`./pages/${name}`, import.meta.url));
const server = createSiteServer({ dir, extra: {
  '/dump.html': page('dump.html'), '/frame.html': page('frame.html'),
  '/components.html': page('components.html'), '/components.js': page('components.js'), '/components.css': page('components.css'),
}  });
server.listen(port, () => console.log(`e2e: ${files} files at http://localhost:${port}${BASE}, commit ${commit || 'unknown'}`));

const stop = () => { server.close(); rmSync(join(dir, '..'), { recursive: true, force: true }); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
