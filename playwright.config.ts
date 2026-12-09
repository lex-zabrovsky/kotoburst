import { defineConfig } from '@playwright/test';

// E2E_PORT lets several checkouts run the suite at the same time.
const PORT = Number(process.env.E2E_PORT ?? 5273);

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 390, height: 780 } },
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
