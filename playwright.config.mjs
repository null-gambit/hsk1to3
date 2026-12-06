/**
 * HSK 3.0 Nightly Studio — Playwright E2E config (chromium only, criterion #7).
 *
 * - Serves the project root on http://localhost:4173 via `http-server`.
 * - Single browser (chromium), phone-shell viewport (440 × 880).
 * - No parallelism (shared localStorage cleanliness between tests).
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  outputDir: 'test-results',
  retries: 0,
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 440, height: 880 },
    actionTimeout: 5000,
    navigationTimeout: 8000,
    ignoreHTTPSErrors: true,
    captureHeapSnapshotAfterFailure: false
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 440, height: 880 } }
    }
  ],
  webServer: {
    command: 'npx http-server . -p 4173 -c-1 --silent',
    port: 4173,
    reuseExistingServer: !process.env.CI,
    timeout: 15000
  }
});
