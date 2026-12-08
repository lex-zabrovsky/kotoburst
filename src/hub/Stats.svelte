<script lang="ts">
  import { session } from '../app/session.svelte';

  const d = $derived(session.dashboard());
</script>

<section class="panel" data-testid="stats" aria-label="Your stats">
  <h2>Your stats</h2>
  <div class="tiles">
    <div class="tile"><b data-testid="stat-seen">{d.totals.seen}</b><span>cards seen</span></div>
    <div class="tile"><b data-testid="stat-solid">{d.totals.solid}</b><span>solid</span></div>
    <div class="tile">
      <b data-testid="stat-accuracy">{d.totals.percentCorrect === null ? '—' : `${d.totals.percentCorrect}%`}</b>
      <span>correct</span>
    </div>
    <div class="tile"><b data-testid="stat-due">{d.totals.due}</b><span>due now</span></div>
  </div>

  {#if d.totals.seen === 0}
    <p class="fnt" data-testid="stats-empty">Nothing answered yet. Your stats appear after your first mission.</p>
  {/if}

  {#each d.rows as r (r.id)}
    <div class="row-line" data-testid={`stats-row-${r.id}`}>
      <span>{r.title}</span>
      <span class="fnt">{r.lessonsTotal > 0 ? `lessons ${r.lessonsDone}/${r.lessonsTotal} · ` : ''}{r.seen} seen · {r.solid} solid · {r.due} due</span>
    </div>
  {/each}
</section>

<style>
  h2 { margin-top: 0; }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .tile { display: flex; flex-direction: column; align-items: center; padding: 10px 4px; border: 1px solid var(--line); border-radius: 10px; }
  .tile b { font-size: 1.3rem; }
  .tile span { color: var(--mut); font-size: .75rem; text-align: center; }
  .row-line { display: flex; flex-direction: column; gap: 2px; padding-top: 10px; margin-top: 10px; border-top: 1px solid var(--line); }
</style>
