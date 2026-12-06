import { conjugationActivity } from '../activities/conjugation';
import type { Activity } from '../core/activity';
import type { ContentSource, Deck, Insight, LessonSection } from '../core/content';
import { emptyProgress, migrateToV3, type MigrationMaps, type ProgressState } from '../core/progress-file';
import { DEFAULT_SETTINGS, parseSettings, toggleForm, type Settings } from '../core/settings';
import { dashboard, type Dashboard } from '../core/dashboard';
import { activityStatus, type ActivityStatus } from '../core/status';
import { MemoryStore, openStore, type LexiconStore, type ProgressStore } from '../core/store';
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
  readonly activities: Activity[] = [conjugationActivity];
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
    try {
      source ??= await buildAppSource(await this.storedLexicons(store));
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
    }
    this.store = store;
    this.persistent = store.persistent;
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
    try {
      for (const a of this.activities) {
        this.decks[a.id] = await source.deck(a.id);
        this.lessons[a.id] = await source.lessons(a.id);
        // Insights are general rules above the briefing, not gating: losing them must not block missions (T5).
        try {
          this.insights[a.id] = (await source.insights?.(a.id)) ?? [];
        } catch (e) {
          this.insights[a.id] = [];
          this.warnings.push(`Insights for ${a.id} could not be loaded: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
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
    }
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
