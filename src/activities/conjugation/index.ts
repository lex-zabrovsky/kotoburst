import type { Activity, Card } from '../../core/activity';
import { cardId } from '../../core/card-id';
import { FORMS, conjugate, explainStem } from './rules';

export const conjugationActivity: Activity = {
  id: 'conjugation',
  title: 'ます forms',
  blurb: 'Turn dictionary-form verbs into polite speech.',
  deckId: 'conjugation-lexicon',

  cardsFor(item, settings, sourceId) {
    const cards: Card[] = [];
    if (!item.group) return cards; // not a verb the rules can conjugate
    for (const f of FORMS) {
      if (!settings.forms[f.id]) continue;
      const conj = conjugate(item, f.id);
      const fwd = settings.dir === 'fwd';
      cards.push({
        id: cardId('conjugation', sourceId, item.id, f.id, fwd ? 'f' : 'r'),
        itemId: item.id,
        from: fwd ? item.reading : conj,
        to: fwd ? conj : item.reading,
        ask: fwd ? `Make it ${f.ending} (${f.label})` : 'What is the dictionary form?',
        sub: item.meaning,
        cue: `conj.${f.id}`,
        ...(fwd && item.kanji ? { ruby: { base: item.kanji, reading: item.reading } } : {}),
      });
    }
    return cards;
  },

  why: (_card, item) => explainStem(item),

  setupSummary(settings) {
    const dir = settings.dir === 'fwd' ? 'Dictionary → form' : 'Form → dictionary';
    const endings = FORMS.filter((f) => settings.forms[f.id]).map((f) => f.ending);
    return `${dir} · ${endings.join(' ')}`;
  },
};
