<script lang="ts">
  import { parseRoute } from './app/router';
  import { session } from './app/session.svelte';
  import Briefing from './briefing/Briefing.svelte';
  import Hub from './hub/Hub.svelte';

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
  {:else if route.name === 'hub'}
    <Hub />
  {:else if route.name === 'briefing'}
    <Briefing activityId={route.activityId} />
  {:else}
    <p class="sub">{route.name} room: coming next. <a href="#/">Back to hub</a></p>
  {/if}
</main>
