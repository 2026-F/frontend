import { defineConfig } from '@playwright/test';

const host = '127.0.0.1';
const port = 3100;
const baseURL = `http://${host}:${port}`;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  workers: process.env.CI ? 1 : undefined,
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run dev -- --hostname ${host} --port ${port}`,
    url: baseURL + '/mypage/orders',
    reuseExistingServer: false,
    timeout: 120_000,
    // API fixtures use the app origin, even when .env.local points to a real backend.
    env: {
      NEXT_PUBLIC_API_BASE_URL: '',
      BACKEND_ORIGIN: '',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  },
});
