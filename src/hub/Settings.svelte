<script lang="ts">
  import { FORMS } from '../activities/conjugation/rules';
  import { session } from '../app/session.svelte';

  const s = $derived(session.settings);
</script>

<div class="panel" aria-label="Settings">
  <div class="lbl">Direction</div>
  <div class="seg">
    <button class:on={s.dir === 'fwd'} onclick={() => session.setSettings({ dir: 'fwd' })}>Dictionary to form</button>
    <button class:on={s.dir === 'rev'} onclick={() => session.setSettings({ dir: 'rev' })}>Form to dictionary</button>
  </div>
  <div class="lbl">Endings to drill</div>
  <div class="seg">
    {#each FORMS as f (f.id)}
      <button class:on={s.forms[f.id]} onclick={() => session.toggleForm(f.id)}>{f.ending}</button>
    {/each}
  </div>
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
