<script lang="ts">
  import { session } from '../app/session.svelte';
  import { buildLattice, type LatticeCell } from '../ux/lattice';
  import { ui } from '../ux/ui.svelte';
  import Settings from './Settings.svelte';

  const CAP = 600;
  let minute = $state(Math.floor(Date.now() / 60_000));
  $effect(() => {
    const t = setInterval(() => (minute = Math.floor(Date.now() / 60_000)), 15_000);
    return () => clearInterval(t);
  });
  let focus = $state<LatticeCell | null>(null);

  const BOXES = ['missed', '10 min', '8 h', '1 day', '3 days', '7 days'];
  /** The weakest card sets the item's colour: an item is only as learned as its least-learned form. */
  const weakest = (c: LatticeCell) => {
    const seen = c.cards.filter((k) => k.box !== null);
    return seen.length === 0 ? null : Math.min(...seen.map((k) => k.box!));
  };
  const describe = (c: LatticeCell) =>
    `${c.glyph} · ${c.meaning} · ${c.state}` +
    c.cards.map((k) => ` | ${k.box === null ? 'unseen' : `box ${k.box} (${BOXES[k.box]})${k.due ? ' due' : ''} ${k.ok}/${k.n}`}`).join('');
</script>

<header class="top">
  <h1>state</h1>
  <p class="focus" aria-live="off">{focus ? describe(focus) : 'every item of every deck, one cell each. hover a cell to read its cards.'}</p>
  <button class="btn ghost" aria-expanded={ui.settings} onclick={() => (ui.settings = !ui.settings)}>Settings</button>
</header>

{#if ui.settings}<Settings />{/if}

{#if !session.persistent}
  <p class="notice">Progress can't be saved in this browser mode.</p>
{/if}

{#each session.activities as a, n (a.id)}
  {@const st = session.status(a)}
  {@const hasLessons = (session.lessons[a.id] ?? []).length > 0}
  {@const cells = buildLattice({ activity: a, deck: session.decks[a.id]!, sourceId: session.sourceId, settings: session.settings, progress: session.progress, nowMin: minute })}
  <section class="act panel" data-activity={a.id}>
    <div class="head">
      <h2><span class="no">{String(n + 1).padStart(2, '0')}</span>{a.title}</h2>
      <p class="sub blurb">{a.blurb}</p>
      <div class="row go">
        {#if hasLessons}<a class="btn ghost" href={`#/briefing/${a.id}`}>Briefing</a>{/if}
        {#if st.poolCards > 0}
          <a class="btn" href={`#/mission/${a.id}`}>Mission</a>
        {:else}
          <button class="btn" disabled>Mission</button>
        {/if}
      </div>
    </div>
    <p class="fnt">
      {hasLessons ? `Lessons ${st.lessonsDone}/${st.lessonsTotal} · ` : ''}{st.poolCards} cards unlocked
      {#if st.poolCards > 0} · {st.newCards} new · {st.dueCards} due{/if}
      {#if cells.length > 0} · {cells.length} items{/if}
    </p>

    {#if cells.length > 0}
      <ol class="lattice" aria-label={`${a.title}: every item`} onpointerleave={() => (focus = null)}>
        {#each cells.slice(0, CAP) as c (c.id)}
          {@const w = weakest(c)}
          <li
            class="cell" class:locked={c.state === 'locked'} class:new={c.state === 'new'} class:due={c.cards.some((k) => k.due)}
            style:--c={w === null ? null : `var(--b${w})`} title={describe(c)} onpointerenter={() => (focus = c)}
          >
            <span class="g" lang="ja">{c.glyph}</span>
            <span class="t" aria-hidden="true">
              {#each c.cards as k (k.id)}<i class:due={k.due} style:--c={k.box === null ? 'var(--faint)' : `var(--b${k.box})`} style:height={`${3 + (k.box ?? 0) * 2}px`}></i>{/each}
            </span>
          </li>
        {/each}
      </ol>
      {#if cells.length > CAP}<p class="fnt">+{cells.length - CAP} more items not drawn</p>{/if}
    {/if}

    {#if st.poolCards === 0}
      <p class="fnt" data-testid="mission-locked">
        {#if a.lockedText}{a.lockedText({ deckEmpty: (session.decks[a.id]?.items.length ?? 0) === 0 })}
        {:else}To unlock missions, review any of: {session.sectionTitles(a.id, st.lockedBy).join(' · ')}{/if}
      </p>
    {/if}
  </section>
{/each}

<style>
  .top { display: flex; align-items: baseline; gap: 18px; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
  .focus { flex: 1; margin: 0; color: var(--dim); font-size: 12px; min-height: 1.55em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .head { display: grid; grid-template-columns: auto 1fr auto; align-items: baseline; gap: 4px 16px; }
  .head h2 { margin: 0; }
  .no { color: var(--faint); margin-right: 10px; }
  .blurb { margin: 0; }
  .act p.fnt { margin: 4px 0 10px; }
  .lattice { list-style: none; margin: 0 0 8px; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 3px; }
  .cell {
    position: relative; display: flex; flex-direction: column; justify-content: space-between; height: 46px; padding: 3px 6px 4px; overflow: hidden;
    background: color-mix(in oklch, var(--c, transparent) 15%, transparent); border: 1px solid color-mix(in oklch, var(--c, var(--line)) 40%, transparent);
    cursor: default;
  }
  .cell:hover { border-color: var(--acc); }
  .cell.new { border-style: dashed; border-color: var(--faint); }
  .cell.locked { border-color: transparent; background: transparent; }
  .cell.locked .g { color: var(--faint); }
  .cell.due { box-shadow: inset 0 2px 0 var(--c, var(--acc)); }
  .g { font: 500 15px/1.2 var(--jp); color: var(--c, var(--fg)); white-space: nowrap; overflow: hidden; text-overflow: clip; }
  .t { display: flex; align-items: flex-end; gap: 2px; height: 14px; }
  .t i { display: block; width: 5px; background: var(--c); opacity: .9; }
  @media (prefers-reduced-motion: no-preference) {
    .t i.due { animation: due 1.6s ease-in-out infinite; }
    @keyframes due { 50% { opacity: .25; } }
  }
  @media (max-width: 760px) { .head { grid-template-columns: 1fr auto; } .blurb { grid-column: 1 / -1; grid-row: 2; } .top { flex-wrap: wrap; } .focus { order: 3; flex-basis: 100%; } }
</style>
