/**
 * Card id: `<activity>:<scope>:<item>.<form>.<dir>`, or `<activity>:<item>.<form>.<dir>` when the
 * scope is empty. An empty scope is the source-independent (progress v3) form, where `item` is a word id.
 */
export function cardId(activityId: string, scope: string, itemId: string, form: string, dir: 'f' | 'r'): string {
  return `${activityId}:${scope ? `${scope}:` : ''}${itemId}.${form}.${dir}`;
}
