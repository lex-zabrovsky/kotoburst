import { validateDeck, validateInsights, validateLessons, type ContentSource } from '../core/content';
import { parseLexicon, type Lexicon } from '../core/lexicon';
import { parseOrder, type OrderFile } from '../core/order';
import conjugationDeck from '../../content/conjugation/verbs.json';
import conjugationLessons from '../../content/conjugation/lessons.json';
import conjugationInsights from '../../content/conjugation/insights.json';
import coreLexiconText from '../../content/lexicon/core.json?raw';
import kanjiLexiconText from '../../content/lexicon/kanji.json?raw';
import orderText from '../../content/lexicon/order.json?raw';

const BUNDLED: Record<string, { deck: unknown; lessons: unknown; insights?: unknown }> = {
  conjugation: { deck: conjugationDeck, lessons: conjugationLessons, insights: conjugationInsights },
};

function entry(activityId: string) {
  const e = BUNDLED[activityId];
  if (!e) throw new Error(`no bundled content for activity "${activityId}"`);
  return e;
}

export const bundledSource: ContentSource = {
  id: 'core',
  deck: async (activityId) => {
    // Fill-in sentences has no bundled deck (the bundled lexicon has no sentences): an empty one.
    if (activityId === 'cloze') return validateDeck({ id: 'cloze-lexicon', stages: [], items: [] }, undefined, { kind: 'cloze' });
    const e = entry(activityId);
    return validateDeck(e.deck, validateLessons(e.lessons).map((s) => s.id));
  },
  // Fill-in sentences has no lessons or insights; its deck is built from the lexicon, never bundled.
  lessons: async (activityId) => (activityId === 'cloze' ? [] : validateLessons(entry(activityId).lessons)),
  insights: async (activityId) => (activityId === 'cloze' ? [] : validateInsights(entry(activityId).insights ?? [])),
};

/** The bundled `core` lexicon (100 JMdict verbs), validated against the bundled lesson section ids. */
export async function bundledLexicon(): Promise<Lexicon> {
  const sections = (await bundledSource.lessons('conjugation')).map((s) => s.id);
  return parseLexicon(coreLexiconText, { sections: { conjugation: sections } });
}

/** The bundled `kanji` lexicon (the kanji of the core verbs, from KANJIDIC2). */
export async function bundledKanjiLexicon(): Promise<Lexicon> {
  return parseLexicon(kanjiLexiconText);
}

/** The owner's order override for the bundled lexicon: the first ten verbs stay first. */
export function bundledOrder(): OrderFile {
  return parseOrder(orderText);
}
