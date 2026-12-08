# I3: Import UI (design)

Ticket I3 in `docs/backlog.md`, size M. Needs L2 (lexicon storage) and I2 (media storage), both done.

## Intent

I1 produces a lexicon from an Anki deck, I2 teaches the app to store its media, and nothing in the UI uses either. I3 is the screen that does: the owner picks a lexicon file (and its media bundle), sees what it would add, adds it, sees what is installed, and removes it. The first real file is the `kaishi` lexicon from `scripts/anki/build_deck.py` with its 116 MB bundle from `--media-out`.

The owner chose that a change takes effect after a **reload**, not live.

## Goals

- A "Content" section in hub settings (one entry in `SETTINGS_SECTIONS`).
- Choose a lexicon file, see a preview before anything is written, add it.
- Optionally choose a media bundle; import it with progress and show the full result.
- List installed sources with counts and media status; remove one after a confirmation.
- Say plainly why a file was refused. A malformed or hostile file never breaks the app or the stored content.
- Surface `Session.warnings`, the downgrade confirmation (`RevisionError`) and a lost database connection (R-L2-2).
- A one-line banner on every screen when this tab can no longer save (owner's decision).
- A way out when stored content stops the app from starting: the error screen can remove the imported content and reload (owner's decision).

## Non-goals and anti-goals

- No live rebuild of decks; no mid-mission change. Changes apply on reload.
- Imported verbs do not enter missions yet: they have no `requires` and are reported "left out" until I4. I3 must not hide this and must not try to work around it.
- No playback of audio or pictures (no activity uses them), no cache policy, no export (E1), no credits screen (M4), no drag and drop.
- Nothing derived from a deck is committed, including test fixtures: tests use the synthetic sample.
- Failure to keep data must never look like success (memory-only storage, refused persistence, quota, private browsing).

## Constraints

- `src/core/**` imports no Svelte and touches no `document` or `window` (project rule). Files are read in the component; core takes text and a `Blob`.
- Tests first: every behaviour starts with a failing test.
- Lexicon text is validated by `put` (`parseLexicon`, 16M characters, reserved ids `core` and `kanji`). The component also refuses a lexicon file larger than 50 MB before reading it as text (my call; the format limit is on characters).
- `importMedia` is resumable and checks every file; the media bundle is passed as a `Blob` and never read whole into memory by the UI. `mediaStatus` parses the stored lexicon, so call it once per source per screen refresh (R-I2-3).
- Real project style for the section (match `Display.svelte` and `Settings.svelte`); links from data open with `rel="noopener noreferrer"` and only `https:`.

## Approaches considered

- **A. One add flow (chosen).** One panel with a lexicon picker and an optional bundle picker, a preview, one Add button. A failed or partial media import is retried by choosing the same files again: `put` at the same revision is `unchanged` and files already stored are `kept`, so the retry is cheap.
- **B. Two actions.** "Add lexicon" and a per-source "Add media". Matches the store's shape and allows adding media much later, but needs more UI and more states, and Kaishi always needs both. Rejected.
- **Live rebuild** of decks after an add or remove. Rejected by the owner: reload reuses the tested startup path, covers a tab that lost its connection, and cannot change decks under a running mission.

## Design

**Core: `src/core/content-import.ts`** (pure, no DOM).
- `previewContent(text, installed, { ctx })` returns either `{ ok: false, reason }` (the validator's path-and-reason message, or the reserved-id message) or `{ ok: true, source: { id, title, revision }, counts: { words, kanji, sentences, media, mediaBytes, links }, credits, action }`. `action` is `add` (new id), `replace` (higher revision), `unchanged` (same revision) or `older` (lower revision; needs a confirmed downgrade, with the installed revision). `ctx.sections` carries the bundled lesson section ids so `requires` is checked.
- `addContent(store, text, bundle, { ctx, allowDowngrade, storage, onProgress })` calls `put`, then, if a bundle was given, `importMedia`. It returns `{ lexicon: 'added' | 'replaced' | 'unchanged', media?: MediaImportResult, mediaError?: string }`. A media failure that is not a bug (`MediaUnavailableError`, `MediaSpaceError`, a thrown read) becomes `mediaError`; the lexicon stays stored and the result says so. A `RevisionError` is not caught: the screen avoids it by asking first.
- `describeMediaResult(result)` turns `MediaImportResult` into display lines: stored/kept/missing/ignored counts, the first few `rejected` reasons, `persistence: 'refused'` as "the browser may clear this data when space runs low", and `error` as given. Pure, so it is unit tested.

**Session.** `Session` keeps its store private, so it gains thin methods: `contentSources()` (stored lexicons with title, revision, counts and `mediaStatus`, read once per refresh), `addContent(...)`, `removeContent(id)`, and a `contentAvailable` flag (false for a memory-only store). It also holds `needsReload` (set after a successful add or remove) and `connectionLost`. `connectionLost` becomes true when the store's connection is closed by another tab's upgrade (`IndexedDbStore` already closes it on `versionchange`; the store gains a way to report that) or when a progress `save` fails (`commit` today only sets `persistent = false`). `src/core` stays free of Svelte: the `$state` fields live in `session.svelte.ts` as today.

**Import state lives in `Session`, not in the panel** (my call, from the builder check). A 116 MB import takes seconds; if the owner leaves the section the import keeps running, coming back shows its progress, and a second import cannot start. Add and Remove are both locked while one runs (this avoids the collisions in R-I2-4 and R-I2-6). The panel only holds what is being previewed.

**Lost-connection banner** (owner's decision): `App.svelte` shows one line above every route, hub, briefing and mission, while `connectionLost` is true: "This tab can no longer save your progress. Reload." with a Reload button. The Content section also disables Add and Remove then.

**Recovery from a failed start** (owner's decision): when `init` ends with `session.error` and the store holds stored lexicons, the error screen adds a **Remove imported content and reload** button. It removes every stored lexicon and its media, never touches progress, and reloads. It does not show when no stored lexicon exists (the fault would be the bundled content). Stored lexicons are read before the error is set, so the button has what it needs even though no deck was built.

**Section: `src/hub/settings/Content.svelte`**, registered as `{ id: 'content', title: 'Content', component: Content }`. Top to bottom:
1. Memory-only storage: one sentence saying content cannot be kept, Add disabled. Nothing else shown.
2. **Installed**: per source, title and id, revision, word/sentence/media counts, media status ("2,100 of 4,345 files"), credits, and a Remove button that asks for confirmation inline ("Its words, sentences and media are removed; progress is kept"). Removing never touches progress.
3. **Add content**: lexicon picker, optional bundle picker. Choosing the lexicon runs `previewContent` at once and shows the preview (name, revision, counts, credits, `add`/`replace`/`unchanged`/`older`). An `older` preview shows a confirm checkbox before Add is enabled. A refused file shows its reason and no Add. Add is disabled while an import runs; a progress bar follows `onProgress`.
4. **Result**: the lexicon outcome and `describeMediaResult` lines, then **Reload to apply** (`location.reload()`).
5. **Loading notes**: the count of `session.warnings` with a collapsed list, capped at the first 50 plus "and N more". Short fixed line while I4 is open: imported verbs join missions only once they are given a briefing topic (remove with I4).

State of an add: `idle → previewed | refused → importing → done | failed`; `importing`, `done` and `failed` are held by `Session`. Choosing another file resets it. A thrown error becomes a visible message, never an uncaught rejection.

## Testing

- Unit (`content-import`): preview of each `action`, a reserved id, bad JSON, a bad link; `addContent` with and without a bundle, a downgrade with and without confirmation, media failure keeping the lexicon, progress callback; `describeMediaResult` for each field. Use the existing synthetic Kaishi sample and media bundle helpers.
- Unit (`Session`): content methods against `MemoryStore` and a fake IndexedDB store, `needsReload`, memory-only flag; `connectionLost` after a version change and after a failed save; a second import refused while one runs, and Remove refused too; the remove-all recovery leaves progress untouched.
- e2e: the banner shows when the store reports a lost connection (any route); a stored lexicon that breaks startup (a fixture whose merged deck fails) shows the error screen with the recovery button, and after it the app starts.
- e2e (`e2e/flow.spec.ts` style): add the synthetic lexicon and bundle through the section, see the result, reload, see it listed with its media status, remove it, reload, see it gone; a malformed file shows a reason and changes nothing; progress on bundled verbs is unchanged.
- Render both themes in Chrome headless and WebKit and look at the section.

## Left to the builder

File layout inside the section, copy wording, whether the preview/result lines are one component or two, the exact shape of the connection-lost signal on the store and how a deck-breaking fixture is made, how the synthetic media bundle is generated for e2e, and the visual details within the existing style.

## Closing the ticket

Update `docs/backlog.md` (I3 done, snapshot, follow-ups, R-I2-3/R-I2-5/R-L2-2 resolved) and the `progress-data` block of `docs/progress.html` in the same commit; run `tests/progress-page.test.ts`.
