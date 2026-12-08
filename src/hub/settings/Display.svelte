<script lang="ts">
  import { session } from '../../app/session.svelte';

  const s = $derived(session.settings);
</script>

<div class="seg">
  {#each [['on', 'Furigana on'], ['auto', 'Furigana auto'], ['off', 'Kanji only']] as const as [mode, label] (mode)}
    <button class:on={s.furigana === mode} aria-pressed={s.furigana === mode} onclick={() => session.setSettings({ furigana: mode })}>
      {label}
    </button>
  {/each}
</div>
<div class="seg">
  <button class:on={s.fonts} onclick={() => session.setSettings({ fonts: !s.fonts })}>
    {s.fonts ? 'Random fonts on' : 'Fonts off'}
  </button>
</div>
