export type Group = 'u' | 'ru' | 'irr';
export type FormId = 'pos' | 'neg' | 'past' | 'pneg';

export const FORMS: readonly { id: FormId; ending: string; label: string }[] = [
  { id: 'pos', ending: 'ます', label: 'polite' },
  { id: 'neg', ending: 'ません', label: 'polite negative' },
  { id: 'past', ending: 'ました', label: 'polite past' },
  { id: 'pneg', ending: 'ませんでした', label: 'polite past negative' },
];

interface Conjugable {
  reading: string;
  group?: Group;
}

function groupOf(v: Conjugable): Group {
  if (!v.group) throw new Error(`${v.reading} has no verb group`);
  return v.group;
}

/** u-verb final kana → the い-row kana of its stem. */
const I_ROW: Record<string, string> = {
  う: 'い', く: 'き', ぐ: 'ぎ', す: 'し', つ: 'ち', ぬ: 'に', ぶ: 'び', む: 'み', る: 'り',
};

export function stem(v: Conjugable): string {
  const r = v.reading;
  const group = groupOf(v);
  if (group === 'irr') {
    if (r.endsWith('する')) return r.slice(0, -2) + 'し';
    if (r.endsWith('くる')) return r.slice(0, -2) + 'き';
  }
  if (group === 'ru') return r.slice(0, -1);
  const last = r.slice(-1);
  return r.slice(0, -1) + (I_ROW[last] ?? last);
}

export function conjugate(v: Conjugable, form: FormId): string {
  const f = FORMS.find((x) => x.id === form);
  if (!f) throw new Error(`unknown form: ${form}`);
  return stem(v) + f.ending;
}

export function explainStem(v: Conjugable): string {
  const group = groupOf(v);
  if (group === 'irr') {
    return 'irregular: ' + (v.reading.endsWith('する') ? 'する becomes し' : 'くる becomes き');
  }
  if (group === 'ru') return 'ru-verb: drop る';
  const last = v.reading.slice(-1);
  return 'u-verb: ' + last + ' becomes ' + (I_ROW[last] ?? last);
}
