// The test server: assembles the site into a temporary folder and serves it under /portfolio-app/, plus one
// extra page on the same origin that is not part of the app (the page that tries to read the offline copy).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite, currentCommit } from '../scripts/build-site.mjs';
import { createSiteServer, BASE } from '../scripts/serve.mjs';

const port = Number(process.argv[2] || 4173);
const dir = join(mkdtempSync(join(tmpdir(), 'capitalos-site-')), 'site');
const { files, commit } = buildSite({ out: dir, commit: currentCommit() });
const server = createSiteServer({ dir, extra: { '/dump.html': fileURLToPath(new URL('./pages/dump.html', import.meta.url)) } });
server.listen(port, () => console.log(`e2e: ${files} files at http://localhost:${port}${BASE}, commit ${commit || 'unknown'}`));

const stop = () => { server.close(); rmSync(join(dir, '..'), { recursive: true, force: true }); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
