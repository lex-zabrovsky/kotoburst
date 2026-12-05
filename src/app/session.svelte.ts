import { conjugationActivity } from '../activities/conjugation';
import type { Activity } from '../core/activity';
import type { Deck, LessonSection } from '../core/content';
import { emptyProgress, type ProgressState } from '../core/progress-file';
import { DEFAULT_SETTINGS, parseSettings, toggleForm, type Settings } from '../core/settings';
import { activityStatus, summarize, type ActivityStatus } from '../core/status';
import { openStore, type ProgressStore } from '../core/store';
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

class Session {
  ready = $state(false);
  /** Lesson section a mission asked the briefing room to scroll to. */
  briefingTarget = $state<string | null>(null);
  persistent = $state(true);
  progress = $state<ProgressState>(emptyProgress());
  settings = $state<Settings>(DEFAULT_SETTINGS);
  decks = $state<Record<string, Deck>>({});
  lessons = $state<Record<string, LessonSection[]>>({});
  readonly activities: Activity[] = [conjugationActivity];
  readonly sourceId = bundledSource.id;
  private store: ProgressStore | null = null;

  async init(): Promise<void> {
    this.settings = readSettings();
    this.store = await openStore();
    this.persistent = this.store.persistent;
    this.progress = await this.store.load();
    for (const a of this.activities) {
      this.decks[a.id] = await bundledSource.deck(a.id);
      this.lessons[a.id] = await bundledSource.lessons(a.id);
    }
    this.ready = true;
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

  summary() {
    return summarize(this.progress);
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
