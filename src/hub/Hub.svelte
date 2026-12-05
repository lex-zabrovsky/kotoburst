<script lang="ts">
  import { session } from '../app/session.svelte';
  import Settings from './Settings.svelte';

  let showSettings = $state(false);
  const summary = $derived(session.summary());
</script>

<header class="top">
  <h1>kotoburst</h1>
  <button class="btn ghost" aria-expanded={showSettings} onclick={() => (showSettings = !showSettings)}>Settings</button>
</header>

{#if showSettings}<Settings />{/if}

{#if !session.persistent}
  <p class="notice">Progress can't be saved in this browser mode.</p>
{/if}

{#each session.activities as a (a.id)}
  {@const st = session.status(a)}
  <section class="panel" data-activity={a.id}>
    <h2>{a.title}</h2>
    <p class="sub">{a.blurb}</p>
    <p class="fnt">
      Lessons {st.lessonsDone}/{st.lessonsTotal} · {st.poolCards} cards unlocked
      {#if st.poolCards > 0} · {st.newCards} new · {st.dueCards} due{/if}
    </p>
    <div class="row">
      <a class="btn ghost" href={`#/briefing/${a.id}`}>Briefing</a>
      {#if st.poolCards > 0}
        <a class="btn" href={`#/mission/${a.id}`}>Mission</a>
      {:else}
        <button class="btn" disabled>Mission</button>
      {/if}
    </div>
    {#if st.poolCards === 0}
      <p class="fnt" data-testid="mission-locked">
        To unlock missions, read any of: {session.sectionTitles(a.id, st.lockedBy).join(' · ')}
      </p>
    {/if}
  </section>
{/each}

<p class="fnt" data-testid="progress-summary">
  {summary.seen} cards seen · {summary.solid} solid ·
  {summary.percentCorrect === null ? 'no answers yet' : `${summary.percentCorrect}% correct`}
</p>

<style>
  .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
</style>
