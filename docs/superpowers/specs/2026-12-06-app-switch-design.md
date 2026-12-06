# App switch to the lexicon-backed core (L2b): design

Status: approved and built (branch `l2b-app-switch`). Date: 2026-12-06. Branch `l2b-app-switch`. Ticket: L2b in `docs/backlog.md`. Builds on `2026-12-06-lexicon-storage-source-design.md` (L2) and `2026-12-06-jmdict-verbs-design.md` (M1). **[call]** marks the writer's decisions; the rest was approved by the owner.

## Intent

The app reads `content/lexicon/core.json` (100 JMdict verbs) instead of `verbs.json`, progress becomes source-independent (v3), and existing progress moves over once, against real JMdict ids.

## What users see

The deck grows from 10 to 100 verbs, unlocked 10 at a time (the interim stage rule); the first ten are the same verbs in the same order; meanings are the first two JMdict glosses. Existing progress is kept.

## Design

1. **Source.** `src/content/bundled.ts` exports the validated `core.json` (checked with the bundled section ids). `buildAppSource` makes a `lexiconSource` over it plus stored lexicons; lessons and insights stay bundled. `Activity.deckId` becomes `conjugation-lexicon`.
2. **Order in `Session.init`:** open the store, load stored lexicons (a failure is a warning), build the source, give the store the migration, load progress, load decks/lessons/insights.
3. **Migration lives in the store.** `ProgressStore` gets an optional `setMigration(fn)`. `load` and the merge inside `save` run it on whatever is stored, and the store always writes v3. A stored v2 text is therefore rewritten as v3 on the first load (no old `conjugation:core:…` lines survive). The lexicon source supplies the maps (`legacyIds` from the index; `conjugation-core` -> `conjugation-lexicon` for `depth`) as `source.migration`. `Session` also runs the same pure function on the loaded state, so a store without the hook still works.
4. **Rollback backup.** The first time a stored v2 text is replaced, the store keeps it under `progress.v2-backup` (never overwritten once present). An older build cannot read v3 (it would park it as corrupt and start empty), so the backup is what a rollback or a support request can restore from. **[call, approved]**
5. **Failures.** A `core.json` that does not validate, or a deck that cannot be built, is the existing "Could not load content" error screen (bundled data). A stored lexicon that fails to load is skipped and listed in `Session.warnings`. Migration warnings (a card with no legacy match, kept as is) go to `Session.warnings` too, once each.
6. **Left alone:** `verbs.json` and `bundledSource.deck`, which many tests use as the ten-verb fixture, and `importLegacyV1`'s deck argument. Removing them is a cleanup for when those tests move to the lexicon deck.

## Non-goals

Progress export/import (E1: a v2 backup imported later also needs `migrateToV3`), import UI (I3), the credits screen (M4), deleting `verbs.json`.

## Approaches

The migration could run in `Session` only (simple, but `save` merges with stored text, so legacy lines would live on forever) or in the store (chosen: one place, the merge sees migrated data). A separate IndexedDB version bump as a fence against stale tabs is not needed: this release already moves the database from 1 to 2, and a tab on the old build cannot open a newer version; it blocks, and the new tab falls back to memory.

## Tests

Unit: store migration and backup (memory and IndexedDB), `buildAppSource`, `Session` with the real app source (ten legacy verbs first, v2 progress migrated, warnings). E2E: a version 1 database seeded with v2 progress opens, keeps its progress, and ends as v3 with `jm…` ids and a backup; the 45 existing e2e tests still pass, and any that must change are reported as rulings.
