import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { emitServiceWorker } from './emit.ts';

/** Production build only: after `vite build` has written `dist/`, add the service worker listing what the build produced. */
export function serviceWorker(): Plugin {
  let outDir = '';
  return {
    name: 'kotoburst-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      emitServiceWorker(outDir);
    },
  };
}
