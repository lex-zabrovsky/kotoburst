<script lang="ts">
  import { parseRoute } from './app/router';
  import { session } from './app/session.svelte';
  import Briefing from './briefing/Briefing.svelte';
  import Dashboard from './hub/Dashboard.svelte';
  import Hub from './hub/Hub.svelte';
  import SettingsPage from './hub/SettingsPage.svelte';
  import Mission from './mission/Mission.svelte';
  import CommandBar from './ux/CommandBar.svelte';
  import Rail from './ux/Rail.svelte';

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

<div class="shell" data-route={route.name}>
  <Rail {route} />
  <main>
    {#if session.connectionLost}
      <p class="notice lost" role="alert" data-testid="lost-banner">
        This tab can no longer save your progress.
        <button class="btn ghost" data-testid="lost-reload" onclick={() => location.reload()}>Reload</button>
      </p>
    {/if}
    {#if !session.ready}
      <p class="sub">loading state…</p>
    {:else if session.error}
      <p class="notice" role="alert">{session.error}</p>
      {#if session.hasStoredContent}
        <p class="fnt">Imported content may be the cause. Removing it keeps your progress.</p>
        <button class="btn" data-testid="recover-remove" onclick={removeImported}>Remove imported content and reload</button>
      {/if}
    {:else if route.name === 'hub'}
      <Hub />
    {:else if route.name === 'dashboard'}
      <Dashboard />
    {:else if route.name === 'settings'}
      <SettingsPage />
    {:else if route.name === 'briefing'}
      <Briefing activityId={route.activityId} />
    {:else}
      {#key route.activityId}<Mission activityId={route.activityId} />{/key}
    {/if}
  </main>
  {#if route.name !== 'mission'}<CommandBar />{/if}
</div>

<style>
  .shell { display: grid; grid-template-columns: 250px minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; height: 100dvh; }
  main { grid-column: 2; grid-row: 1; overflow-y: auto; padding: 22px 28px 40px; }
  .shell[data-route="mission"] main { grid-row: 1 / span 2; }
  @media (max-width: 760px) {
    .shell { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; }
    main { grid-column: 1; grid-row: 2; padding: 16px 14px 32px; }
    .shell[data-route="mission"] main { grid-row: 2 / span 2; }
  }
</style>
