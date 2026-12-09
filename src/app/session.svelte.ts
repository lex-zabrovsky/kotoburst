import { clozeActivity } from '../activities/cloze';
import { conjugationActivity } from '../activities/conjugation';
import { nounActivity } from '../activities/noun';
import type { Activity } from '../core/activity';
import type { ContentSource, Deck, Insight, LessonSection } from '../core/content';
import { emptyProgress, migrateToV3, type MigrationMaps, type ProgressState } from '../core/progress-file';
import { DEFAULT_SETTINGS, parseSettings, toggleForm, type Settings } from '../core/settings';
import { dashboard, type Dashboard } from '../core/dashboard';
import { activityStatus, type ActivityStatus } from '../core/status';
import { addContent, previewContent, type AddContentResult, type ContentPreview } from '../core/content-import';
import type { Credit } from '../core/lexicon';
import { MemoryStore, openStore, type LexiconStore, type ProgressStore, type Store } from '../core/store';
import { buildAppSource } from '../content/app-source';
import { bundledSource } from '../content/bundled';
import type { FormId } from '../activities/conjugation/rules';

const SETTINGS_KEY = 'kotoburst-settings';

function readSettings(): Settings {
  try {
    return parseSettings(localStorage.getItem(SETTINGS_KEY));
  } catch {
    return parseSettings(null);
  }
}

/** A running or finished import, as the Content section shows it. */
export type ImportState =
  | { phase: 'idle' }
  | { phase: 'importing'; sourceId: string; done: number; total: number }
  | { phase: 'done'; sourceId: string; result: AddContentResult }
  | { phase: 'failed'; message: string };

/** A stored lexicon as the Content section lists it. */
export interface InstalledContent {
  id: string;
  title: string;
  revision: number;
  credits: Credit[];
  counts: { words: number; sentences: number; media: number };
  media: { declared: number; stored: number; bytes: number };
}

export class Session {
  ready = $state(false);
  /** Set when bundled content could not be loaded; the app shows it instead of the hub. */
  error = $state<string | null>(null);
  /** Lesson section a mission asked the briefing room to scroll to. */
  briefingTarget = $state<string | null>(null);
  persistent = $state(true);
  progress = $state<ProgressState>(emptyProgress());
  settings = $state<Settings>(DEFAULT_SETTINGS);
  decks = $state<Record<string, Deck>>({});
  lessons = $state<Record<string, LessonSection[]>>({});
  insights = $state<Record<string, Insight[]>>({});
  /** Problems that did not stop the app: skipped files, unresolved links, optional content that failed. */
  warnings = $state<string[]>([]);
  /** True when imported content can be kept: a persistent store with lexicon and media storage. */
  contentAvailable = $state(false);
  /** Set after content was added or removed: the decks only change on the next load. */
  needsReload = $state(false);
  /** Set when this tab can no longer save: its database connection was closed, or a save failed. */
  connectionLost = $state(false);
  /** The store holds imported lexicons (also true when startup failed, so they can be removed). */
  hasStoredContent = $state(false);
  importState = $state<ImportState>({ phase: 'idle' });
  readonly activities: Activity[] = [conjugationActivity, nounActivity, clozeActivity];
  /** Scope segment of card ids: the source's `cardScope`, else its id ('' means source-independent ids). */
  sourceId: string = bundledSource.id;
  private store: ProgressStore | null = null;

  async init(o: { open?: () => Promise<ProgressStore>; source?: ContentSource } = {}): Promise<void> {
    this.settings = readSettings();
    let store: ProgressStore;
    try {
      store = await (o.open ?? openStore)();
    } catch {
      store = new MemoryStore();
    }
    // Content first: its legacy ids are what old progress is migrated with.
    let source: ContentSource | null = o.source ?? null;
    const stored = await this.storedLexicons(store);
    this.hasStoredContent = stored.lexicons.length + stored.skipped.length > 0;
    try {
      source ??= await buildAppSource(stored);
    } catch (e) {
      this.error = `Could not load content: ${e instanceof Error ? e.message : String(e)}`;
    }
    const maps = source?.migration;
    const migrate = maps ? (s: ProgressState) => this.migrated(s, maps) : null;
    if (migrate) store.setMigration?.(migrate);
    let progress: ProgressState;
    try {
      progress = await store.load();
      if (migrate) progress = migrate(progress);
    } catch {
      // The database opened but would not read (lost connection, damaged profile): keep going in memory.
      store = new MemoryStore();
      progress = emptyProgress();
      this.hasStoredContent = false; // what was read from the failed store is out of reach now
    }
    this.store = store;
    this.persistent = store.persistent;
    this.contentAvailable = store.persistent && this.fullStore() !== null;
    store.onLost?.(() => (this.connectionLost = true));
    this.progress = progress;
    if (source && !this.error) await this.loadContent(source);
    this.ready = true;
  }

