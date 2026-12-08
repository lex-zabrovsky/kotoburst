import type { ProgressState } from './progress-file';

/**
 * Word ids the learner has met in another activity: the item of a card id (`<activity>:[<scope>:]<item>.<form>.<dir>`,
 * see `card-id.ts`) counts when the card was answered correctly at least once. The cards of `exceptActivity`
 * (the activity asking) never count, so an activity cannot unlock its own words.
 */
export function discoveredWords(cards: ProgressState['cards'], exceptActivity: string): Set<string> {
  const found = new Set<string>();
  for (const [key, rec] of Object.entries(cards)) {
    if (rec.ok < 1) continue;
    const colon = key.indexOf(':');
    if (colon <= 0 || key.slice(0, colon) === exceptActivity) continue;
    const item = key.slice(key.lastIndexOf(':') + 1).split('.')[0];
    if (item) found.add(item);
  }
  return found;
}
