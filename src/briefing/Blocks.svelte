<script lang="ts">
  import type { Block } from '../core/content';
  import Cue from '../ui/Cue.svelte';

  let { blocks }: { blocks: Block[] } = $props();
</script>

{#each blocks as b, i (i)}
  {#if b.type === 'p'}
    <p class="core">{b.text}</p>
  {:else if b.type === 'aside'}
    <p class="aside">{b.text}</p>
  {:else if b.type === 'h'}
    <h3>{b.text}</h3>
  {:else if b.type === 'example'}
    <div class="example" data-testid="example">
      {#if b.cue}<Cue id={b.cue} size={34} />{/if}
      <div>
        <div class="jp">{b.jp}</div>
        <div class="reading">{b.reading}</div>
        <div class="en">{b.en}</div>
      </div>
    </div>
  {:else if b.type === 'table'}
    <div class="wrap">
      <table>
        <thead><tr>{#each b.head as h (h)}<th>{h}</th>{/each}</tr></thead>
        <tbody>
          {#each b.rows as row, r (r)}<tr>{#each row as cell, c (c)}{@const cue = c === 0 ? b.cues?.[r] : null}<td>{#if cue}<span class="withcue"><Cue id={cue} size={22} />{cell}</span>{:else}{cell}{/if}</td>{/each}</tr>{/each}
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
  .withcue { display: inline-flex; align-items: center; gap: 8px; }
  .example { display: flex; align-items: center; gap: 12px; margin: 12px 0; padding: 10px 12px; border-left: 3px solid var(--line); background: #080808; border-radius: 0 10px 10px 0; }
  .jp { font: 1.15rem/1.5 var(--serif); overflow-wrap: anywhere; }
  .reading { color: var(--mut); font-size: .85rem; overflow-wrap: anywhere; }
  .en { color: var(--dim); font-size: .9rem; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: .95rem; font-family: var(--serif); }
  th, td { text-align: left; padding: 6px 8px; border-top: 1px solid var(--line); white-space: nowrap; color: #d6d0ce; }
  th { color: var(--mut); font-weight: 500; border-top: 0; font-family: system-ui, sans-serif; }
</style>
