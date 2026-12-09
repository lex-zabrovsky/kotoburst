<script lang="ts">
  import Stats from './Stats.svelte';
</script>

<header class="top">
  <h1>dashboard</h1>
  <a class="btn ghost" href="#/">← Hub</a>
</header>
<Stats />

<style>
  .top { display: flex; align-items: baseline; justify-content: space-between; gap: 18px; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
</style>
