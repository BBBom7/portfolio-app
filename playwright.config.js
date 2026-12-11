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
    browserName: 'chromium',
    viewport: { width: 393, height: 852 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'allow',
  },
  webServer: {
    command: `node e2e/server.mjs ${PORT}`,
    url: `http://localhost:${PORT}/portfolio-app/`,
    reuseExistingServer: false,
    stdout: 'pipe',
  },
});
