# Choosing JMdict senses per verb (M1 follow-up): design

Status: approved and built (branch `m1c-gloss-senses`). Date: 2026-12-06. Branch `m1c-gloss-senses`. A small change to M1 (`2026-12-06-jmdict-verbs-design.md`); items marked **[call]** are the writer's decisions.

## Why

M1 takes each verb's glosses from the entry's first sense. For six of the hundred verbs that sense is not the one a beginner needs, and L2b will show the first two glosses as the deck meaning. I read the first three senses of all 100 entries; these are the ones that would mislead:

| Verb | Now (first sense) | Wanted |
|---|---|---|
| 休む | "to be absent; to take a day off" | senses 2, 1: "to rest; to have a break", then absent |
| 戻る | "to turn back (e.g. half-way)" | senses 2, 1: "to return; to go back", then turn back |
| 聞く | "to hear" only | senses 1, 2, 3: hear, "to listen (e.g. to music)", "to ask; to enquire" |
| 曲がる | "to bend; to curve; to warp" | senses 2, 1: "to turn", then bend |
| 通う | "to go to and from (a place)" | senses 2, 1: "to go to (school, work, etc.); to attend; to commute", then to and from |
| 上げる | "to raise; to elevate" (listed beside くれる/もらう as the giving verb) | senses 5, 1: "to give" (JMdict marks it polite, usually kana), then raise; written form dropped, shown as あげる |

The other 94 stay as they are. Long but correct first senses (掛ける, 付ける, 浴びる) are left alone. **[call]**

## What changes

- A list entry may carry `senses`: 1-based sense numbers, distinct, at most 3, in the order wanted. Absent means `[1]`, so nothing else moves.
- `glosses` are the chosen senses' glosses in that order (no duplicates; still 1-20, at most 200 characters each). `pos:` tags are the chosen senses' codes in that order (no duplicates).
- **The verb group must agree across the chosen senses** (the existing check runs on all of them); a sense number that does not exist, or a chosen sense with no `pos`, fails the run. No guessing, no inheritance from an earlier sense. **[call]**
- `freq:` tags, ids, readings, furigana and `requires` do not change.
- Only the six entries change in `content/lexicon/core.json` (glosses, and for 上げる `written` and `furigana` go away); everything else stays byte-identical.

## Tests

- `scripts/jmdict/test_build_core.py`: `senses` order and union on the fragment (add a second verb sense to a fragment entry), default `[1]`, out-of-range sense, a chosen sense without `pos`, a chosen sense that changes the group, more than 3 or duplicate numbers.
- `tests/core-lexicon.test.ts`: for the six, the first two glosses (the deck meaning) are the wanted ones; 上げる has no `written`; the other 94 words' first gloss equals their first-sense first gloss (list entries without `senses`).
- `docs/credits.md` and the M1 spec: "first sense" becomes "the chosen senses (the first by default)".

## Left to the builder

Error wording; where in `build_word` the union is computed.
