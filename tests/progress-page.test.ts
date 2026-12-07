import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// docs/progress.html draws itself from one JSON block. These tests keep that block
// in step with docs/backlog.md, so a ticket cannot change in one place only.

type Ticket = { id: string; title: string; size: string; needs: string[]; done?: boolean };
type Data = { updated: string; next: string; epics: { id: string; tickets: Ticket[] }[] };

const html = readFileSync(new URL('../docs/progress.html', import.meta.url), 'utf8');
const backlog = readFileSync(new URL('../docs/backlog.md', import.meta.url), 'utf8');

const block = html.match(/<script type="application\/json" id="progress-data">([\s\S]*?)<\/script>/);
const data: Data = JSON.parse(block?.[1] ?? 'null');
const tickets = data.epics.flatMap((e) => e.tickets);

// Ticket rows in the backlog: "| L2b | **Title.** ... | S | L2, M1 |". The epic summary
// table has no digit in its first cell, and a "Moved into ..." row is not a ticket.
const rows = [...backlog.matchAll(/^\| ([A-Z]\d+b?) \| (.*)$/gm)]
  .map(([, id = '', text = '']) => ({ id, text }))
  .filter((r) => !r.text.startsWith('Moved'))
  .map((r) => ({ id: r.id, done: r.text.includes('**Done**') }));

describe('progress page', () => {
  it('carries a data block with a date and the next ticket', () => {
    expect(data.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const next = tickets.find((t) => t.id === data.next);
    expect(next, `next ticket ${data.next}`).toBeDefined();
    expect(next?.done).not.toBe(true);
  });

  it('lists exactly the tickets of the backlog', () => {
    expect(tickets.map((t) => t.id).sort()).toEqual(rows.map((r) => r.id).sort());
  });

  it('marks a ticket done exactly when the backlog does', () => {
    const backlogDone = rows.filter((r) => r.done).map((r) => r.id).sort();
    expect(tickets.filter((t) => t.done).map((t) => t.id).sort()).toEqual(backlogDone);
  });

  it('has unique ids, known sizes and prerequisites that exist', () => {
    const ids = tickets.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of tickets) {
      expect(['S', 'M', 'L'], `${t.id} size`).toContain(t.size);
      for (const n of t.needs) expect(ids, `${t.id} needs ${n}`).toContain(n);
    }
  });

  it('has no prerequisite cycle', () => {
    const needs = new Map(tickets.map((t) => [t.id, t.needs]));
    const state = new Map<string, 1 | 2>(); // 1 = on the path, 2 = finished
    const visit = (id: string) => {
      expect(state.get(id), `cycle through ${id}`).not.toBe(1);
      if (state.get(id) === 2) return;
      state.set(id, 1);
      needs.get(id)!.forEach(visit);
      state.set(id, 2);
    };
    needs.forEach((_, id) => visit(id));
  });

  it('has no ticket done before the tickets it needs', () => {
    const done = new Set(tickets.filter((t) => t.done).map((t) => t.id));
    for (const t of tickets.filter((x) => x.done)) {
      for (const n of t.needs) expect(done.has(n), `${t.id} is done but ${n} is not`).toBe(true);
    }
  });

  it('stays one self-contained file with no external request', () => {
    expect(html).not.toMatch(/\b(?:src|href)=["']?(?:https?:)?\/\//i);
    expect(html).not.toMatch(/url\(\s*["']?https?:/i);
  });
});
