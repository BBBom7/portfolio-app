// Browser tests. They run against the assembled site, served the way GitHub Pages serves it, with the GitHub
// API replaced by a stand-in that holds made-up data. Nothing real is ever used here.
import { defineConfig } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.js',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [['list']],
  timeout: 30000,
  use: {
    baseURL: `http://localhost:${PORT}/portfolio-app/`,
    viewport: { width: 393, height: 852 },
    hasTouch: true,
  },
  // Chromium runs every test, with the app's service worker. It is the browser that gates CI and the deploy:
  // `npm run e2e` runs it alone.
  //
  // WebKit, the engine behind Safari, runs without the worker. Playwright supports service workers in Chromium
  // only, and its routes do not see requests from a page a worker controls: in WebKit the app's calls to
  // api.github.com went past the stand-in to the real GitHub (found 11 Dec 2026). So the tests that need the
  // worker (offline, install) and the ones that need Chromium's virtual passkey provider skip WebKit, each
  // with its reason. Playwright's own virtual passkey, which works in every browser, was tried at 1.65.2: it
  // answers neither PRF nor largeBlob, the two ways the app gets its key, so those three tests still skip.
  // Every test, in both browsers, fails if a request to api.github.com misses the stand-in.
  //
  // WebKit gates nothing (decided 12 Dec 2026). On the development PC its test build often hangs after the last
  // test, does not reliably report a request that was cut off, and reports requests dropped by a reload as page
  // errors. `npm run e2e:webkit` runs it, and CI runs it as a job of its own that cannot fail the build.
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', isMobile: true, serviceWorkers: 'allow' } },
    { name: 'webkit', use: { browserName: 'webkit', serviceWorkers: 'block' } },
  ],
  webServer: {
    command: `node e2e/server.mjs ${PORT}`,
    url: `http://localhost:${PORT}/portfolio-app/`,
    reuseExistingServer: false,
    stdout: 'pipe',
  },
});
