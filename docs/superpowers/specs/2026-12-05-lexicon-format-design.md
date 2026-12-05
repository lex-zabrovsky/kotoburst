# Lexicon model and file format (L1): design

Status: draft for approval. Date: 2026-12-05. Ticket: L1 in `docs/backlog.md`.
Items marked **[call]** are decisions made by the writer, not agreed in conversation. Everything else was stated or approved by the owner.

## Intent and why

kotoburst needs one internal lexicon that every content source feeds and every activity queries: words, kanji, example sentences and media, joined by typed links. The curated base is mined offline from JMdict and KANJIDIC2 (epic M); imported Anki decks (epic I) are matched against it and enriched, so their words can be used in missions right away. A lexicon-backed `ContentSource` (L2) hands `Session` and `Mission` the same `Deck` they get today, so slices 1-4 stay untouched.

L1 defines only the **model and the file format**: types, validators, errors, fixtures, tests. Everything after L1 (storage, mining, import) writes or reads this format, so it has to be right before they start.

## Goals

1. A file format a script (M1) can write and an importer (I1) can write, that the app can validate and reject with an error naming the path and the reason.
2. The same word from two sources shares one progress record (word ids come from the JMdict entry id).
3. Ids are safe inside card ids, progress lines and file paths.
4. Typed links between entities, extensible without a special case (epic C's kanji needs).
5. Attribution (`credits`) travels with the data.
6. A file can hold a word with a sentence, audio and a picture.
7. A hostile or broken file is rejected cheaply and never reaches the app.

## Non-goals

- Storage (L2), sequencing and stages (L3), queries (L4), mining (M), Anki parsing, the Anki field mapping and media storage (I). The field mapping needs the real deck and the owner's input at I1.
- Progress file v3 and the card-id migration. L1 fixes the id contract they rely on; L2 builds them (see Hand-offs).
- Lessons, insights, decks and stages in lexicon files. They stay in the existing content format.
- RDF (N3/Turtle) as the file format, and a Turtle importer. The file stays JSON; a Turtle exporter could be a later ticket.
- The in-memory index and query API. The format fixes its shape (see Triple view); L2/L4 build it.

## Anti-goals

- A format only the miner can write: it must stay hand-writable for fixtures and small imports.
- Silent acceptance: a typo (`requries`) or a bad link that passes validation and later fails as "a verb that never unlocks".
- Per-activity special cases in the format: no `group`, no `stages` field.

## Constraints

- `src/core/**` must not import Svelte or touch `document`/`window`.
- Tests first; each behaviour change starts with a failing test.
- Reuse the existing validator helpers (`fail`, `isObj`, `nonEmpty`, `strArray`) and error style `path: reason`.
- No change to what slices 1-4 do. The existing bundled deck, lessons and insights keep validating.

## Approaches

| | Shape | Trade-off |
|---|---|---|
| 1 | Entity tables, links as fields on the owner (`word.kanji: [ids]`, `sentence.audio: id`) | Readable; every new relation is a schema change. |
| **2 (chosen)** | Entity tables plus an explicit `links` array of `{ type, from, to }` rows, with a small registry of link types | A new relation is a registry row, not a special case. Files are a little less readable; orphan and duplicate links must be validated. |
| 3 | JSON Lines, one entity per line | Streams and names bad lines exactly, but needs a header and cross-line validation; suits JMdict-sized dumps, not what we have. Left for later. |

The owner picked **2**. RDF/Turtle as the file was raised and declined: errors would lose their paths (SHACL for shapes), nested word data (furigana segments, media metadata) would have to be reassembled from triples, and it adds a parser dependency. The owner's underlying point was kept: the lexicon *is* a semantic graph, merging sources is a union, and queries like "all nodes of kind word with tag `pos:v5u`" are the normal access pattern. The Triple view below makes that explicit.

## The format

One JSON document. Text, UTF-8. The module is `src/core/lexicon.ts`.

```json
{
  "format": "kotoburst-lexicon",
  "version": 1,
  "source": {
    "id": "core",
    "title": "kotoburst core verbs",
    "revision": 1,
    "credits": [
      { "id": "jmdict", "name": "JMdict", "licence": "CC BY-SA 4.0",
        "attribution": "Dictionary data from JMdict, (c) the Electronic Dictionary Research and Development Group.",
        "url": "https://www.edrdg.org/jmdict/j_jmdict.html" }
    ]
  },
  "words":     [ ... ],
  "kanji":     [ ... ],
  "sentences": [ ... ],
  "media":     [ ... ],
  "links":     [ { "type": "word-sentence", "from": "jm1358280", "to": "kaishi-s1" } ]
}
```

`words`, `kanji`, `sentences`, `media` and `links` may each be absent or empty; at least one entity must exist. A lexicon file with no entities is rejected: it adds nothing.

**Unknown keys are rejected everywhere** (top level, source, credits, every entity, tag, link): `lexicon.words[3]: unknown key "requries"`. Extension points are exactly three: `tags`, `meta`, and the registries below.

### Source

| Field | Rule |
|---|---|
| `id` | required; `[a-z0-9]{1,24}`, **no hyphen** (so `<source>-…` ids split unambiguously); reserved: `jm`, `kj`. The bundled source is `core`. |
| `title` | required, non-empty, at most 120 characters |
| `revision` | required integer >= 1; the producer bumps it on every new version of the file |
| `credits` | required array (may be empty, e.g. a personal import with no third-party data). Each: `id` (id charset), `name`, `licence`, `attribution` all non-empty strings, `url` optional (`https:` only). Credit ids unique. |

### Ids

Charset for **every id** in the format and for existing item, lesson and insight ids: `[a-z0-9][a-z0-9_-]{0,63}`. No `.`, `:`, tab, space or uppercase, so an id can never break a card id (`<activity>:<id>.<form>.<dir>`), a progress line (tab-separated) or a lesson key (`<activity>:<section>`). **[call]**

| Entity | Id | Scope |
|---|---|---|
| word | `jm<digits>` (JMdict entry id, e.g. `jm1358280`), **or** `<sourceId>-<slug>` for a word JMdict could not match | `jm…` is global: the same word from two sources has one id and one progress record. `<sourceId>-…` belongs to that source. |
| kanji | `kj-<hex codepoint>` (e.g. `kj-98df` for 食) | global, derived from the character; the validator checks it against `char` |
| sentence, media | `<sourceId>-<slug>` | belongs to the source; the validator checks the prefix equals `source.id` |

**How bundled ids map.** Today's `taberu` becomes the word `jm<entry id>` with `legacyIds: ["core:taberu"]`. A legacy id is `<source>:<oldItemId>`, the exact middle of the old card id `conjugation:core:taberu.pos.f`. M1 looks up the real JMdict entry ids; L1 fixtures use clearly marked illustrative ids. Legacy ids are unique within a file and must match `<sourceId>:<id charset>`.

**Importing a source twice.** The source id identifies the source; the file replaces everything that source provided, atomically (validate first; on failure the old one stays). `revision` must be strictly greater than the stored one; equal means "already imported" (no-op), lower is refused unless the user confirms (UI is I3). Progress is keyed by word id, not by source, so replacing or removing a source never touches progress. L1 only requires `revision` to be valid; L2 enforces the rule. **[call]**

### Word

| Field | Rule |
|---|---|
| `id` | required, as above |
| `reading` | required; non-empty kana string |
| `written` | optional; kanji spelling, e.g. `食べる` |
| `furigana` | optional; segments `[["食","た"],["べる"]]`, each `[base]` or `[base, reading]`; the bases joined must equal `written` (so it needs `written`) |
| `alt` | optional, at most 16 of `{ written?, reading }`: other spellings and readings, used by the Anki matcher (I1) |
| `glosses` | required, 1-20 non-empty English strings of at most 200 characters |
| `tags` | optional, see Tags |
| `requires` | optional `{ <activityId>: <sectionId> }`: the briefing topic that unlocks this word for that activity. A word without `requires` is valid; I4 sets the default. |
| `legacyIds` | optional, see above |
| `meta` | optional, see Meta |

**What counts as kana (word-level fields).** `reading`, `alt[].reading` and furigana segment readings accept hiragana, katakana, the long-vowel mark `ー`, the middle dot `・` and the iteration marks `ゝゞヽヾ`; no spaces, no punctuation, no Latin letters or digits. When `furigana` is present, its segments joined (each segment's reading, or its base when it has none) must equal `reading` after folding katakana to hiragana. That catches a typo between the two fields cheaply. **[call]**

`group` is **not** a field: the verb group comes from the `pos:` tags (`v1` -> ru, `v5*` -> u, `vk`/`vs-i` -> irregular) and is derived when a deck is built. `stages` is not a field either: L3 derives them from tags.

### Kanji

`id` (`kj-<hex>`), `char` (exactly one code point, id must match), `meanings` (1-20 non-empty strings), `on` and `kun` optional string arrays (readings, at most 20 each), `tags`, `meta`. Per-kanji furigana is covered by the word's `furigana` segments, not by a kanji field.

### Sentence

`id`, `text` (required, at most 1000 characters), `reading` optional free text of at most 1000 characters (kana plus Japanese punctuation and spaces are normal there, so it is not held to the word-level kana rule), `translation` optional, `furigana` optional (same segment shape; bases joined must equal `text`), `tags`, `meta`. Activities that need a translation filter for it; the format does not insist.

### Media

`id`, `kind` (`audio` or `image`), `mime` (allow-list: `audio/mpeg`, `audio/ogg`, `audio/mp4`, `image/webp`, `image/png`, `image/jpeg`; **no SVG**, as it can carry script), `file` (a relative path inside the import package: no leading `/`, no `..`, no `:`, no backslash, charset `[A-Za-z0-9._/-]`, at most 200 characters), `bytes` (required integer, 1 to the per-file limit), `tags`, `meta`. The file contains no media bytes and no data URLs; I2 stores the actual files and checks them against `bytes` and `mime`. **[call]**

### Links

`{ type, from, to }`; array order is the display order for links from the same `from`. A small registry in code fixes which entity kinds each type joins:

| Type | From | To |
|---|---|---|
| `word-kanji` | word | kanji |
| `word-sentence` | word | sentence |
| `word-audio` | word | media (audio) |
| `word-image` | word | media (image) |
| `sentence-audio` | sentence | media (audio) |
| `sentence-image` | sentence | media (image) |

Rules:

- The type must be in the registry; the endpoint kinds must match (kind is read from the id and the entity it names).
- **This source's own ids must exist in the file.** An endpoint starting with `<sourceId>-` must resolve inside the file.
- **Every other id may be external.** A `jm…` word, a `kj-…` kanji, or an id of another source (`core-<slug>`, for a word JMdict could not match) may be referenced without being defined, so an Anki file can attach sentences, audio and pictures to words that live in `core`. The kind of a `jm…` or `kj-…` endpoint is checked from its id; the kind of another source's id cannot be known from the file, so L2 checks it when it resolves the link. L2 reports links that stay unresolved. **[call]**
- No duplicate `(type, from, to)`.
- A `word-kanji` link whose word defines `written` must name a kanji present in `written`: `lexicon.links[4]: 食 is not in written form 見る of jm…`.

Adding a relation (e.g. kanji-to-kanji components, epic C) is one registry row plus a fixture. Adding a fifth entity kind is a format `version` bump. **[call]**

### Tags

Entity `tags` is an array of `{ "t": "<namespace>:<value>", "src": "<id>" }`. `src` must be a credit id in the file or the file's own source id; every tag has a recorded provenance.

Namespace registry in code (unknown namespaces are rejected; `x-<name>` is allowed as a free namespace for experiments):

| Namespace | Value | Kind | Applies to |
|---|---|---|---|
| `jlpt` | `n5`..`n1` | single-valued | word, kanji |
| `freq` | `nf01`..`nf48`, `news1`, `ichi1`, ... (`[a-z]+[0-9]{0,2}`) | multi-valued | word, kanji |
| `pos` | JMdict part-of-speech codes (`v1`, `v5u`, `vs-i`, `adj-i`...) | multi-valued | word |
| `grade` | `1`..`10` | single-valued | kanji |

At most 32 tags per entity; the same `t` with the same `src` cannot repeat.

**Conflicts between sources.** The format records them; resolution is a rule for the consumer (L3), written down here so it is not reinvented: for a single-valued namespace the effective tag is the one whose `src` ranks highest in a per-namespace precedence list kept as data in code (`jlpt`: community lists rank below JMdict and KANJIDIC2 data, per the backlog design notes; ties go to the earliest source imported). Multi-valued namespaces take the union. L1 ships no resolver. **[call]**

### Meta

A small typed bag, `meta`, with exactly these optional keys: `note` (string, at most 500 characters), `origin` (string, at most 100: the id of this record in the producing system, e.g. an Anki note id, for re-import matching and for `unmatched` reports), `rank` (non-negative integer, the producer's own ordering). Anything else is rejected. **[call]**

### Limits

One exported `LIMITS` constant, all tunable in one place **[call]**:

| What | Limit |
|---|---|
| raw text of the file | 16,000,000 characters (checked before `JSON.parse`) |
| words / kanji / sentences / media | 50,000 / 10,000 / 100,000 / 100,000 |
| links | 500,000 |
| credits | 50 |
| one media file, declared | 5,000,000 bytes |
| all media, declared | 500,000,000 bytes |
| string lengths | as in the tables above |
| tags per entity | 32 |

## Triple view

The file is JSON; the in-memory model built at load (L2) is a set of quads `(subject, predicate, object, src)` with indexes by kind, by tag and by link type in both directions. The mapping is 1:1 and fixed here, so every source merges by union and a source can be removed by its `src`:

| In the file | Quad |
|---|---|
| an entity | `(id, kind, "word" \| "kanji" \| "sentence" \| "media", source.id)` |
| a scalar field | `(id, <field>, value, source.id)` (e.g. `reading`, `written`, `char`, `mime`); a media entity's own `kind` field is `mediaKind`, since `kind` is taken by the entity kind |
| a list field | one quad per element, with a singular predicate: `gloss`, `meaning`, `alt`, `legacyId`; `on` and `kun` keep their names |
| a tag | `(id, tag, "ns:value", tag.src)` |
| `requires` | `(id, requires.<activity>, sectionId, source.id)` |
| a link | `(from, <link type>, to, source.id)` |
| segmented `furigana` | kept as one structured value on the quad `(id, furigana, segments, source.id)` |

Queries are lookups on these indexes, e.g. `all(kind: word, tag: pos:v5u)`; the query shape is L4's. Merging two sources that share a `jm…` id is the union of their quads; removing a source deletes the quads whose `src` is that source. L1 specifies the mapping and tests that the fixtures flatten to the expected quads through a small pure `toQuads(lexicon)` function; the index and storage are L2's.

## Validation

- `validateLexicon(raw: unknown, ctx?): Lexicon` and `parseLexicon(text: string, ctx?): Lexicon` (size check, `JSON.parse` with a `lexicon: not valid JSON` error, then validate). Both throw `Error` with message `path: reason`, first error wins, as the existing validators do.
- `ctx.sections` (optional): `Record<activityId, string[]>` of bundled lesson section ids. When given, every key of a word's `requires` must be a known activity and every value a section of it: `lexicon.words[7].requires.conjugation: unknown section "u-verb"`. When absent (a script validating a file without the app), the shape is checked only.
- `version` other than `1` is rejected with `lexicon.version: unsupported 2 (this app reads 1)`.
- `__proto__`, `constructor` and `prototype` are rejected as keys like any unknown key.
- Existing validators gain the id charset (deck, item, lesson and insight ids) and `validateDeck` gets an optional `sections` argument so `requires` is checked against real section ids. All bundled ids already pass; the bundled source passes its section ids.

## How this stays open for kanji activity (epic C)

Kanji are first-class entities with their own id, tags (`grade`, `jlpt`, `freq`) and links (`word-kanji`). A kanji card needs no special case: its progress id is `kanji:<kj-id>.<aspect>.<dir>`, built from the same id rules. Anything new (components, stroke data) is a registry row (link type or tag namespace) or, for a new entity kind, a version bump.

## Files

- `src/core/validate.ts`: the shared helpers (`fail`, `isObj`, ...) moved out of `content.ts`, plus `validId`. Behaviour of the existing validators is unchanged except for the id rule and optional `sections`.
- `src/core/lexicon.ts`: types, registries, `LIMITS`, `validateLexicon`, `parseLexicon`, `toQuads`.
- `tests/lexicon.test.ts`, `tests/fixtures/lexicon/good/*.json` and `bad/*.json` (plus table-driven mutations of a good file for the rest).
- Fixtures: `minimal` (one word); `core-verbs` (the ten bundled verbs with `legacyIds`, `pos:` tags, `requires`, credits); `full` (word with furigana, kanji, links, tags from two sources); `anki-like` (a source `kaishi` with a word, a sentence, audio and a picture, linked, referencing a `jm…` word outside the file).

## Hand-offs

- **L2:** stores the lexicon; builds progress v3 (`conjugation:<wordId>.<form>.<dir>`, v2 import still works) and the one-time migration using `legacyIds`; derives lexicon-backed deck ids and keeps lesson and depth keys collision-free (imported files define no lessons, so section ids stay the bundled ones; deck ids come from `<activity>` plus source); enforces the `revision` rule; reports unresolved external links; decides T5.
- **M1:** writes this format; looks up the real JMdict ids for the ten bundled verbs; provides `pos:` and `freq:` tags with `src` and `credits` (M3 records the licence text).
- **L3:** implements the tag precedence rule and derives stages.
- **I1:** `origin` and `alt` are there for matching and unmatched reports; the Anki field mapping is its own design.

## Order of work

The plan builds the lexicon-only parts first (`validate.ts` extraction, `lexicon.ts`, fixtures) and changes the existing validators last (id charset, `sections`), each with its own failing test and its own commit, because they alter behaviour slices 1-4 rely on.

## Left to the builder

Exact regexes and error wording beyond the `path: reason` shape; the layout of fixture files; whether the registries are `const` tables or small functions; test organisation.
