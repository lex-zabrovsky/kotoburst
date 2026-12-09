import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { serviceWorker } from './pwa/plugin.ts';

export default defineConfig({
  // Served from the site root unless BASE_PATH says otherwise (e.g. `BASE_PATH=/kotoburst/ npm run build`).
  base: process.env.BASE_PATH ?? '/',
  plugins: [svelte(), serviceWorker()],
  test: { environment: 'node', include: ['tests/**/*.test.ts'], setupFiles: ['tests/setup.ts'] },
});
