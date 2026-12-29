import os from 'node:os';
import { defineConfig, devices } from '@playwright/test';

const shouldStartWebServer = process.env.PLAYWRIGHT_SKIP_WEBSERVER !== '1';
const isCI = !!process.env.CI;
const localWorkers = Math.min(4, Math.max(1, os.cpus().length - 1));

export default defineConfig({
  testDir: './test',
  testMatch: /.*\.spec\.js/,
  timeout: isCI ? 120_000 : 60_000,
  expect: {
    timeout: isCI ? 20_000 : 10_000,
  },
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI
    ? [['list'], ['github'], ['html', { open: 'never' }]]
    : [['list']],
  // Every test owns its own `page` fixture, so per-test parallelism is safe.
  // Local runs use up to 4 workers (override via PLAYWRIGHT_WORKERS); CI uses 2.
  fullyParallel: true,
  workers: process.env.PLAYWRIGHT_WORKERS
    ? Number(process.env.PLAYWRIGHT_WORKERS)
    : (isCI ? 2 : localWorkers),
  use: {
    baseURL: 'http://127.0.0.1:4173/mapping_elf/',
    trace: 'retain-on-failure',
    viewport: { width: 1280, height: 900 },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: shouldStartWebServer ? {
    command: 'node ./node_modules/vite/bin/vite.js preview --host 127.0.0.1',
    url: 'http://127.0.0.1:4173/mapping_elf/',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  } : undefined,
});
