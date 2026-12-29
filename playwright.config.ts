import { defineConfig, devices } from '@playwright/test';

// Another port lets two copies of the project run their tests at the same time.
const port = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', launchOptions: { executablePath: process.env.CHROMIUM_PATH } },
  projects: [
    { name: 'laptop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: { command: `npm run build && npm run preview -- --port ${port} --strictPort`, port, reuseExistingServer: true, timeout: 120_000 },
});
