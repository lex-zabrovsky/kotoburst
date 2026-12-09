export type Command =
  | { kind: 'go'; hash: string }
  | { kind: 'settings' }
  | { kind: 'help' }
  | { kind: 'unknown'; text: string };

const RUN = new Set(['run', 'mission', 'm', 'go', 'start']);
const BRIEF = new Set(['brief', 'briefing', 'b', 'read']);
const HUB = new Set(['hub', 'home', 'state', 'h', 'back']);
const SETTINGS = new Set(['settings', 'set', 's', 'config']);
const HELP = new Set(['help', '?', 'commands']);

type Target = { id: string; title: string };

function find(q: string, acts: readonly Target[]): Target | undefined {
  const s = q.trim().toLowerCase();
  if (!s) return undefined;
  return acts.find((a) => a.id.toLowerCase().startsWith(s)) ?? acts.find((a) => a.title.toLowerCase().includes(s));
}

/** The command line: `run <activity>`, `brief <activity>`, `hub`, `settings`, `help`; a bare activity name runs it. A leading `/` is allowed. */
export function parseCommand(raw: string, acts: readonly Target[]): Command {
  const text = raw.trim().replace(/^\//, '').trim();
  const [verb = '', ...rest] = text.split(/\s+/);
  const v = verb.toLowerCase();
  const arg = rest.join(' ');
  if (HUB.has(v)) return { kind: 'go', hash: '#/' };
  if (SETTINGS.has(v)) return { kind: 'settings' };
  if (HELP.has(v)) return { kind: 'help' };
  if (RUN.has(v) || BRIEF.has(v)) {
    const a = find(arg, acts);
    return a ? { kind: 'go', hash: `#/${RUN.has(v) ? 'mission' : 'briefing'}/${a.id}` } : { kind: 'unknown', text };
  }
  const a = find(text, acts);
  return a ? { kind: 'go', hash: `#/mission/${a.id}` } : { kind: 'unknown', text };
}
