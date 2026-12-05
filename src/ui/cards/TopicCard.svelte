<script lang="ts">
  import type { Snippet } from 'svelte';

  /**
   * Project-level shell for an interactive topic: title and a "Reviewed" tick, then labelled
   * Explainer / Example / Question regions. Activities fill the regions with snippets.
   * Reviewed is one-way: once ticked the box stays checked.
   */
  let { id, title, reviewed, onreview, explainer, example, question }: {
    id: string;
    title: string;
    reviewed: boolean;
    onreview: () => void;
    explainer: Snippet;
    example: Snippet;
    question?: Snippet;
  } = $props();
</script>

<section class="panel topic" id={`sec-${id}`} data-section={id} data-done={reviewed}>
  <header>
    <h2>{title}</h2>
    <label class="tick" class:on={reviewed}>
      <input
        type="checkbox" aria-label={`Reviewed: ${title}`} data-testid={`review-${id}`} checked={reviewed} disabled={reviewed}
        onchange={(e) => { if (e.currentTarget.checked) onreview(); }}
      />
      Reviewed
    </label>
  </header>
  <div class="region"><h3 class="lbl">Explainer</h3>{@render explainer()}</div>
  <div class="region"><h3 class="lbl">Example</h3>{@render example()}</div>
  {#if question}<div class="region"><h3 class="lbl">Question</h3>{@render question()}</div>{/if}
</section>

<style>
  .topic { scroll-margin-top: 12px; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  h2 { margin: 0; }
  .tick { display: inline-flex; align-items: center; gap: 6px; color: var(--mut); font-size: .85rem; white-space: nowrap; cursor: pointer; }
  .tick.on { color: var(--ok); cursor: default; }
  .region { margin-top: 14px; }
  .lbl { margin: 0 0 4px; font-weight: 500; text-transform: uppercase; letter-spacing: .06em; font-size: .7rem; }
</style>
