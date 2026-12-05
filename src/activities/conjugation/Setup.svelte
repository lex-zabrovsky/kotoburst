<script lang="ts">
  import { session } from '../../app/session.svelte';
  import Cue from '../../ui/Cue.svelte';
  import { FORMS } from './rules';

  const s = $derived(session.settings);
</script>

<section class="panel" aria-label="Mission setup" data-testid="mission-setup">
  <h2>Mission setup</h2>
  <div class="lbl">Direction</div>
  <div class="seg">
    <button data-testid="setup-dir-fwd" aria-pressed={s.dir === 'fwd'} class:on={s.dir === 'fwd'}
      onclick={() => session.setSettings({ dir: 'fwd' })}>Dictionary to form</button>
    <button data-testid="setup-dir-rev" aria-pressed={s.dir === 'rev'} class:on={s.dir === 'rev'}
      onclick={() => session.setSettings({ dir: 'rev' })}>Form to dictionary</button>
  </div>
  <div class="lbl">Endings to drill</div>
  <div class="seg">
    {#each FORMS as f (f.id)}
      <button class="chip" data-testid={`setup-end-${f.id}`} aria-pressed={s.forms[f.id]} class:on={s.forms[f.id]}
        onclick={() => session.toggleForm(f.id)}>
        <Cue id={`conj.${f.id}`} size={22} />{f.ending}
      </button>
    {/each}
  </div>
</section>

<style>
  h2 { margin-top: 0; }
  .chip { display: inline-flex; align-items: center; gap: 8px; }
  .chip:not(.on) :global(svg) { opacity: .4; }
</style>
