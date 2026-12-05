<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { ACTIVITY_UI } from '../activities/ui';
  import { session } from '../app/session.svelte';
  import Blocks from './Blocks.svelte';

  let { activityId }: { activityId: string } = $props();

  const activity = $derived(session.activity(activityId));
  const Setup = $derived(ACTIVITY_UI[activityId]?.Setup);
  const sections = $derived(session.lessons[activityId] ?? []);
  const status = $derived(activity ? session.status(activity) : null);
  const doneCount = $derived(sections.filter((s) => session.isLessonDone(activityId, s.id)).length);

  onMount(async () => {
    const target = session.briefingTarget;
    session.briefingTarget = null;
    if (!target) return;
    await tick();
    document.getElementById(`sec-${target}`)?.scrollIntoView();
  });

  /** How long a section's end must stay on screen before the section counts as read. */
  const DWELL_MS = 600;

  /** Calls `cb` once the node has stayed visible for DWELL_MS; fly-bys and jumps past it don't count. */
  function reachEnd(node: HTMLElement, cb: () => void) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting && timer === undefined) {
          timer = setTimeout(() => {
            cb();
            io.disconnect();
          }, DWELL_MS);
        } else if (!e.isIntersecting && timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
      }
    });
    io.observe(node);
    return { destroy: () => { clearTimeout(timer); io.disconnect(); } };
  }
</script>

{#if !activity}
  <p class="sub">Unknown activity. <a href="#/">Back to hub</a></p>
{:else}
  <header class="bar">
    <a class="btn ghost" href="#/">← Hub</a>
    <span class="fnt">Briefing · {doneCount}/{sections.length} sections read</span>
  </header>
  <h1>{activity.title}</h1>
  <p class="sub">No timer, no score. Read at your own pace; a section counts as read when you reach its end.</p>

  {#if Setup}<Setup />{/if}

  <nav class="toc" aria-label="Sections">
    {#each sections as s (s.id)}
      <a href={`#sec-${s.id}`} class:done={session.isLessonDone(activityId, s.id)}
         onclick={(e) => { e.preventDefault(); document.getElementById(`sec-${s.id}`)?.scrollIntoView({ behavior: 'smooth' }); }}>
        {s.title}
      </a>
    {/each}
  </nav>

  {#each sections as s (s.id)}
    <section class="panel" id={`sec-${s.id}`} data-section={s.id} data-done={session.isLessonDone(activityId, s.id)}>
      <h2>{s.title}{#if session.isLessonDone(activityId, s.id)} <span class="tick" aria-label="read">✓</span>{/if}</h2>
      <Blocks blocks={[...s.explainer, ...s.examples]} />
      <div class="end" use:reachEnd={() => session.markLesson(activityId, s.id)} aria-hidden="true"></div>
    </section>
  {/each}

  {#if status && status.poolCards > 0}
    <p><a class="btn" href={`#/mission/${activityId}`}>Go to mission</a></p>
  {:else if status}
    <p class="fnt" data-testid="unlock-hint">
      Missions unlock when you read any of: {session.sectionTitles(activityId, status.lockedBy).join(' · ')}
    </p>
  {/if}
{/if}

<style>
  .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
  .toc { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
  .toc a { border: 1px solid var(--line); border-radius: 999px; padding: 4px 12px; color: var(--mut); font-size: .9rem; }
  .toc a.done { color: var(--ok); border-color: var(--ok); }
  .tick { color: var(--ok); font-size: .9rem; }
  .end { height: 1px; }
  section { scroll-margin-top: 12px; }
</style>
