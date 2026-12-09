<script lang="ts">
  import type { Palette } from './paletteState.svelte';

  let { palette, text, onpick }: { palette: Palette; text: string; onpick: (insert: string) => void } = $props();

  // A new query starts at the top of the list again.
  $effect(() => {
    text;
    palette.index = 0;
  });
  const typed = $derived(text.trim().toLowerCase());
</script>

{#if palette.open}
  <ul id="palette" class="palette" role="listbox" aria-label="Commands" data-testid="palette">
    {#each palette.items as c, i (c.insert)}
      <li role="option" aria-selected={i === palette.index} class:on={i === palette.index}>
        <button type="button" tabindex="-1" onmousedown={(e) => e.preventDefault()} onclick={() => onpick(c.insert)} onpointerenter={() => (palette.index = i)}>
          <span class="ins">{#if c.insert.toLowerCase().startsWith(typed)}<b>{c.insert.slice(0, typed.length)}</b>{c.insert.slice(typed.length)}{:else}{c.insert}{/if}</span>
          <span class="hint">{c.hint}</span>
        </button>
      </li>
    {/each}
    <li class="keys" aria-hidden="true">↑↓ choose · tab complete · ↵ go · esc close</li>
  </ul>
{/if}

<style>
  .palette { position: absolute; left: 0; right: 0; bottom: 100%; margin: 0; padding: 4px 0; list-style: none; background: var(--panel); border: 1px solid var(--faint); border-bottom: 0; max-height: 46vh; overflow-y: auto; z-index: 5; }
  button { display: grid; grid-template-columns: minmax(14ch, 26ch) 1fr; gap: 14px; width: 100%; padding: 2px 14px; border: 0; background: transparent; text-align: left; cursor: pointer; color: var(--mut); }
  li.on button { background: var(--acc); color: var(--accfg); }
  .ins b { font-weight: 700; }
  .hint { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: .75; }
  .keys { padding: 4px 14px 2px; color: var(--faint); font-size: 10.5px; }
</style>
