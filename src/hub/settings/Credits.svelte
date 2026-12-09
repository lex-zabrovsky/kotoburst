<script lang="ts">
  import { CREDITS, CREDITS_NOTES } from '../../content/credits';
</script>

<p class="fnt">The word and kanji data bundled with the app comes from these sources.</p>

{#each CREDITS as c (c.id)}
  <article class="credit" data-testid={`credit-${c.id}`}>
    <h4><a href={c.url} target="_blank" rel="noopener noreferrer">{c.name}</a></h4>
    <p class="fnt">{c.attribution}</p>
    <p class="fnt">{c.used}</p>
    <p class="fnt">
      Licence: {c.licenceName}, under the
      <a class="ul" href={c.licenceUrl} target="_blank" rel="noopener noreferrer">{c.licenceBody}</a>.
      {c.terms} {c.adapted} Data file created {c.dataDate}.
    </p>
  </article>
{/each}

<p class="fnt">{CREDITS_NOTES.code} {CREDITS_NOTES.kaishi}</p>

<style>
  .credit { border-top: 1px solid var(--line); padding-top: 8px; margin-top: 8px; }
  h4 { margin: 0 0 4px; font-size: .95rem; font-weight: 600; }
  .credit p { margin: 0 0 4px; overflow-wrap: anywhere; }
  .ul { text-decoration: underline; }
  h4 a { text-decoration: underline; text-decoration-color: var(--dim); text-underline-offset: 3px; }
</style>
