import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CREDITS, CREDITS_NOTES } from '../src/content/credits';

// The in-app credits list and docs/credits.md must not drift apart: whatever the app shows
// has to be stated in the record, word for word, and match what the lexicons carry.

const doc = readFileSync(new URL('../docs/credits.md', import.meta.url), 'utf8');
const lexicon = (name: string) =>
  JSON.parse(readFileSync(new URL(`../content/lexicon/${name}.json`, import.meta.url), 'utf8')) as {
    source: { credits: { id: string; name: string; licence: string; attribution: string; url?: string }[] };
  };
const lexiconCredits = [...lexicon('core').source.credits, ...lexicon('kanji').source.credits];

describe('in-app credits', () => {
  it('lists JMdict and KANJIDIC2', () => {
    expect(CREDITS.map((c) => c.id)).toEqual(['jmdict', 'kanjidic2']);
  });

  it.each(CREDITS.map((c) => [c.name, c] as const))('%s is recorded in docs/credits.md', (_n, c) => {
    expect(doc).toContain(`## ${c.name}`);
    for (const text of [c.attribution, c.url, c.licenceUrl, c.licenceName, c.dataDate, c.terms, c.adapted, c.licenceBody]) {
      expect(doc, text).toContain(text);
    }
  });

  it.each(CREDITS.map((c) => [c.name, c] as const))('%s matches the credit its lexicon carries', (_n, c) => {
    const carried = lexiconCredits.find((l) => l.id === c.id);
    expect(carried).toBeDefined();
    expect(c.attribution).toBe(carried?.attribution);
    expect(c.url).toBe(carried?.url);
    expect(c.licenceName).toBe(carried?.licence);
  });

  it('states the two notes the record states', () => {
    expect(doc).toContain(CREDITS_NOTES.code);
    expect(doc).toContain('Nothing derived from the deck is in this repo');
    expect(doc).toContain('## Kaishi 1.5k');
  });

  it('uses only https links', () => {
    for (const c of CREDITS) for (const u of [c.url, c.licenceUrl]) expect(u).toMatch(/^https:\/\//);
  });
});
