import { parseLexicon, type Credit, type LexiconContext } from './lexicon';
import { BUNDLED_SOURCE_IDS, bundledSourceMessage, type LexiconStore, type MediaImportResult, type MediaStore } from './store';

export interface ContentCounts {
  words: number;
  kanji: number;
  sentences: number;
  media: number;
  mediaBytes: number;
  links: number;
}

/** What adding the file would do: a new source, a higher revision, the same revision, or a lower one (a downgrade). */
export type ContentAction = 'add' | 'replace' | 'unchanged' | 'older';

export type ContentPreview =
  | { ok: false; reason: string }
  | {
      ok: true;
      source: { id: string; title: string; revision: number };
      counts: ContentCounts;
      credits: Credit[];
      action: ContentAction;
      /** The revision already stored for this source, when there is one. */
      installedRevision?: number;
    };

/** What a lexicon file holds and what adding it would do, without writing anything. */
export function previewContent(
  text: string,
  installed: readonly { id: string; revision: number }[],
  o: { ctx?: LexiconContext } = {},
): ContentPreview {
  let lex;
  try {
    lex = parseLexicon(text, o.ctx);
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
  const { id, title, revision } = lex.source;
  if (BUNDLED_SOURCE_IDS.includes(id)) return { ok: false, reason: bundledSourceMessage(id) };
  const have = installed.find((s) => s.id === id);
  const action: ContentAction = !have ? 'add' : revision > have.revision ? 'replace' : revision === have.revision ? 'unchanged' : 'older';
  return {
    ok: true,
    source: { id, title, revision },
    counts: {
      words: lex.words.length,
      kanji: lex.kanji.length,
      sentences: lex.sentences.length,
      media: lex.media.length,
      mediaBytes: lex.media.reduce((n, m) => n + m.bytes, 0),
      links: lex.links.length,
    },
    credits: lex.source.credits,
    action,
    ...(have ? { installedRevision: have.revision } : {}),
  };
}

const SHOWN_REJECTIONS = 3;

/** True when the bundle holds none of the files the lexicon declares: most likely a bundle for another lexicon. */
export function mediaMismatch(r: MediaImportResult): boolean {
  return r.stored + r.kept === 0 && r.missing > 0;
}

/** The result of a media import as plain lines for the screen. */
export function describeMediaResult(r: MediaImportResult): string[] {
  const lines = mediaMismatch(r) ? ['This bundle does not belong to this lexicon: none of its declared files are in it.'] : [];
  lines.push(`${r.stored} stored, ${r.kept} already there`);
  if (r.missing > 0) lines.push(`${r.missing} declared files are not in the bundle`);
  if (r.ignored > 0) lines.push(`${r.ignored} bundle files are not declared and were skipped`);
  if (r.rejected.length > 0) {
    lines.push(`${r.rejected.length} files failed their checks`);
    for (const x of r.rejected.slice(0, SHOWN_REJECTIONS)) lines.push(`  ${x.id}: ${x.reason}`);
    if (r.rejected.length > SHOWN_REJECTIONS) lines.push(`  and ${r.rejected.length - SHOWN_REJECTIONS} more`);
  }
  if (r.persistence === 'refused') lines.push('The browser may clear this data when space runs low.');
  if (r.persistence === 'unsupported') lines.push('This browser cannot ask to keep the data; it may be cleared when space runs low.');
  if (r.error) lines.push(`Stopped early: ${r.error}`);
  return lines;
}

export interface AddContentResult {
  lexicon: 'added' | 'replaced' | 'unchanged';
  /** Present when a bundle was given and its import ran (it may still hold `error`, rejected files, and so on). */
  media?: MediaImportResult;
  /** Present when the media import could not run at all; the lexicon stays stored. */
  mediaError?: string;
}

/**
 * Store a lexicon file and, if a bundle is given, its media. A bad lexicon or an unconfirmed downgrade
 * (`RevisionError`) throws before anything is written; a media failure is returned as `mediaError`, so the
 * lexicon stays and running the same call again completes the media.
 */
export async function addContent(
  store: LexiconStore & MediaStore,
  text: string,
  bundle: Blob | null,
  o: {
    ctx?: LexiconContext;
    allowDowngrade?: boolean;
    storage?: StorageManager;
    onProgress?: (done: number, total: number) => void | Promise<void>;
  } = {},
): Promise<AddContentResult> {
  const lexicon = await store.put(text, { ctx: o.ctx, allowDowngrade: o.allowDowngrade });
  if (!bundle) return { lexicon };
  const id = parseLexicon(text).source.id;
  try {
    return { lexicon, media: await store.importMedia(id, bundle, { storage: o.storage, onProgress: o.onProgress }) };
  } catch (e) {
    return { lexicon, mediaError: e instanceof Error ? e.message : String(e) };
  }
}
