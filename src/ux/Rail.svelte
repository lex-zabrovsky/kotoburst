<script lang="ts">
  import type { Route } from '../app/router';
  import { session } from '../app/session.svelte';
  import { compactCount } from '../core/format';
  import { spark } from './spark';

  let { route }: { route: Route } = $props();

  let now = $state(new Date());
  $effect(() => {
    const t = setInterval(() => (now = new Date()), 1000);
    return () => clearInterval(t);
  });

  const d = $derived(session.ready && !session.error ? session.dashboard() : null);
  const items = $derived(Object.values(session.decks).reduce((n, k) => n + k.items.length, 0));
  const live = $derived(session.activities.reduce((n, a) => n + session.status(a).poolCards, 0));
  const fc = $derived(d ? [d.forecast.now, d.forecast.today, ...d.forecast.days, d.forecast.later] : []);
  const where = $derived('activityId' in route ? `${route.name}/${route.activityId}` : route.name === 'hub' ? 'state' : route.name);
  const PLACES = [['hub', '#/', '/hub'], ['dashboard', '#/dashboard', '/dashboard'], ['settings', '#/settings', '/settings']] as const;
</script>

<aside class="rail" aria-label="Learner state">
  <a class="mark" href="#/" aria-label="kotoburst, state view"><b>kotoburst</b><span>learner model</span></a>
  <div class="at"><span class="k">at</span> {where}</div>
  <nav class="places" aria-label="Places">
    {#each PLACES as [name, href, cmd] (name)}<a {href} class:here={route.name === name} title={cmd}>{name}</a>{/each}
  </nav>
  <div class="at"><span class="k">t</span> {now.toLocaleTimeString([], { hour12: false })}</div>

  {#if d}
    <dl>
      <dt>items</dt><dd>{compactCount(items)}</dd>
      <dt>cards live</dt><dd>{compactCount(live)}</dd>
      <dt>seen</dt><dd>{d.totals.seen}</dd>
      <dt>solid</dt><dd>{d.totals.solid}</dd>
      <dt>correct</dt><dd>{d.totals.percentCorrect === null ? '–' : `${d.totals.percentCorrect}%`}</dd>
      <dt>due</dt><dd class:hot={d.totals.due > 0}>{d.totals.due}</dd>
    </dl>
    <div class="fc" aria-label="Cards coming due">
      <div class="k">due over time</div>
      <div class="bars" aria-hidden="true">{spark(fc)}</div>
      <div class="ax" aria-hidden="true"><span>now</span><span>+7d</span></div>
    </div>
    <div class="key" aria-label="Review boxes">
      <div class="k">box</div>
      <div class="ramp">{#each [0, 1, 2, 3, 4, 5] as b (b)}<i style:--c={`var(--b${b})`} title={`box ${b}`}></i>{/each}</div>
      <div class="ax" aria-hidden="true"><span>missed</span><span>7 d</span></div>
    </div>
  {/if}
  <div class="grow"></div>
  <p class="foot">press / for commands<br />every figure here is read from your progress file</p>
</aside>

<style>
  .rail { grid-column: 1; grid-row: 1 / span 2; display: flex; flex-direction: column; gap: 14px; padding: 22px 18px; border-right: 1px solid var(--line); overflow-y: auto; }
  .mark { display: flex; flex-direction: column; gap: 0; line-height: 1.25; }
  .mark b { font-size: 15px; letter-spacing: .01em; }
  .mark span { color: var(--dim); font-size: 11px; letter-spacing: .14em; text-transform: uppercase; }
  .at { color: var(--mut); }
  .places { display: flex; flex-direction: column; gap: 0; }
  .places a { color: var(--mut); padding: 0 0 0 12px; position: relative; }
  .places a::before { content: '/'; position: absolute; left: 0; color: var(--faint); }
  .places a:hover { color: var(--acc); }
  .places a.here { color: var(--acc); }
  .places a.here::before { color: var(--acc); }
  .k { color: var(--dim); font-size: 11px; letter-spacing: .12em; text-transform: uppercase; display: inline-block; min-width: 2.5ch; margin-right: 6px; }
  dl { display: grid; grid-template-columns: 1fr auto; gap: 1px 12px; margin: 0; }
  dt { color: var(--mut); }
  dd { margin: 0; text-align: right; color: var(--acc); }
  dd.hot { color: var(--b1); }
  .fc .bars { font-size: 22px; line-height: 1; letter-spacing: .02em; color: var(--b4); margin-top: 2px; }
  .ax { display: flex; justify-content: space-between; color: var(--faint); font-size: 10px; }
  .ramp { display: grid; grid-template-columns: repeat(6, 1fr); gap: 2px; margin: 4px 0 2px; }
  .ramp i { height: 6px; background: var(--c); }
  .grow { flex: 1; }
  .foot { color: var(--faint); font-size: 10.5px; margin: 0; line-height: 1.5; }
  @media (max-width: 760px) {
    .rail { grid-column: 1; grid-row: 1; flex-direction: row; flex-wrap: wrap; align-items: baseline; gap: 4px 14px; padding: 10px 14px; border-right: 0; border-bottom: 1px solid var(--line); overflow: visible; }
    dl { display: flex; gap: 12px; flex-wrap: wrap; }
    dl :global(dt), dl :global(dd) { display: inline; }
    dt::after { content: ' '; }
    .fc, .key, .foot, .grow { display: none; }
    .places { flex-direction: row; gap: 12px; }
  }
</style>
