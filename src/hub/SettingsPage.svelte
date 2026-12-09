<script lang="ts">
  import Settings from './Settings.svelte';
</script>

<header class="top">
  <h1>settings</h1>
  <a class="btn ghost" href="#/">← Hub</a>
</header>
<Settings />

<style>
  .top { display: flex; align-items: baseline; justify-content: space-between; gap: 18px; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
</style>
