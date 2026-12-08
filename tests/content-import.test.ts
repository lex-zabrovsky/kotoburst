import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { describeMediaResult, previewContent } from '../src/core/content-import';
import { parseLexicon } from '../src/core/lexicon';
import type { MediaImportResult } from '../src/core/store';
import { lexText } from './helpers/media';

const sampleText = readFileSync('tests/fixtures/anki/kaishi-sample.json', 'utf8');
const fixture = (name: string) => readFileSync(`tests/fixtures/lexicon/bad/${name}`, 'utf8');

describe('previewContent', () => {
  test('a new lexicon is an add, with its counts and credits', () => {
    const p = previewContent(sampleText, []);
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(p.action).toBe('add');
    expect(p.source).toEqual({ id: 'kaishi', title: 'Kaishi 1.5k (9.9.9)', revision: 1 });
    expect(p.counts).toEqual({ words: 8, kanji: 0, sentences: 4, media: 3, mediaBytes: 600, links: parseLexicon(sampleText).links.length });
    expect(p.credits.map((c) => c.id)).toEqual(['kaishi', 'jmdict']);
    expect(p.installedRevision).toBeUndefined();
  });

  test.each([
    [0, 'replace'],
    [1, 'unchanged'],
    [2, 'older'],
  ] as const)('with revision %i installed it is %s', (revision, action) => {
    const p = previewContent(sampleText, [{ id: 'kaishi', revision }]);
    expect(p.ok && p.action).toBe(action);
    if (p.ok) expect(p.installedRevision).toBe(revision);
  });

  test('another installed source does not matter', () => {
    const p = previewContent(sampleText, [{ id: 'other', revision: 9 }]);
    expect(p.ok && p.action).toBe('add');
  });

  test.each([
    ['empty text', ''],
    ['not json', 'not json'],
    ['an empty object', '{}'],
    ['an unknown key', fixture('unknown-key.json')],
  ])('refuses %s with a reason', (_name, text) => {
    const p = previewContent(text, []);
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.reason.length).toBeGreaterThan(0);
  });

  test('refuses a bundled source id', () => {
    const p = previewContent(lexText({ id: 'core' }), []);
    expect(p.ok).toBe(false);
    if (!p.ok) expect(p.reason).toContain('bundled source');
  });

  test('checks `requires` against the bundled sections only when they are given', () => {
    const sections = { conjugation: ['ru-verbs'] };
    expect(previewContent(fixture('missing-section.json'), [], { ctx: { sections } }).ok).toBe(false);
    expect(previewContent(fixture('missing-section.json'), []).ok).toBe(true);
  });
});

describe('describeMediaResult', () => {
  const base: MediaImportResult = { stored: 3, kept: 1, bytes: 600, missing: 0, rejected: [], ignored: 0, persistence: 'granted' };

  test('a clean run is one line', () => {
    expect(describeMediaResult(base)).toEqual(['3 stored, 1 already there']);
  });

  test('missing and ignored files each get a line', () => {
    expect(describeMediaResult({ ...base, missing: 2, ignored: 5 })).toEqual([
      '3 stored, 1 already there',
      '2 declared files are not in the bundle',
      '5 bundle files are not declared and were skipped',
    ]);
  });

  test('rejected files list up to three reasons and count the rest', () => {
    const rejected = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, reason: `bad ${id}` }));
    expect(describeMediaResult({ ...base, rejected: rejected.slice(0, 2) })).toEqual([
      '3 stored, 1 already there',
      '2 files failed their checks',
      '  a: bad a',
      '  b: bad b',
    ]);
    expect(describeMediaResult({ ...base, rejected })).toEqual([
      '3 stored, 1 already there',
      '5 files failed their checks',
      '  a: bad a',
      '  b: bad b',
      '  c: bad c',
      '  and 2 more',
    ]);
  });

  test('says when the browser may clear the data', () => {
    expect(describeMediaResult({ ...base, persistence: 'refused' })).toContain('The browser may clear this data when space runs low.');
    expect(describeMediaResult({ ...base, persistence: 'unsupported' })).toContain(
      'This browser cannot ask to keep the data; it may be cleared when space runs low.',
    );
    expect(describeMediaResult({ ...base, persistence: 'granted' })).toHaveLength(1);
  });

  test('an early stop is reported', () => {
    expect(describeMediaResult({ ...base, error: 'quota full' }).at(-1)).toBe('Stopped early: quota full');
  });
});
