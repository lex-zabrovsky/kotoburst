<script lang="ts">
  import { session } from '../../app/session.svelte';
</script>

<p class="fnt">
  {session.persistent
    ? 'Progress is saved on this device.'
    : 'Progress is kept in memory only and is lost when you close this tab.'}
</p>
