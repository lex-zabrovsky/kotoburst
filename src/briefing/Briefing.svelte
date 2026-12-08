<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { ACTIVITY_UI } from '../activities/ui';
  import { session } from '../app/session.svelte';
  import LessonCard from './LessonCard.svelte';
  import InsightCard from '../ui/cards/InsightCard.svelte';
  import Blocks from './Blocks.svelte';

  let { activityId }: { activityId: string } = $props();

  const activity = $derived(session.activity(activityId));
  const Setup = $derived(ACTIVITY_UI[activityId]?.Setup);
  const sections = $derived(session.lessons[activityId] ?? []);
  const insights = $derived(session.insights[activityId] ?? []);
  const status = $derived(activity ? session.status(activity) : null);
  const doneCount = $derived(sections.filter((s) => session.isLessonDone(activityId, s.id)).length);

  onMount(async () => {
    const target = session.briefingTarget;
    session.briefingTarget = null;
    if (!target) return;
    await tick();
    document.getElementById(`sec-${target}`)?.scrollIntoView();
  });
</script>

{#if !activity}
  <p class="sub">Unknown activity. <a href="#/">Back to hub</a></p>
{:else}
  <header class="bar">
    <a class="btn ghost" href="#/">← Hub</a>
    <span class="fnt">Briefing · {doneCount}/{sections.length} topics reviewed</span>
  </header>
  <h1>Briefing: {activity.title}</h1>
  {#if sections.length === 0 && !Setup}<p class="sub">This activity has no briefing.</p>{/if}

  {#if Setup}<Setup />{/if}

  {#each insights as ins (ins.id)}
    <InsightCard id={ins.id} title={ins.title}>
      {#snippet body()}<Blocks blocks={ins.body} />{/snippet}
    </InsightCard>
  {/each}

  <nav class="toc" aria-label="Sections">
    {#each sections as s (s.id)}
      <a href={`#sec-${s.id}`} class:done={session.isLessonDone(activityId, s.id)}
         onclick={(e) => { e.preventDefault(); document.getElementById(`sec-${s.id}`)?.scrollIntoView({ behavior: 'smooth' }); }}>
        {#if session.isLessonDone(activityId, s.id)}✓ {/if}{s.title}
      </a>
    {/each}
  </nav>

  {#each sections as s (s.id)}
    <LessonCard {activityId} section={s} />
  {/each}

  {#if status && status.poolCards > 0}
    <p><a class="btn" href={`#/mission/${activityId}`}>Go to mission</a></p>
  {:else if status}
    <p class="fnt" data-testid="unlock-hint">
      Missions unlock when you review any of: {session.sectionTitles(activityId, status.lockedBy).join(' · ')}
    </p>
  {/if}
{/if}

<style>
  .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
  .toc { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
  .toc a { border: 1px solid var(--line); border-radius: 999px; padding: 4px 12px; color: var(--mut); font-size: .9rem; }
  .toc a.done { color: var(--ok); border-color: var(--ok); }
</style>
