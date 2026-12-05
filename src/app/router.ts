export type Route = { name: 'hub' } | { name: 'briefing' | 'mission'; activityId: string };

/** Hash routes: `#/`, `#/briefing/<activity>`, `#/mission/<activity>`. Anything else is the hub. */
export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [kind, activityId, ...rest] = parts;
  if ((kind === 'briefing' || kind === 'mission') && activityId && rest.length === 0) {
    return { name: kind, activityId };
  }
  return { name: 'hub' };
}

export function navigate(path: string): void {
  location.hash = path;
}
