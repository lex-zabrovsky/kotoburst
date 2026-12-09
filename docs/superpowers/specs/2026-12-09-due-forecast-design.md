# D3: Due forecast (short design)

Ticket D3 in `docs/backlog.md`, size S, needs nothing. The owner wants it to **check how their retention stands and reflect on it**, and chose approach A below (counts from existing data, no retention estimate).

## Intent

The hub says how many cards are due now. It does not say what is coming, or how far the cards have climbed through the review intervals. A forecast of the next days plus the spread of cards over the review boxes lets the learner see their workload and how much of the pool has reached the long intervals.

## Goals

- In the hub's "Your stats" panel, a forecast: cards due **now**, **later today**, **tomorrow**, each of the following days up to a week out (named by weekday), and **later** beyond that.
- Under it, the spread of the pool over the six boxes plus the **new** (never answered) cards, so a growing share in the 3-day and 7-day boxes is visible.
- Pure and derived from the card records and the clock; the progress file does not change.

## Non-goals

- No estimated or measured retention percentage (approaches B and C were set aside: B rests on an assumption the intervals do not measure, C needs the answer history of D1).
- No per-activity breakdown (D2's real dashboard); the forecast is one total over all activities.
- No change to the scheduler, to how a card becomes due, or to the existing "due now" count.

## Approaches

- **A. Counts from the records (chosen).** Group each answered card by the time it falls due and by its box; nothing is stored or assumed.
- **B. Add an estimated retention figure.** Rejected for now: needs a forgetting model the app has never measured.
- **C. Measured retention from answer history.** Rejected for now: waits for D1.

## Design

- `src/core/forecast.ts` (pure): `forecast(records: Records, nowMs: number): Forecast` and `boxSpread(records, newCards): number[]`-style data for the view. Which cards: the cards the activities currently pool (the same set the "due now" count uses); an unanswered pool card counts as **new**, never in the forecast.
- A card's due time is `last + INTERVALS_MIN[box]` minutes (the existing rule, `isDue`). Buckets use the learner's **local calendar days** (my call): `now` is due time ≤ now; `today` is later than now but before the next local midnight; `tomorrow` and the following days run midnight to midnight; days past the seventh are `later`. A box 0 card (wrong last time) is always `now`. Day boundaries are computed with `Date` local-time arithmetic (not by adding 24 hours), so a daylight-saving change does not shift a card into the wrong day.
- `Session.dashboard()` (or a sibling method) supplies the pooled records and the unanswered count; `Stats.svelte` draws the forecast as a compact bar row with the count over each bar, and the box spread as a second row. The look follows the existing tiles and `--line`/`--mut` tokens; a phone width must fit without scrolling. Empty states: with nothing answered, the forecast is not drawn (the existing "Nothing answered yet" line stays).

## Tests (first)

- Unit, `forecast`: a card due in the past or exactly now lands in `now`; one due 10 minutes later the same day in `today`; one due after local midnight in `tomorrow`; the day after in the next bucket; one past seven days in `later`; box 0 always `now`; midnight boundary (due at 23:59 vs 00:00 local); a month boundary; a daylight-saving day (a forecast on the clock-change date still lands each card on its local day); no records gives all zeros; the sum of all buckets plus nothing else equals the number of answered pool cards.
- Unit, spread: counts per box, and `new` for pool cards with no record; cards outside the pool are ignored.
- e2e: seed progress with cards in different boxes at known times (the app clock fixed by Playwright's `page.clock`), open the hub and read the forecast buckets and the spread; with no progress, no forecast is drawn.

## Closing the ticket

`docs/backlog.md` (D3 done, snapshot, ready tables, suggested order) and the `progress-data` block of `docs/progress.html` in the same commit.

## Left to the builder

The exact bar styling, bucket labels (weekday names, locale), and whether `forecast` and the spread are one function or two.
