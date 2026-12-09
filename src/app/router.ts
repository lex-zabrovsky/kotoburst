export type Route = { name: 'hub' } | { name: 'dashboard' } | { name: 'settings' } | { name: 'briefing' | 'mission'; activityId: string };

/** Hash routes: `#/`, `#/dashboard`, `#/settings`, `#/briefing/<activity>`, `#/mission/<activity>`. Anything else is the hub. */
export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [kind, activityId, ...rest] = parts;
  if ((kind === 'briefing' || kind === 'mission') && activityId && rest.length === 0) {
    return { name: kind, activityId };
  }
  if ((kind === 'dashboard' || kind === 'settings') && !activityId) return { name: kind };
  return { name: 'hub' };
}

export function navigate(path: string): void {
  location.hash = path;
}
