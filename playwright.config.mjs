import { defineConfig, devices } from '@playwright/test'
const url = process.env.BRAWL_TEST_URL || 'http://127.0.0.1:5186'

export default defineConfig({
  testDir: './tests/browser',
  timeout: 240_000,
  workers: 3,
  use: {
    baseURL: url,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'keyboard', use: { viewport: { width: 1280, height: 820 } } },
    { name: 'touch', use: { ...devices['Pixel 7'], deviceScaleFactor: 1 } },
    { name: 'gamepad', use: { viewport: { width: 1100, height: 760 } } },
    { name: 'roxy-keyboard', use: { viewport: { width: 1100, height: 760 } } },
  ],
  webServer: process.env.BRAWL_TEST_URL
    ? undefined
    : {
        command: 'npm run dev -- --host 127.0.0.1 --port 5186 --strictPort',
        url,
        reuseExistingServer: !process.env.CI,
      },
})
