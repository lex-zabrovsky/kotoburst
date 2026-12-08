<script lang="ts">
  import { parseRoute } from './app/router';
  import { session } from './app/session.svelte';
  import Briefing from './briefing/Briefing.svelte';
  import Hub from './hub/Hub.svelte';
  import Mission from './mission/Mission.svelte';

  let route = $state(parseRoute(location.hash));
  $effect(() => {
    const on = () => (route = parseRoute(location.hash));
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  });
  session.init();

  async function removeImported() {
    await session.removeAllContent();
    location.reload();
  }
</script>

<main>
  {#if session.connectionLost}
    <p class="notice lost" role="alert" data-testid="lost-banner">
      This tab can no longer save your progress.
      <button class="btn ghost" data-testid="lost-reload" onclick={() => location.reload()}>Reload</button>
    </p>
  {/if}
  {#if !session.ready}
    <p class="sub">Loading…</p>
  {:else if session.error}
    <p class="notice" role="alert">{session.error}</p>
    {#if session.hasStoredContent}
      <p class="fnt">Imported content may be the cause. Removing it keeps your progress.</p>
      <button class="btn" data-testid="recover-remove" onclick={removeImported}>Remove imported content and reload</button>
    {/if}
  {:else if route.name === 'hub'}
    <Hub />
  {:else if route.name === 'briefing'}
    <Briefing activityId={route.activityId} />
  {:else}
    {#key route.activityId}<Mission activityId={route.activityId} />{/key}
  {/if}
</main>
