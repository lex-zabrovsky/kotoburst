import { describe, expect, test } from 'vitest';
import { Session } from '../src/app/session.svelte';
import { emptyProgress } from '../src/core/progress-file';
import type { ProgressStore } from '../src/core/store';

describe('Session.init survives failures', () => {
  test('a store that opens but cannot load falls back to memory instead of hanging', async () => {
    const broken: ProgressStore = {
      persistent: true,
      load: async () => { throw new Error('Connection to Indexed Database server lost'); },
      save: async () => { throw new Error('lost'); },
    };
    const s = new Session();
    await s.init({ open: async () => broken });
    expect(s.ready).toBe(true);
    expect(s.persistent).toBe(false);
    expect(s.error).toBeNull();
    expect(s.progress).toEqual(emptyProgress());
    await s.markLesson('conjugation', 'ru-verbs'); // still usable
    expect(s.isLessonDone('conjugation', 'ru-verbs')).toBe(true);
  });

  test('a content failure is reported, not an endless Loading screen', async () => {
    const source = {
      id: 'x',
      deck: async () => { throw new Error('bad deck'); },
      lessons: async () => [],
    };
    const s = new Session();
    await s.init({ source });
    expect(s.ready).toBe(true);
    expect(s.error).toContain('bad deck');
  });
});
