<script lang="ts">
  import type { Snippet } from 'svelte';

  /**
   * Project-level shell for a general rule that sits above an activity's topic cards.
   * Not a lesson: no tick, no question, no effect on unlocking.
   */
  let { id, title, body }: { id: string; title: string; body: Snippet } = $props();
</script>

<aside class="panel insight" data-testid={`insight-${id}`} aria-label={title}>
  <h2><span class="lbl">Insight</span>{title}</h2>
  {@render body()}
</aside>

<style>
  .insight { border-left: 3px solid var(--acc); }
  h2 { margin: 0 0 4px; display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
  .lbl { font-weight: 500; text-transform: uppercase; letter-spacing: .06em; font-size: .7rem; color: var(--acc); }
</style>
