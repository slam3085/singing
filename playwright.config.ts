import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const basePath = process.env.PLAYWRIGHT_PAGES === '1' ? '/singing/' : '/';
const baseURL = `http://127.0.0.1:4173${basePath}`;

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  globalSetup: './e2e/setup.ts',
  workers: 1,
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    permissions: ['microphone'],
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${resolve('test-results/voice.wav')}`,
      ],
    },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['iPhone 13'], defaultBrowserType: 'chromium' } },
    {
      name: 'webkit-notation',
      testMatch: 'notation.spec.ts',
      use: {
        ...devices['iPhone 13'],
        browserName: 'webkit',
        launchOptions: { args: [] },
        permissions: [],
      },
    },
  ],
  webServer: {
    command: `npm run preview -- --base ${basePath}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