  /** Stored lexicons, if the store keeps any; a store that cannot read them only costs a warning. */
  private async storedLexicons(store: ProgressStore) {
    try {
      return (await (store as Partial<LexiconStore>).loadAll?.()) ?? { lexicons: [], skipped: [] };
    } catch (e) {
      this.warnings.push(`Imported content could not be read: ${e instanceof Error ? e.message : String(e)}`);
      return { lexicons: [], skipped: [] };
    }
  }

  /** The pure migration, with its warnings recorded once each. */
  private migrated(s: ProgressState, maps: MigrationMaps): ProgressState {
    const { state, warnings } = migrateToV3(s, maps);
    for (const w of warnings) if (!this.warnings.includes(w)) this.warnings.push(w);
    return state;
  }

  private async loadContent(source: ContentSource): Promise<void> {
    this.sourceId = source.cardScope ?? source.id;
    for (const a of this.activities) {
      try {
        this.decks[a.id] = await source.deck(a.id);
        this.lessons[a.id] = await source.lessons(a.id);
        // Insights are general rules above the briefing, not gating: losing them must not block missions (T5).
        try {
          this.insights[a.id] = (await source.insights?.(a.id)) ?? [];
        } catch (e) {
          this.insights[a.id] = [];
          this.warnings.push(`Insights for ${a.id} could not be loaded: ${e instanceof Error ? e.message : String(e)}`);
        }
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        if (!a.optional) {
          this.error = `Could not load content: ${why}`;
          return;
        }
        // An optional activity (fill-in sentences) that cannot load is left empty; the others keep working.
        this.decks[a.id] = { id: a.deckId, stages: [], items: [] };
        this.lessons[a.id] = [];
        this.insights[a.id] = [];
        this.warnings.push(`${a.id} could not be loaded: ${why}`);
      }
    }
    try {
      this.warnings.push(...(source.warnings?.() ?? []));
    } catch (e) {
      this.error = `Could not load content: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  /** Titles of lesson sections, for messages like "read X to unlock missions". */
  sectionTitles(activityId: string, ids: readonly string[]): string[] {
    const all = this.lessons[activityId] ?? [];
    return ids.map((id) => all.find((s) => s.id === id)?.title ?? id);
  }

  activity(id: string): Activity | undefined {
    return this.activities.find((a) => a.id === id);
  }

  status(a: Activity): ActivityStatus {
    return activityStatus({
      activity: a,
      deck: this.decks[a.id]!,
      sections: (this.lessons[a.id] ?? []).map((s) => s.id),
      sourceId: this.sourceId,
      settings: this.settings,
      progress: this.progress,
      nowMin: Math.floor(Date.now() / 60_000),
    });
  }

  dashboard(): Dashboard {
    return dashboard({
      activities: this.activities,
      decks: this.decks,
      sections: Object.fromEntries(Object.entries(this.lessons).map(([id, ls]) => [id, ls.map((s) => s.id)])),
      sourceId: this.sourceId,
      settings: this.settings,
      progress: this.progress,
      nowMin: Math.floor(Date.now() / 60_000),
    });
  }

  isLessonDone(activityId: string, sectionId: string): boolean {
    return this.progress.lessons.includes(`${activityId}:${sectionId}`);
  }

  async markLesson(activityId: string, sectionId: string): Promise<void> {
    if (this.isLessonDone(activityId, sectionId)) return;
    await this.commit({ ...this.progress, lessons: [...this.progress.lessons, `${activityId}:${sectionId}`] });
  }

  /** Replace the progress state and persist it. */
  async commit(next: ProgressState): Promise<void> {
    this.progress = next;
    try {
      await this.store?.save($state.snapshot(next) as ProgressState);
    } catch {
      this.persistent = false;
      this.connectionLost = true;
    }
  }

  /** The store as a lexicon and media store, when it is one. */
  private fullStore(): Store | null {
    const s = this.store as Partial<Store> | null;
    return s && typeof s.put === 'function' && typeof s.importMedia === 'function' ? (s as Store) : null;
  }

  /** True from the moment an add or remove starts until it ends: taken before any await, so two clicks cannot both pass. */
  private changing = false;

  private canChangeContent(): Store | null {
    if (this.changing || this.importState.phase === 'importing' || this.connectionLost || !this.contentAvailable) return null;
    return this.fullStore();
  }

  /** Bundled lesson section ids per activity, so an imported `requires` can be checked. */
  private sectionIds(): Record<string, string[]> {
    return Object.fromEntries(Object.entries(this.lessons).map(([id, ls]) => [id, ls.map((x) => x.id)]));
  }

  /** The stored lexicons with their counts and media status (read once per call; call it once per screen refresh). */
  async contentSources(): Promise<{ installed: InstalledContent[]; skipped: { id: string; reason: string }[] }> {
    const store = this.fullStore();
    if (!store) return { installed: [], skipped: [] };
    const { lexicons, skipped } = await store.loadAll();
    const installed: InstalledContent[] = [];
    for (const lex of lexicons) {
      installed.push({
        id: lex.source.id,
        title: lex.source.title,
        revision: lex.source.revision,
        credits: lex.source.credits,
        counts: { words: lex.words.length, sentences: lex.sentences.length, media: lex.media.length },
        media: await store.mediaStatus(lex.source.id),
      });
    }
    return { installed, skipped };
  }

  private mediaUrls = new Map<string, string>();

  /**
   * A blob URL for a stored media file (play it with `Audio`, show it in `img`), or null when the file is not stored,
   * the store cannot keep media or reading it failed: callers treat media as a bonus and never as an error.
   */
  async mediaUrl(source: string, mediaId: string): Promise<string | null> {
    const key = `${source}/${mediaId}`;
    const known = this.mediaUrls.get(key);
    if (known) return known;
    try {
      const blob = await this.fullStore()?.getMedia(source, mediaId);
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      this.mediaUrls.set(key, url);
      return url;
    } catch {
      return null;
    }
  }

  async previewContent(text: string): Promise<ContentPreview> {
    try {
      const store = this.fullStore();
      return previewContent(text, store ? await store.list() : [], { ctx: { sections: this.sectionIds() } });
    } catch (e) {
      return { ok: false, reason: `The stored content could not be read: ${e instanceof Error ? e.message : String(e)}` };
    }
  }

  /** Add a lexicon file and its optional media bundle. Does nothing while another import runs, or when content cannot be kept. */
  async addContent(text: string, bundle: Blob | null, o: { allowDowngrade?: boolean } = {}): Promise<void> {
    const store = this.canChangeContent();
    if (!store) return;
    this.changing = true;
    this.importState = { phase: 'importing', sourceId: '', done: 0, total: 0 };
    try {
      const preview = await this.previewContent(text);
      if (!preview.ok) {
        this.importState = { phase: 'failed', message: preview.reason };
        return;
      }
      const sourceId = preview.source.id;
      this.importState = { phase: 'importing', sourceId, done: 0, total: 0 };
      const result = await addContent(store, text, bundle, {
        ctx: { sections: this.sectionIds() },
        allowDowngrade: o.allowDowngrade,
        storage: typeof navigator !== 'undefined' ? navigator.storage : undefined,
        onProgress: (done, total) => {
          this.importState = { phase: 'importing', sourceId, done, total };
        },
      });
      if (result.lexicon !== 'unchanged') this.needsReload = true;
      this.importState = { phase: 'done', sourceId, result };
    } catch (e) {
      this.importState = { phase: 'failed', message: e instanceof Error ? e.message : String(e) };
    } finally {
      this.changing = false;
    }
  }

  /** Remove one stored source with its media; progress is not touched. */
  async removeContent(id: string): Promise<boolean> {
    const store = this.canChangeContent();
    if (!store) return false;
    this.changing = true;
    try {
      const removed = await store.remove(id);
      if (removed) this.needsReload = true;
      return removed;
    } finally {
      this.changing = false;
    }
  }

  /** Remove every stored source (the way out when stored content stops the app from starting). */
  async removeAllContent(): Promise<void> {
    const store = this.fullStore();
    if (!store) return;
    for (const { id } of await store.list()) await store.remove(id);
    this.hasStoredContent = false;
    this.needsReload = true;
  }

  setSettings(patch: Partial<Omit<Settings, 'forms'>>): void {
    this.apply({ ...this.settings, ...patch });
  }
  toggleForm(id: FormId): void {
    this.apply(toggleForm(this.settings, id));
  }
  private apply(next: Settings): void {
    this.settings = next;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify($state.snapshot(next)));
    } catch {
      /* settings simply won't persist */
    }
  }
}

export const session = new Session();
