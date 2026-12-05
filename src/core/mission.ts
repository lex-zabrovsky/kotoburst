import type { Activity, Card } from './activity';
import type { Deck, Item } from './content';
import { nextDepth, shouldAdvance, SOLID_BOX, unlockedItems } from './drip';
import { normalizeAnswer } from './japanese';
import type { ProgressState } from './progress-file';
import { applyAnswer, pickCard } from './scheduler';
import type { Settings } from './settings';
import type { CardRecord } from './types';

export interface AnswerResult {
  ok: boolean;
  card: Card;
  expected: string;
  from: string;
  why: string;
  record: CardRecord;
  prevStreak: number;
  streak: number;
  depthAdvanced: boolean;
}

export interface MissionOptions {
  activity: Activity;
  deck: Deck;
  sourceId: string;
  settings: Settings;
  progress: ProgressState;
  now: () => number;
  rng: () => number;
}

export class MissionEngine {
  private readonly o: MissionOptions;
  private readonly state: ProgressState;
  private cur: Card | null = null;
  private answered = false;
  private tally = { n: 0, ok: 0, streak: 0, best: 0 };

  constructor(o: MissionOptions) {
    this.o = o;
    this.state = {
      cards: { ...o.progress.cards },
      lessons: [...o.progress.lessons],
      depth: { ...o.progress.depth },
    };
  }

  get progress(): ProgressState {
    return this.state;
  }
  get stats(): { n: number; ok: number; streak: number; best: number } {
    return { ...this.tally };
  }
  current(): Card | null {
    return this.cur;
  }

  private nowMin = () => Math.floor(this.o.now() / 60_000);
  private depth = () => this.state.depth[this.o.deck.id] ?? this.o.deck.stages[0] ?? this.o.deck.items.length;
  private pool = (): Item[] =>
    unlockedItems(this.o.deck, this.o.activity.id, this.depth(), this.state.lessons);
  private cardsOf = (item: Item) => this.o.activity.cardsFor(item, this.o.settings, this.o.sourceId);

  /** Draw the next card from the pool; null when nothing is unlocked yet. */
  next(): Card | null {
    const cards = this.pool().flatMap(this.cardsOf);
    this.cur = pickCard(cards, this.state.cards, this.nowMin(), this.cur?.id ?? null, this.o.rng);
    this.answered = false;
    return this.cur;
  }

  answer(raw: string): AnswerResult {
    const card = this.cur;
    if (!card) throw new Error('no current card to answer');
    if (this.answered) throw new Error('current card is already answered; call next()');
    this.answered = true;

    const ok = normalizeAnswer(raw) === card.to;
    const record = applyAnswer(this.state.cards[card.id], ok, this.nowMin());
    this.state.cards[card.id] = record;

    const prevStreak = this.tally.streak;
    this.tally.n++;
    if (ok) {
      this.tally.ok++;
      this.tally.streak++;
      this.tally.best = Math.max(this.tally.best, this.tally.streak);
    } else {
      this.tally.streak = 0;
    }

    return {
      ok,
      card,
      expected: card.to,
      from: card.from,
      why: this.o.activity.why(card, this.itemOf(card)),
      record,
      prevStreak,
      streak: this.tally.streak,
      depthAdvanced: this.maybeAdvance(),
    };
  }

  private itemOf(card: Card): Item {
    const item = this.o.deck.items.find((i) => i.id === card.itemId);
    if (!item) throw new Error(`card refers to unknown item "${card.itemId}"`);
    return item;
  }

  private maybeAdvance(): boolean {
    const pool = this.pool();
    const byId = new Map(pool.map((i) => [i.id, i]));
    const isSolid = (itemId: string) => {
      const cards = this.cardsOf(byId.get(itemId)!);
      return cards.length > 0 && cards.every((c) => {
        const r = this.state.cards[c.id];
        return !!r && r.box >= SOLID_BOX;
      });
    };
    if (!shouldAdvance(pool, isSolid)) return false;
    // Move to the first later stage that actually adds unlocked items; never run ahead through gated ones.
    let depth = this.depth();
    for (;;) {
      const next = nextDepth(this.o.deck, depth);
      if (next <= depth) return false;
      depth = next;
      const grown = unlockedItems(this.o.deck, this.o.activity.id, depth, this.state.lessons);
      if (grown.length > pool.length) {
        this.state.depth[this.o.deck.id] = depth;
        return true;
      }
    }
  }
}
