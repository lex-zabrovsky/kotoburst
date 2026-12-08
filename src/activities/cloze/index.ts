import type { Activity, Card } from '../../core/activity';
import { cardId } from '../../core/card-id';
import { discoveredWords } from '../../core/discovery';

const ID = 'cloze';

export const clozeActivity: Activity = {
  id: ID,
  title: 'Fill in the sentence',
  blurb: 'Recall a word from its meaning, inside a real sentence.',
  deckId: 'cloze-lexicon',
  optional: true,

  cardsFor(item) {
    const s = item.sentence;
    if (!s) return [];
    const card: Card = {
      id: cardId(ID, '', item.id, 'gap', 'f'),
      itemId: item.id,
      from: `${s.before}＿${s.after}`,
      to: s.answer,
      ask: 'Fill in the gap',
      sub: '',
      gap: { before: s.before, after: s.after, hint: item.meaning.split(', ')[0]! },
      reveal: {
        text: s.text,
        ...(s.furigana ? { furigana: s.furigana } : {}),
        ...(s.translation ? { translation: s.translation } : {}),
        ...(s.audio ? { audio: s.audio } : {}),
      },
    };
    return [card];
  },

  /** A word is practised here once the learner has answered one of its cards correctly in another activity. */
  pool(deck, progress) {
    const met = discoveredWords(progress.cards, ID);
    return deck.items.filter((i) => met.has(i.id));
  },

  why: (_card, item) => (item.kanji ? `${item.kanji} · ${item.reading}` : item.reading),

  setupSummary: () => 'Fill in the gap · kana',

  lockedText: ({ deckEmpty }) =>
    deckEmpty
      ? 'Import a lexicon with example sentences (Settings, Content) to use this.'
      : 'Fill-in cards unlock word by word as you answer words correctly in other activities.',
};
