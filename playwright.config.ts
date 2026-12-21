import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;
/** The job worker's health port: the tests wait for it, as messages go only through it. */
const workerPort = Number(process.env.E2E_WORKER_PORT ?? 3199);
/** The browsers say they are automated, so their pages are never recorded as visits (e2e/tracking.spec.ts uses a person's). */
const userAgent = `${devices['Desktop Chrome'].userAgent} Playwright`;

export default defineConfig({
  testDir: 'e2e',
  // Removes what earlier runs left in the database and checks the demo owner can sign in.
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'off',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], userAgent, viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'phone',
      use: { ...devices['Desktop Chrome'], userAgent, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
  webServer: [
    {
      // CI builds first and serves the production build; locally the dev server is enough.
      command: process.env.CI ? `pnpm start -p ${port}` : `pnpm dev -p ${port}`,
      url: baseURL,
      // Google sign-in set up with a made-up client, so its button shows: the tests stand in for Google's page.
      // Emails on, kept in the development outbox, where the tests read the codes and links.
      env: { GOOGLE_CLIENT_ID: 'khayt-e2e.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'not-a-secret-e2e-only', EMAIL_DRIVER: 'dev' },
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      // The worker sends the customer messages the tests read in the development outbox.
      command: 'pnpm worker',
      url: `http://localhost:${workerPort}/health`,
      env: { WORKER_HEALTH_PORT: String(workerPort) },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
