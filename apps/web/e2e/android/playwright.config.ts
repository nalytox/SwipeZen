import { defineConfig } from '@playwright/test'

// Against the app installed in an emulator, not a browser. It runs in .github/workflows/android.yml.
export default defineConfig({
  testDir: '.',
  testMatch: '*.android.ts',
  outputDir: '../../test-results/android',
  forbidOnly: !!process.env.CI,
  // The tests are one flow on one phone: repeating only the one that failed would start halfway.
  retries: 0,
  workers: 1,
  timeout: 3 * 60_000,
  expect: { timeout: 20_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  webServer: {
    command: 'npm run dev -w @swipzen/api',
    cwd: '../../../..',
    // Without a session it answers 401, which Playwright accepts as a server that is ready.
    url: 'http://localhost:3000/api/v1/auth/me',
    stdout: 'pipe',
    reuseExistingServer: !process.env.CI,
    env: {
      // Where the app lives inside the WebView.
      WEB_ORIGIN: 'https://localhost',
      AUTH_RATE_LIMIT: '1000',
      MAIL_TRANSPORT: 'memory',
    },
  },
})
