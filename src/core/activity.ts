import type { Deck, Item } from './content';
import type { Segments } from './lexicon';
import type { ProgressState } from './progress-file';
import type { Settings } from './settings';

/** One question a mission can ask. Activity-agnostic: the mission only compares an answer with `to`. */
export interface Card {
  id: string;
  itemId: string;
  /** What the learner is shown (plain text, used for the from→to diff). */
  from: string;
  /** The expected answer, in hiragana. */
  to: string;
  /** The instruction line, e.g. "Make it ます (polite)". */
  ask: string;
  /** A hint line, e.g. the meaning. */
  sub: string;
  /** When present, `from` is displayed as `base` with `reading` above it (furigana). */
  ruby?: { base: string; reading: string };
  /** Which modality this card asks about or shows; the UI maps it to an icon (see src/ui/cues.ts). */
  cue?: string;
  /** A fill-in card: the answer is typed in a field inside this sentence, which shows `hint` until the learner types. */
  gap?: { before: string; after: string; hint: string };
  /** Shown after the answer on a fill-in card: the whole sentence, its translation and audio. The card then waits for Next. */
  reveal?: { text: string; furigana?: Segments; translation?: string; audio?: { source: string; id: string } };
}

export interface Activity {
  id: string;
  title: string;
  blurb: string;
  deckId: string;
  cardsFor(item: Item, settings: Settings, sourceId: string): Card[];
  why(card: Card, item: Item): string;
  /** The items the learner can practise now. Absent: the lesson-and-depth pool (`unlockedItems`). */
  pool?(deck: Deck, progress: ProgressState, depth: number): Item[];
  /** True when the activity may have no items at all (it is not needed for the app to start). */
  optional?: boolean;
  /** What the hub and the empty mission say while nothing is unlocked; absent: the default lesson message. */
  lockedText?(o: { deckEmpty: boolean }): string;
  /** One line describing the current mission setup, e.g. "Dictionary → form · ます". */
  setupSummary(settings: Settings): string;
}
