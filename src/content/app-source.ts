import { clozeItems } from '../activities/cloze/lexicon';
import { conjugationItems } from '../activities/conjugation/lexicon';
import { nounItems } from '../activities/noun/lexicon';
import type { ContentSource } from '../core/content';
import type { Lexicon } from '../core/lexicon';
import { lexiconSource } from '../core/lexicon-source';
import type { OrderFile } from '../core/order';
import { bundledKanjiLexicon, bundledLexicon, bundledOrder, bundledSource } from './bundled';

/**
 * The content the app runs on: the bundled `core` and `kanji` lexicons plus any stored lexicons, as one
 * lexicon-backed source. Lessons and insights stay the bundled ones. `core`, `kanji` and the order override
 * can be replaced for tests. Nothing reads kanji yet, so a bundled kanji lexicon that fails to load is
 * skipped with a warning instead of taking conjugation down.
 */
export async function buildAppSource(
  o: {
    lexicons?: readonly Lexicon[];
    skipped?: readonly { id: string; reason: string }[];
    core?: Lexicon;
    kanji?: Lexicon | (() => Promise<Lexicon>);
    order?: OrderFile;
  } = {},
) {
  const core = o.core ?? (await bundledLexicon());
  const skipped = [...(o.skipped ?? [])];
  const loaded: Lexicon[] = [];
  try {
    const k = o.kanji ?? bundledKanjiLexicon;
    loaded.push(typeof k === 'function' ? await k() : k);
  } catch (e) {
    skipped.push({ id: 'kanji', reason: e instanceof Error ? e.message : String(e) });
  }
  return lexiconSource({
    bundled: bundledSource,
    lexicons: [core, ...loaded, ...(o.lexicons ?? [])],
    builders: { conjugation: conjugationItems, noun: nounItems, cloze: clozeItems },
    optional: { noun: 'reading', cloze: 'sentence' },
    skipped,
    order: o.order ?? bundledOrder(),
  });
}
