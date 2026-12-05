<script lang="ts">
  import { CUE_COLORS, cueFor } from './cues';

  let { id, size = 44 }: { id: string; size?: number } = $props();

  const cue = $derived(cueFor(id));
  const color = $derived(cue ? CUE_COLORS[cue.tone] : '');
</script>

{#if cue}
  <svg width={size} height={size} viewBox="0 0 52 52" role="img" aria-label={cue.label} data-cue={cue.id}>
    <title>{cue.label}</title>
    <circle cx="24" cy="24" r="20" fill={color} fill-opacity=".14" stroke={color} stroke-width="3.5" />
    {#if cue.tone === 'affirm'}
      <path d="M15 25 L21.5 31.5 L33 18" fill="none" stroke={color} stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" />
    {:else}
      <path d="M17 17 L31 31 M31 17 L17 31" fill="none" stroke={color} stroke-width="4.5" stroke-linecap="round" />
    {/if}
    {#if cue.past}
      <circle cx="41" cy="41" r="10" fill="#000" stroke={color} stroke-width="2.5" />
      <path d="M44 37 L38 41 L44 45 Z M38.5 37 L32.5 41 L38.5 45 Z" fill={color} />
    {/if}
  </svg>
{/if}
