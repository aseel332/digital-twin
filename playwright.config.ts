import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // They all share one graphics card, so more at once only makes each of them slower.
  workers: process.env.CI ? undefined : 4,
  // CI machines draw everything without a graphics card, which is slow.
  timeout: process.env.CI ? 60_000 : 30_000,
  expect: { timeout: process.env.CI ? 20_000 : 5_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Recording every test would slow down CI, so only a retry is recorded there.
    trace: process.env.CI ? 'on-first-retry' : 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Full Chromium: the smaller headless build can't capture the mouse.
        channel: 'chromium',
        viewport: { width: 1280, height: 720 },
        // CI machines have no graphics card, so WebGL runs in software there.
        launchOptions: { args: process.env.CI ? ['--enable-unsafe-swiftshader'] : [] },
      },
    },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
});
