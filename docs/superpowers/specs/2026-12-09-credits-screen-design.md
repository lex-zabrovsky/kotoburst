# M4: Credits screen (design note)

## Intent

The attribution for the bundled data lives only in `docs/credits.md`. The EDRDG licence needs attribution, so the app itself must show what the bundled lexicons come from and under which licence, offline, with links.

## Approach

- `src/content/credits.ts`: a typed, static list (`CREDITS`) with one entry each for JMdict and KANJIDIC2: name, maker, what we took from it, the licence statement, the attribution text, the source and licence URLs, the dump date. No fetching; links are plain anchors the reader follows.
- `src/hub/settings/Credits.svelte`: renders the list; registered in `sections.ts` as a `credits` section after Session.
- `tests/credits.test.ts` keeps the list and `docs/credits.md` in step: each entry's name, URLs, attribution text, licence name and dump date must appear verbatim in `credits.md`, and each attribution must equal the `source.credits` entry in the bundled lexicon that carries it (the text the app already ships).
- An e2e spec opens Settings and checks the credits, the links and that no request leaves the app.

## Decisions

- Text is quoted from `credits.md`, not paraphrased beyond the two sentences it states ("Attribution is required, and adapted data must be shared under the same terms"; adapted data stays CC BY-SA 4.0, the app code is separate).
- The EDRDG licence page is linked, not summarised further. The open owner question about re-reading it stays open; no licence version or claim beyond `credits.md` is added.
- Kaishi 1.5k: one line saying nothing from it is bundled (as `credits.md` states). Credits for a deck the owner imports are shown per imported lexicon in the Content section, not here.
- Fonts and "Not used" items are out of the list: `credits.md` says fonts are not part of that record.
