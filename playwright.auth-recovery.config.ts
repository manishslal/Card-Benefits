import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/auth-batch',
  testMatch: 'reset-page.spec.ts',
  use: { baseURL: 'http://127.0.0.1:3201', browserName: 'chromium' },
  webServer: {
    command: 'npm run dev -- -p 3201',
    url: 'http://127.0.0.1:3201/reset-password',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
