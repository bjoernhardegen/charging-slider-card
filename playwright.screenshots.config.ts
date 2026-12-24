import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

/** Regenerates the README images: npm run screenshots */
export default defineConfig(base, {
  testDir: './screenshots',
  globalSetup: './tests/ha/global-setup.ts',
  timeout: 120_000,
  reporter: 'list',
  use: {
    locale: 'en-US',
    colorScheme: 'dark',
    deviceScaleFactor: 2,
    viewport: { width: 1000, height: 960 },
    trace: 'off',
  },
});
