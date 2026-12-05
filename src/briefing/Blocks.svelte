<script lang="ts">
  import type { Block } from '../core/content';

  let { blocks }: { blocks: Block[] } = $props();
</script>

{#each blocks as b, i (i)}
  {#if b.type === 'p'}
    <p class="core">{b.text}</p>
  {:else if b.type === 'aside'}
    <p class="aside">{b.text}</p>
  {:else if b.type === 'h'}
    <h3>{b.text}</h3>
  {:else if b.type === 'table'}
    <div class="wrap">
      <table>
        <thead><tr>{#each b.head as h (h)}<th>{h}</th>{/each}</tr></thead>
        <tbody>
          {#each b.rows as row, r (r)}<tr>{#each row as cell, c (c)}<td>{cell}</td>{/each}</tr>{/each}
        </tbody>
      </table>
    </div>
  {/if}
{/each}

<style>
  p { margin: 8px 0; max-width: 62ch; }
  .core { color: var(--fg); }
  .aside { color: var(--dim); font-size: .92rem; }
  h3 { font-size: 1rem; margin: 20px 0 6px; color: var(--acc); }
  .wrap { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: .95rem; font-family: var(--serif); }
  th, td { text-align: left; padding: 6px 8px; border-top: 1px solid var(--line); white-space: nowrap; color: #d6d0ce; }
  th { color: var(--mut); font-weight: 500; border-top: 0; font-family: system-ui, sans-serif; }
</style>
