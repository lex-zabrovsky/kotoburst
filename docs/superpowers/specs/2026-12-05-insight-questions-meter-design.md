# Slice 4: insight panel, collision-free questions, irregular-verbs wording, square button, bottom-centre meter (design)

Status: approved by the owner in conversation, 2026-12-05. A small change on top of the slice 1-3 designs. **[call]** marks writer decisions.

## Intent

Owner feedback from testing slice 3:

- The い-row (u → i) table is a general rule and must not be owned by the u-verbs card.
- In the u-verbs card the example and the question use the same verb, so the example gives the answer away.
- The "Two irregular verbs" card claims there are only two; the owner asked whether that is true or only true of our data.
- Mission: the Check button should be a square matching the answer box's height, with no text and an arrow or kanji glyph. The combo line should start at the bottom-centre of the card and grow symmetrically, closing at the top-centre at a streak of 10.

## Design

**Insight panel [call]:** a non-tickable "Insight" panel directly under the page title, above the mission-setup panel and the topic cards. Content: *u → i: the final u-row sound becomes its i-row sound, so く becomes き, む becomes み…*, with the existing nine-row table. It is not a lesson section: it has no tick, no question and no effect on unlocking. The u-verbs card keeps its own explanation of why the bridge exists and points back to the insight. Insights live in `content/conjugation/insights.json` and are read through an optional `ContentSource.insights(activityId)`.

**Collision-free questions:** every section's question uses a verb that appears in none of that section's examples, and a test enforces it (no accepted answer, normalized, appears in any example's `reading` or `jp` of the same section, nor in a cell of any insight table). New questions:

| section | prompt | answer | hint |
|---|---|---|---|
| intro | Make ねる polite negative (the ません form). | ねません | Drop る, then add ません. |
| stems | What is the ます stem of かく? (the part before ます) | かき | く moves to the い-row: く becomes き. |
| ru-verbs | (unchanged) Make みる polite (the ます form). | みます | Drop る, then add ます. |
| u-verbs | Make ならう polite (the ます form). | ならいます | う moves to the い-row: う becomes い. |
| irregulars | Make さんぽする polite (the ます form). | さんぽします | Anything ending in する follows suit: する becomes し. |
| which-group | はいる ends in る but is a u-verb. Make it polite. | はいります | u-verb: る becomes り. |

ねる, かく, ならう, さんぽする and はいる are not in the 10-verb deck (ならう was chosen over はなす because はなす → はなします is a row of the insight table); questions are not required to use deck verbs **[call]**.

**Irregular verbs:** the card is retitled "Irregular verbs" and reworded: in the ます form the everyday irregulars are する and くる; anything ending in する follows suit (べんきょうする); and a handful of honorific verbs bend the rule differently: いらっしゃる, おっしゃる, なさる, くださる, ござる take い instead of り (いらっしゃいます, おっしゃいます, なさいます, くださいます, ございます). The section id stays `irregulars`. The deck still tags only する and くる as `irr`.

**Mission button:** a square the same height as the answer input (`aspect-ratio: 1`, stretched in the row), no text, glyph `→` for both check and next **[call]**, dimmed and disabled during the forced pause. It keeps an accessible name that changes with state (`Check answer`, `Look closely`, `Next card`).

**Combo meter:** two symmetric halves, each a path drawn from the bottom-centre of the card up one side to the top-centre (right half and left half), each `pathLength = 50` and lit for `percent / 2`. At a streak of 10 they meet at the top-centre. The card's pixel size is measured so the paths follow its rounded corners; nothing is drawn until measured. A mistake lights both halves fully red for a moment, as now. `data-percent` and `data-broken` stay.

## Non-goals
Other irregular-verb content in the deck, new activities, and any change to scoring or the scheduler.
