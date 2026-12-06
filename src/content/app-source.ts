import { conjugationItems } from '../activities/conjugation/lexicon';
import type { ContentSource } from '../core/content';
import type { Lexicon } from '../core/lexicon';
import { lexiconSource } from '../core/lexicon-source';
import type { OrderFile } from '../core/order';
import { bundledLexicon, bundledOrder, bundledSource } from './bundled';

/**
 * The content the app runs on: the bundled `core` lexicon plus any stored lexicons, as one lexicon-backed
 * source. Lessons and insights stay the bundled ones. `core` and the order override can be replaced for tests.
 */
export async function buildAppSource(
  o: { lexicons?: readonly Lexicon[]; skipped?: readonly { id: string; reason: string }[]; core?: Lexicon; order?: OrderFile } = {},
) {
  const core = o.core ?? (await bundledLexicon());
  return lexiconSource({
    bundled: bundledSource,
    lexicons: [core, ...(o.lexicons ?? [])],
    builders: { conjugation: conjugationItems },
    skipped: o.skipped,
    order: o.order ?? bundledOrder(),
  });
}
