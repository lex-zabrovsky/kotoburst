import { defineConfig } from '@playwright/test';

// The installable-app check runs against the production build served by `vite preview`, never the dev server
// (the service worker exists only in the build). PWA_PORT picks the port, PWA_BASE the base path to build and serve under.
const PORT = Number(process.env.PWA_PORT ?? 4273);
const BASE = process.env.PWA_BASE ?? '/';

export default defineConfig({
  testDir: 'e2e-preview',
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 390, height: 780 }, serviceWorkers: 'allow' },
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}${BASE}`,
    env: { BASE_PATH: BASE },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
