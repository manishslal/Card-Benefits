import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/ui-polish',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  retries: 0,
  workers: 2,
  reporter: 'list',
  outputDir: '/tmp/cardtrack-ui-polish-results',
  use: { baseURL: 'http://127.0.0.1:4178', browserName: 'chromium', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: { command: 'node node_modules/vite/bin/vite.js --config tests/ui-polish/harness/vite.config.mjs', url: 'http://127.0.0.1:4178', reuseExistingServer: false },
});
