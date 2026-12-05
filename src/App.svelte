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
</script>

<main>
  {#if !session.ready}
    <p class="sub">Loading…</p>
  {:else if session.error}
    <p class="notice" role="alert">{session.error}</p>
  {:else if route.name === 'hub'}
    <Hub />
  {:else if route.name === 'briefing'}
    <Briefing activityId={route.activityId} />
  {:else}
    {#key route.activityId}<Mission activityId={route.activityId} />{/key}
  {/if}
</main>
