import type { Activity } from '../../core/activity';
import { cardId } from '../../core/card-id';

const ID = 'noun';

export const nounActivity: Activity = {
  id: ID,
  title: 'Nouns',
  blurb: 'Read the written word and type its reading in hiragana.',
  deckId: 'noun-lexicon',
  optional: true,

  /** The reading is the answer, so a card never shows furigana (`ruby`). */
  cardsFor(item) {
    if (!item.kanji) return [];
    return [
      {
        id: cardId(ID, '', item.id, 'read', 'f'),
        itemId: item.id,
        from: item.kanji,
        to: item.reading,
        ask: 'Type the reading',
        sub: item.meaning,
      },
    ];
  },

  why: (_card, item) => `${item.kanji} · ${item.reading}`,

  setupSummary: () => 'Kanji → kana',

  lockedText: ({ deckEmpty }) =>
    deckEmpty ? 'Import a lexicon with nouns (Settings, Content) to use this.' : 'Nouns unlock in batches as you answer them correctly.',
};
