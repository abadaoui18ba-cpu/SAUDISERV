import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;
/**
 * A second copy of the app where no provider sends messages, so shops send them themselves
 * (e2e/by-hand.spec.ts): started in CI; locally, those tests run when E2E_HAND_PORT names a
 * running one, as `next dev` allows one server per folder.
 */
const handPort = process.env.E2E_HAND_PORT ?? (process.env.CI ? '3101' : undefined);
if (handPort) process.env.E2E_HAND_PORT = handPort;
/** The job worker's health port: the tests wait for it, as messages go only through it. */
const workerPort = Number(process.env.E2E_WORKER_PORT ?? 3199);
/** The stand-in for ZATCA (tests/support/zatca.ts) that e-invoicing talks to in these tests. */
const zatcaPort = Number(process.env.E2E_ZATCA_PORT ?? 3198);
const zatca = { ZATCA_ENV: 'sandbox', EINV_KEY_SECRET: 'not-a-secret-browser-tests-only-0123456789', ZATCA_URL: `http://127.0.0.1:${zatcaPort}/e-invoicing` };
/** The browsers say they are automated, so their pages are never recorded as visits (e2e/tracking.spec.ts uses a person's). */
const userAgent = `${devices['Desktop Chrome'].userAgent} Playwright`;

// Google sign-in set up with a made-up client, so its button shows: the tests stand in for Google's page.
// Emails and texts on, kept in the development outbox, where the tests read the codes and links.
// Its own address in the links it gives, whatever .env says: a worker's phone is tied to it (e2e/people.spec.ts).
const settings = { APP_URL: baseURL, GOOGLE_CLIENT_ID: 'khayt-e2e.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'not-a-secret-e2e-only', EMAIL_DRIVER: 'dev', SMS_DRIVER: 'dev', ...zatca };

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
    { command: `pnpm exec tsx --conditions=react-server tests/support/zatca-server.ts ${zatcaPort}`, port: zatcaPort, reuseExistingServer: !process.env.CI, timeout: 30_000 },
    {
      // CI builds first and serves the production build; locally the dev server is enough.
      command: process.env.CI ? `pnpm start -p ${port}` : `pnpm dev -p ${port}`,
      url: baseURL,
      env: settings,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    ...(process.env.CI && handPort
      ? [{ command: `pnpm start -p ${handPort}`, url: `http://localhost:${handPort}`, env: { ...settings, SMS_DRIVER: 'hand', APP_URL: `http://localhost:${handPort}` }, timeout: 180_000 }]
      : []),
    {
      // The worker sends the customer messages the tests read in the development outbox.
      command: 'pnpm worker',
      url: `http://localhost:${workerPort}/health`,
      env: { APP_URL: baseURL, WORKER_HEALTH_PORT: String(workerPort), SMS_DRIVER: 'dev', ...zatca },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
