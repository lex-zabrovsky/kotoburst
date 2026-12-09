<script lang="ts">
  import { session } from '../app/session.svelte';
  import { boxLabels, compactCount } from '../core/format';

  const d = $derived(session.dashboard());

  const weekday = (daysAhead: number) =>
    new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + daysAhead).toLocaleDateString(undefined, { weekday: 'short' });

  const when = $derived([
    { id: 'now', label: 'Now', title: undefined, n: d.forecast.now },
    { id: 'today', label: 'Today', title: undefined, n: d.forecast.today },
    ...d.forecast.days.map((n, k) => ({ id: `day-${k}`, label: k === 0 ? 'Tmrw' : weekday(k + 1), title: k === 0 ? 'Tomorrow' : undefined, n })),
    ...(d.forecast.later > 0 ? [{ id: 'later', label: 'Later', title: undefined, n: d.forecast.later }] : []),
  ]);
  const boxes = $derived([
    { id: 'new', label: 'New', title: undefined, n: d.spread.new },
    ...boxLabels().map((label, k) => ({ id: `box-${k}`, label, title: undefined, n: d.spread.boxes[k] ?? 0 })),
  ]);
  const tallest = (rows: { n: number }[]) => Math.max(1, ...rows.map((r) => r.n));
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

  {#if d.totals.seen > 0}
    {#each [{ id: 'forecast', title: 'Coming due', rows: when }, { id: 'spread', title: 'Review boxes', rows: boxes }] as chart (chart.id)}
      <h3 class="chart-h">{chart.title}</h3>
      <p class="scope" data-testid={`${chart.id}-scope`}>Cards in your current missions</p>
      <div class="bars" data-testid={chart.id} style:grid-template-columns={`repeat(${chart.rows.length}, minmax(0, 1fr))`}>
        {#each chart.rows as r (r.id)}
          <div class="bar">
            <b data-testid={`${chart.id}-${r.id}`} title={r.n >= 1000 ? r.n.toLocaleString() : undefined}>{compactCount(r.n)}</b>
            <div class="col"><i style:height={`${(r.n / tallest(chart.rows)) * 100}%`} class:empty={r.n === 0}></i></div>
            <span title={r.title}>{r.label}</span>
          </div>
        {/each}
      </div>
    {/each}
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
  .chart-h { margin: 16px 0 2px; font-size: .85rem; color: var(--mut); font-weight: 600; }
  .scope { margin: 0 0 6px; font-size: .7rem; color: var(--mut); }
  .bars { display: grid; gap: 4px; align-items: end; }
  .bar { display: flex; flex-direction: column; align-items: center; height: 96px; min-width: 0; }
  .col { flex: 1; min-height: 0; width: 100%; display: flex; align-items: flex-end; justify-content: center; }
  .bar b { font-size: .8rem; }
  .bar i { display: block; width: 70%; background: var(--acc); border-radius: 3px 3px 0 0; min-height: 0; }
  .bar i.empty { height: 2px !important; background: var(--line); }
  .bar span { margin-top: 4px; color: var(--mut); font-size: .62rem; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: clip; max-width: 100%; }
  .row-line { display: flex; flex-direction: column; gap: 2px; padding-top: 10px; margin-top: 10px; border-top: 1px solid var(--line); }
</style>
