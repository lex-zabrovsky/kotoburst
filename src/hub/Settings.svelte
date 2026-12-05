<script lang="ts">
  import { session } from '../app/session.svelte';

  const s = $derived(session.settings);
</script>

<div class="panel" aria-label="Settings">
  <div class="lbl">Display</div>
  <div class="seg">
    <button class:on={s.furigana} onclick={() => session.setSettings({ furigana: !s.furigana })}>
      {s.furigana ? 'Furigana on' : 'Kanji only'}
    </button>
    <button class:on={s.fonts} onclick={() => session.setSettings({ fonts: !s.fonts })}>
      {s.fonts ? 'Random fonts on' : 'Fonts off'}
    </button>
  </div>
</div>
