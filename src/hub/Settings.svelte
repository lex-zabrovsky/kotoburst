<script lang="ts">
  import { SETTINGS_SECTIONS } from './settings/sections';
</script>

<div class="panel" aria-label="Settings">
  {#each SETTINGS_SECTIONS as sec (sec.id)}
    {@const Section = sec.component}
    <section data-section-id={sec.id}>
      <h3 class="lbl">{sec.title}</h3>
      <Section />
    </section>
  {/each}
</div>

<style>
  h3 { margin: 12px 0 6px; font-weight: 500; }
  section:first-child h3 { margin-top: 0; }
</style>
