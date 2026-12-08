import { FORMS, type FormId } from '../activities/conjugation/rules';

/** Furigana: always, never, or only while a card is new or was just missed (see `furigana.ts`). */
export type FuriganaMode = 'on' | 'off' | 'auto';

export interface Settings {
  fonts: boolean;
  furigana: FuriganaMode;
  dir: 'fwd' | 'rev';
  forms: Record<FormId, boolean>;
}

export const DEFAULT_SETTINGS: Settings = {
  fonts: true,
  furigana: 'auto',
  dir: 'fwd',
  forms: { pos: true, neg: false, past: false, pneg: false },
};

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Tolerant parse of stored settings; always returns a usable value. */
export function parseSettings(raw: string | null): Settings {
  let j: unknown = null;
  try {
    j = raw ? JSON.parse(raw) : null;
  } catch {
    j = null;
  }
  if (!isObj(j)) return { ...DEFAULT_SETTINGS, forms: { ...DEFAULT_SETTINGS.forms } };
  const forms = { ...DEFAULT_SETTINGS.forms };
  if (isObj(j.forms)) for (const f of FORMS) forms[f.id] = j.forms[f.id] === true;
  if (!FORMS.some((f) => forms[f.id])) forms.pos = true;
  return {
    fonts: j.fonts !== false,
    // Settings saved before Auto existed hold a boolean: keep what the owner chose.
    furigana: j.furigana === true || j.furigana === 'on' ? 'on' : j.furigana === false || j.furigana === 'off' ? 'off' : 'auto',
    dir: j.dir === 'rev' ? 'rev' : 'fwd',
    forms,
  };
}

/** Flip one ending; the last enabled ending cannot be turned off. */
export function toggleForm(s: Settings, id: FormId): Settings {
  const forms = { ...s.forms, [id]: !s.forms[id] };
  if (!FORMS.some((f) => forms[f.id])) return s;
  return { ...s, forms };
}
