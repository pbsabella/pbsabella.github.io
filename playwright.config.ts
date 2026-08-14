import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const BASE_URL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './playwright/smoke',
  fullyParallel: true,
  timeout: 60_000,
  expect: {
    timeout: 6_000,
  },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['github'], ['html', { outputFolder: 'playwright-report', open: 'never' }]]
    : [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  // Point PLAYWRIGHT_BASE_URL at an external deployment (e.g. the Percy baseline
  // run) to skip the local preview server entirely.
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: `npm run preview -- --host 127.0.0.1 --port ${PORT}`,
        url: BASE_URL,
        timeout: 180_000,
        reuseExistingServer: !process.env.CI,
      },
  projects: [
    {
      name: 'chromium',
      testIgnore: /contrast\.smoke\.spec\.ts/,
      use: { ...devices['Desktop Chrome'] },
    },
    // The contrast sweep screenshots hundreds of elements per test; running it
    // in the shared chromium pool saturates the CPU and causes timeouts. Give
    // it a single worker so it runs serially without aborting on failure.
    {
      name: 'chromium-contrast',
      testMatch: /contrast\.smoke\.spec\.ts/,
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
});
