import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

if (!process.env.NO_PROXY) {
  process.env.NO_PROXY = 'localhost,127.0.0.1';
}

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000';
const useExternalBase = Boolean(process.env.PLAYWRIGHT_BASE_URL);
const useLocalChromeChannel = !process.env.CI && fs.existsSync('C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe');
const clientStorage = path.resolve(process.cwd(), 'playwright/.auth/client.json');

export default defineConfig({
  testDir: './e2e',
  timeout: 45000,
  expect: {
    timeout: 10000,
  },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  reporter: process.env.CI
    ? [['github'], ['list'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: process.env.CI ? 'retain-on-failure' : 'off',
    contextOptions: {
      reducedMotion: 'reduce',
    },
    timezoneId: 'America/Caracas',
    locale: 'es-VE',
  },
  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        ...(useLocalChromeChannel ? { channel: 'chrome' } : {}),
      },
    },
    {
      name: 'Desktop Chrome',
      dependencies: ['setup'],
      testIgnore: /auth\.setup\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        ...(useLocalChromeChannel ? { channel: 'chrome' } : {}),
        storageState: clientStorage,
      },
    },
    {
      name: 'Mobile (iPhone 14 Viewport)',
      dependencies: ['setup'],
      testMatch: /.*(visual_full_flow|contabilidad_niif|agenda_reservas_clientes|salud_y_rutas_completas).*\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        ...(useLocalChromeChannel ? { channel: 'chrome' } : {}),
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        storageState: clientStorage,
      },
    },
  ],
  ...(useExternalBase
    ? {}
    : {
        webServer: {
          command: 'npx next start -H 127.0.0.1 -p 3000',
          url: baseURL,
          reuseExistingServer: !process.env.CI,
          timeout: 90000,
        },
      }),
});
