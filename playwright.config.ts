import { defineConfig, devices } from '@playwright/test';
import { HA_URL } from './tests/ha/container.ts';

export default defineConfig({
  testDir: './tests',
  globalSetup: './tests/ha/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 4,
  timeout: 45_000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: HA_URL,
    // HA follows the browser language. German covers the translations and the decimal comma.
    locale: 'de-DE',
    actionTimeout: 10_000,
    // HA's service worker would cache resources
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
});
