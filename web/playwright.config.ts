import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end runs against the real API: start the Compose stack and the dev
 * seed first (web/README.md). Not part of CI. Playwright starts the Vite dev
 * server itself unless one is already running on 5173.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    locale: 'ar',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
  projects: [
    { name: 'smoke', testMatch: /smoke\.spec\.ts/, use: { ...devices['Desktop Chrome'] } },
    {
      name: 'screenshots',
      testMatch: /screenshots\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'regions-screens',
      testMatch: /regions-screens\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
