# E2: Installable web app (design note)

## Goal
The production build installs to a phone's home screen and opens with no network. Progress lives in IndexedDB; the worker never touches it.

## Pieces
- **Manifest** (`public/manifest.webmanifest`): name, short name, `display: standalone`, `start_url`/`scope` `./` and relative icon paths, so any `base` works. `theme_color`/`background_color` equal `--bg` in `src/ui/theme.css` (a test pins this). Icons: a starburst in the accent colour on black, drawn as shapes (no fonts), rendered to PNG at 192, 512, a maskable 512 (art inside the safe zone) and a 180 apple-touch icon. Source SVG and the generator script are committed.
- **Worker** (`pwa/sw.js`, hand-written, no dependency): a template with two tokens, a build version and the precache list. Written to `dist/sw.js` by a small Vite plugin (`pwa/plugin.ts`, build only). Pure pieces (`pwa/precache.ts`: asset list and version hash) have unit tests; the worker itself is unit-tested in a fake scope with a fake CacheStorage.
- **Strategy**: install precaches the shell (`./`, JS, CSS, manifest, icons) into `kotoburst-shell-<version>`; activate deletes every other `kotoburst-shell-*` cache; fetch serves same-origin GET cache-first, navigations get the cached `./`. Fonts (about 58 MB of glyph slices) are not precached: they are cached on first use in a persistent `kotoburst-fonts` cache (hashed names, immutable). Anything else, other origins and non-GET go straight to the network. `skipWaiting` + `clients.claim`: a new build takes over at the next load, no prompt.
- **Version**: hash of the precached files' names and contents, so an identical build yields an identical worker (no needless update) and any change replaces the cache.
- **Registration** (`src/app/pwa.ts`): only when `import.meta.env.PROD`, after `load`, in try/catch; no worker support or a refusal is silent. Dev and the existing e2e never register.
- **Base path**: Vite `base` stays `/` by default and can be set with `BASE_PATH`; the worker resolves URLs against its registration scope.

## Verification
Vitest for the pieces; `npm run test:pwa` builds, serves with `vite preview`, and drives it in Playwright (registers, goes offline, reloads, manifest and icons fetchable). A dev e2e asserts no worker registers there.
