import { defineConfig, devices } from '@playwright/test';

import { E2E } from './e2e/support/env';

/**
 * End-to-end journeys against a real StreetBiz-BE and a real SQL Server database
 * (e2e/README.md). Vitest covers screens one at a time with mocked APIs; these cover what
 * only shows up when the parts run together: several accounts acting on the same records,
 * live updates between browsers, sandbox payments, and tabs of one browser.
 *
 * The API is not started here -- it needs its database -- so start it first (CI does,
 * see .github/workflows/e2e.yml). The web app is started on its own port with the
 * sandbox payment buttons on.
 */
export default defineConfig({
  testDir: './e2e/tests',
  // The journeys share one database and some read each other's live updates: one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalSetup: './e2e/support/global-setup.ts',
  use: {
    baseURL: E2E.webUrl,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Video needs Playwright's ffmpeg, which CI installs; a local run with PW_CHANNEL=chrome may not have it.
    video: process.env.CI ? 'retain-on-failure' : 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // PW_CHANNEL=chrome runs the installed Chrome instead of downloading Playwright's.
        ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: {
    command: `npx vite --port ${new URL(E2E.webUrl).port} --strictPort`,
    url: E2E.webUrl,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      VITE_API_BASE_URL: `${E2E.apiUrl}/api`,
      VITE_USE_MOCK_API: 'false',
      VITE_APP_ENV: 'development',
      VITE_ENABLE_PHASE_2: 'true',
      VITE_ENABLE_PAYMENT_SANDBOX: 'true',
      VITE_ENABLE_AI_COMPLIANCE: 'false',
      VITE_ENABLE_PUSH_NOTIFICATIONS: 'false',
      VITE_ENABLE_CHATBOT: 'false',
    },
  },
});
