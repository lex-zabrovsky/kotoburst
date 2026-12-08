<script lang="ts">
  import { session, type InstalledContent } from '../../app/session.svelte';
  import { describeMediaResult, mediaMismatch, type ContentPreview } from '../../core/content-import';

  const MAX_LEXICON_BYTES = 50_000_000;
  const MAX_NOTES = 50;

  let installed = $state<InstalledContent[]>([]);
  let skipped = $state<{ id: string; reason: string }[]>([]);
  let loaded = $state(false);
  let lexiconText = $state<string | null>(null);
  let preview = $state<ContentPreview | null>(null);
  let bundle = $state<File | null>(null);
  let confirmOlder = $state(false);
  let confirming = $state<string | null>(null);
  let reading = 0;

  const phase = $derived(session.importState.phase);
  const importing = $derived(phase === 'importing');
  const locked = $derived(importing || session.connectionLost);
  const canAdd = $derived(
    !locked &&
      preview?.ok === true &&
      lexiconText !== null &&
      (preview.action !== 'older' || confirmOlder) &&
      (preview.action !== 'unchanged' || bundle !== null),
  );

  async function refresh() {
    try {
      const r = await session.contentSources();
      installed = r.installed;
      skipped = r.skipped;
    } catch {
      // The connection was lost (the notice above says so); keep what is shown.
    }
    loaded = true;
  }
  // Re-read the list once on opening, and whenever an import ends or content is removed.
  $effect(() => {
    void phase; // not importState itself: it is replaced on every progress tick
    void session.needsReload;
    void refresh();
  });

  async function chooseLexicon(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    const mine = ++reading;
    lexiconText = null;
    preview = null;
    confirmOlder = false;
    if (!file) return;
    if (file.size > MAX_LEXICON_BYTES) {
      preview = { ok: false, reason: 'This file is too large to be a lexicon (over 50 MB).' };
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch (err) {
      if (mine === reading) preview = { ok: false, reason: `The file could not be read: ${err instanceof Error ? err.message : String(err)}` };
      return;
    }
    const p = await session.previewContent(text);
    if (mine !== reading) return;
    lexiconText = text;
    preview = p;
  }

  function chooseBundle(e: Event) {
    bundle = (e.currentTarget as HTMLInputElement).files?.[0] ?? null;
  }

  async function add() {
    if (!canAdd || lexiconText === null) return;
    await session.addContent(lexiconText, bundle, { allowDowngrade: confirmOlder });
  }

  async function remove(id: string) {
    confirming = null;
    await session.removeContent(id);
    await refresh();
  }

  const lexiconLine = { added: 'Lexicon added.', replaced: 'Lexicon replaced.', unchanged: 'Lexicon already installed (unchanged).' } as const;
  const host = (u: string | undefined) => {
    try {
      return u && new URL(u).protocol === 'https:' ? new URL(u).hostname : null;
    } catch {
      return null;
    }
  };
  const kb = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`);
</script>

<div data-testid="content-section">
  {#if !session.contentAvailable}
    <p class="fnt">This browser is not keeping data, so imported content cannot be stored here.</p>
  {:else}
    {#if session.connectionLost}
      <p class="notice">Another tab upgraded the database. Reload to continue.</p>
    {/if}

    <div data-testid="content-installed">
      <h4 class="lbl">Installed</h4>
      {#if loaded && installed.length === 0 && skipped.length === 0}
        <p class="fnt">Nothing imported yet.</p>
      {/if}
      <ul class="list">
        {#each installed as s (s.id)}
          <li data-testid={`content-source-${s.id}`}>
            <strong>{s.title}</strong> <span class="fnt">({s.id}) · revision {s.revision}</span>
            <p class="fnt">
              {s.counts.words} words · {s.counts.sentences} sentences · {s.counts.media} media
              {#if s.counts.media > 0} · {s.media.stored} of {s.media.declared} files ({kb(s.media.bytes)}){/if}
            </p>
            {#each s.credits as c (c.id)}
              <p class="fnt">
                {c.name} · {c.licence}. {c.attribution}
                {#if host(c.url)}<a href={c.url} target="_blank" rel="noopener noreferrer">{host(c.url)}</a>{/if}
              </p>
            {/each}
            {@render removeButton(s.id)}
          </li>
        {/each}
        {#each skipped as s (s.id)}
          <li data-testid={`content-source-${s.id}`}>
            <strong>{s.id}</strong> <span class="fnt">could not be read: {s.reason}</span>
            {@render removeButton(s.id)}
          </li>
        {/each}
      </ul>
      {#if installed.length > 0}
        <p class="fnt">Imported verbs join missions once they are given a briefing topic.</p>
      {/if}
    </div>

    <h4 class="lbl">Add content</h4>
    <label class="field">
      Lexicon file
      <input type="file" accept=".json,application/json" data-testid="content-lexicon-input" disabled={locked} onchange={chooseLexicon} />
    </label>
    {#if preview}
      <div class="notice" data-testid="content-preview">
        {#if !preview.ok}
          {preview.reason}
        {:else}
          <strong>{preview.source.title}</strong> ({preview.source.id}) · revision {preview.source.revision}
          <br />{preview.counts.words} words · {preview.counts.sentences} sentences · {preview.counts.media} media ({kb(preview.counts.mediaBytes)})
          <br />
          {#if preview.action === 'add'}It will be added.
          {:else if preview.action === 'replace'}It replaces revision {preview.installedRevision}.
          {:else if preview.action === 'unchanged'}This revision is already installed; choose its media bundle to finish the media.
          {:else}This is older than the installed revision {preview.installedRevision}.{/if}
          {#each preview.credits as c (c.id)}<br /><span class="fnt">{c.name} · {c.licence}</span>{/each}
        {/if}
      </div>
      {#if preview.ok && preview.action === 'older'}
        <label class="field">
          <input type="checkbox" bind:checked={confirmOlder} data-testid="content-confirm-older" />
          Replace the installed revision with this older one
        </label>
      {/if}
    {/if}
    <label class="field">
      Media bundle (optional)
      <input type="file" accept=".zip,application/zip" data-testid="content-bundle-input" disabled={locked} onchange={chooseBundle} />
    </label>
    <div class="row">
      <button class="btn" data-testid="content-add" disabled={!canAdd} onclick={add}>Add</button>
      {#if session.importState.phase === 'importing'}
        {@const st = session.importState}
        <progress value={st.total > 0 ? st.done : undefined} max={st.total > 0 ? st.total : undefined} aria-label="Importing media"></progress>
        <span class="fnt">{st.total > 0 ? `${st.done} / ${st.total}` : 'Working…'}</span>
      {/if}
    </div>

    {#if session.importState.phase === 'failed'}
      <p class="notice" role="alert" data-testid="content-result">{session.importState.message}</p>
    {:else if session.importState.phase === 'done'}
      {@const r = session.importState.result}
      <div class="notice" data-testid="content-result" role={r.media && mediaMismatch(r.media) ? 'alert' : undefined}>
        <p>{lexiconLine[r.lexicon]}</p>
        {#if r.media}{#each describeMediaResult(r.media) as line, i (i)}<p class="line">{line}</p>{/each}{/if}
        {#if r.mediaError}<p>Media was not stored: {r.mediaError}</p>{/if}
      </div>
    {/if}
    {#if session.needsReload}
      <button class="btn" data-testid="content-reload" onclick={() => location.reload()}>Reload to apply</button>
    {/if}
  {/if}

  {#if session.warnings.length > 0}
    <details data-testid="content-warnings">
      <summary class="fnt">{session.warnings.length} loading notes</summary>
      <ul class="list">
        {#each session.warnings.slice(0, MAX_NOTES) as w, i (i)}<li class="fnt">{w}</li>{/each}
      </ul>
      {#if session.warnings.length > MAX_NOTES}<p class="fnt">and {session.warnings.length - MAX_NOTES} more</p>{/if}
    </details>
  {/if}
</div>

{#snippet removeButton(id: string)}
  {#if confirming === id}
    <p class="fnt">Its words, sentences and media are removed; your progress is kept.</p>
    <div class="row">
      <button class="btn" data-testid={`content-remove-confirm-${id}`} disabled={locked} onclick={() => remove(id)}>Remove</button>
      <button class="btn ghost" onclick={() => (confirming = null)}>Keep</button>
    </div>
  {:else}
    <button class="btn ghost" data-testid={`content-remove-${id}`} disabled={locked} onclick={() => (confirming = id)}>Remove…</button>
  {/if}
{/snippet}

<style>
  .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; }
  .list li p { margin: 2px 0; }
  .field { display: block; margin: 8px 0; }
  .field input[type='file'] { display: block; margin-top: 4px; max-width: 100%; }
  .notice { margin: 8px 0; }
  .notice p { margin: 2px 0; }
  progress { flex: 1; min-width: 80px; }
  h4 { font-weight: 500; }
</style>
