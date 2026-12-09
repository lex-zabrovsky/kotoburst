export type Command =
  | { kind: 'go'; hash: string }
  | { kind: 'help' }
  | { kind: 'unknown'; text: string };

/** An activity the command line can open: `briefing` is true when it has lessons to read. */
export interface Target { id: string; title: string; briefing?: boolean }

export interface Completion { insert: string; hint: string }

const PLACES: Record<string, string> = {
  hub: '#/', home: '#/', state: '#/', h: '#/', back: '#/',
  dashboard: '#/dashboard', dash: '#/dashboard', stats: '#/dashboard',
  settings: '#/settings', set: '#/settings', s: '#/settings', config: '#/settings',
};
const RUN = new Set(['mission', 'run', 'm', 'start']);
const BRIEF = new Set(['briefing', 'brief', 'b', 'read']);
const HELP = new Set(['help', '?', 'commands']);

/** "go to mission:noun" is "mission:noun": the filler words are optional. */
const FILLER = /^go(?:to)?\s+(?:to\s+)?/;

function find(q: string, acts: readonly Target[]): Target | undefined {
  const s = q.trim().toLowerCase();
  if (!s) return undefined;
  return acts.find((a) => a.id.toLowerCase().startsWith(s)) ?? acts.find((a) => a.title.toLowerCase().includes(s));
}

/**
 * The command line. Places: `/hub`, `/dashboard`, `/settings`. Activities: `/mission:<type>`, `/briefing:<type>` (a space works
 * as well as the colon). `/go` and `/go to` may come first. A bare activity name runs its mission. The leading `/` is optional.
 */
export function parseCommand(raw: string, acts: readonly Target[]): Command {
  const text = raw.trim().replace(/^[/／]/, '').trim();
  const body = text.replace(FILLER, '');
  const m = body.match(/^([^\s:]+)(?:[\s:]\s*(.*))?$/);
  const verb = (m?.[1] ?? '').toLowerCase();
  const arg = m?.[2] ?? '';
  if (PLACES[verb] && !arg) return { kind: 'go', hash: PLACES[verb]! };
  if (HELP.has(verb)) return { kind: 'help' };
  if (RUN.has(verb) || BRIEF.has(verb)) {
    const a = find(arg, acts);
    return a ? { kind: 'go', hash: `#/${RUN.has(verb) ? 'mission' : 'briefing'}/${a.id}` } : { kind: 'unknown', text };
  }
  const a = find(body, acts);
  return a ? { kind: 'go', hash: `#/mission/${a.id}` } : { kind: 'unknown', text };
}

/** What the palette offers for the text typed so far: every command that fits, those starting with it first. Empty unless it starts with `/`. */
export function completions(text: string, acts: readonly Target[]): Completion[] {
  const line = text.replace(/^\s*／/, '/'); // a Japanese input method types the full-width slash
  if (!line.startsWith('/')) return [];
  const q = line.slice(1).trimStart().toLowerCase().replace(FILLER, '');
  const all: Completion[] = [
    { insert: '/hub', hint: 'mission select: every item and its state' },
    { insert: '/dashboard', hint: 'what is due, how cards spread over the boxes' },
    { insert: '/settings', hint: 'display, content, session' },
    ...acts.map((a) => ({ insert: `/mission:${a.id}`, hint: `run ${a.title}` })),
    ...acts.filter((a) => a.briefing).map((a) => ({ insert: `/briefing:${a.id}`, hint: `read the lessons for ${a.title}` })),
    { insert: '/help', hint: 'list the commands' },
  ];
  const key = (c: Completion) => c.insert.slice(1);
  const starts = all.filter((c) => key(c).startsWith(q));
  const rest = all.filter((c) => !key(c).startsWith(q) && key(c).includes(q));
  return q === '' ? all : [...starts, ...rest];
}
