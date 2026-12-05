import { validateDeck, validateInsights, validateLessons, type ContentSource } from '../core/content';
import conjugationDeck from '../../content/conjugation/verbs.json';
import conjugationLessons from '../../content/conjugation/lessons.json';
import conjugationInsights from '../../content/conjugation/insights.json';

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
    const e = entry(activityId);
    return validateDeck(e.deck, validateLessons(e.lessons).map((s) => s.id));
  },
  lessons: async (activityId) => validateLessons(entry(activityId).lessons),
  insights: async (activityId) => validateInsights(entry(activityId).insights ?? []),
};
