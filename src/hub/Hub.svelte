<script lang="ts">
  import { session } from '../app/session.svelte';
  import Settings from './Settings.svelte';
  import Stats from './Stats.svelte';

  let showSettings = $state(false);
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
  {@const hasLessons = (session.lessons[a.id] ?? []).length > 0}
  <section class="panel" data-activity={a.id}>
    <h2>{a.title}</h2>
    <p class="sub">{a.blurb}</p>
    <p class="fnt">
      {hasLessons ? `Lessons ${st.lessonsDone}/${st.lessonsTotal} · ` : ''}{st.poolCards} cards unlocked
      {#if st.poolCards > 0} · {st.newCards} new · {st.dueCards} due{/if}
    </p>
    <div class="row">
      {#if hasLessons}<a class="btn ghost" href={`#/briefing/${a.id}`}>Briefing</a>{/if}
      {#if st.poolCards > 0}
        <a class="btn" href={`#/mission/${a.id}`}>Mission</a>
      {:else}
        <button class="btn" disabled>Mission</button>
      {/if}
    </div>
    {#if st.poolCards === 0}
      <p class="fnt" data-testid="mission-locked">
        {#if a.lockedText}{a.lockedText({ deckEmpty: (session.decks[a.id]?.items.length ?? 0) === 0 })}
        {:else}To unlock missions, review any of: {session.sectionTitles(a.id, st.lockedBy).join(' · ')}{/if}
      </p>
    {/if}
  </section>
{/each}

<Stats />

<style>
  .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; }
</style>
