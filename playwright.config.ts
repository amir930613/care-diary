import { defineConfig, devices } from '@playwright/test';

const channel = { launchOptions: { executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' } };
const ru = { locale: 'ru-RU', timezoneId: 'Europe/Berlin' };
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  workers: 4,
  timeout: 45_000,
  reporter: 'list',
  use: { baseURL: process.env.BASE_URL ?? 'http://localhost:4173/', acceptDownloads: true, ...ru },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: true },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'], ...ru, ...channel } },
    // iPhone screen sizes. WEBKIT=1 runs them in Playwright's WebKit instead of Chrome (npx playwright install webkit).
    ...(['iPhone 15', 'iPhone SE (3rd gen)'] as const).map((d) => ({ name: d, use: { ...devices[d], ...ru, ...(process.env.WEBKIT ? {} : { ...channel, defaultBrowserType: 'chromium' as const }) } })),
  ],
});
