<script lang="ts">
  import { session } from '../app/session.svelte';
  import { parseCommand } from './commands';
  import Palette from './Palette.svelte';
  import { Palette as PaletteState } from './paletteState.svelte';
  import { ui } from './ui.svelte';

  let text = $state('');
  let inputEl = $state<HTMLInputElement>();

  const targets = $derived(session.activities.map((a) => ({ id: a.id, title: a.title, briefing: (session.lessons[a.id] ?? []).length > 0 })));
  const palette = new PaletteState(() => text, () => targets);
  const HELP = '/hub · /dashboard · /settings · /mission:<type> · /briefing:<type> · or just a type name. “/go to …” works too.';

  function run(line: string) {
    const c = parseCommand(line, targets);
    ui.note = '';
    if (c.kind === 'go') location.hash = c.hash;
    else if (c.kind === 'help') ui.note = HELP;
    else if (line.trim()) ui.note = `cannot read “${c.text}”. ${HELP}`;
    text = '';
  }

  function onKey(e: KeyboardEvent) {
    if (palette.handle(e, { fill: (s) => (text = s), run, clear: () => (text = '') })) return;
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      run(text);
    }
  }

  function onGlobalKey(e: KeyboardEvent) {
    const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if ((e.key === '/' || e.key === '／') && !typing && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      text = '/';
      inputEl?.focus();
    }
  }
</script>

<svelte:window onkeydown={onGlobalKey} />

<form class="cmd" onsubmit={(e) => e.preventDefault()}>
  {#if ui.note}<p class="note" role="status">{ui.note}</p>{/if}
  <Palette {palette} {text} onpick={run} />
  <label class="line">
    <span class="p" aria-hidden="true">›</span>
    <input
      bind:this={inputEl} bind:value={text} onkeydown={onKey} type="text" lang="en" autocomplete="off" autocapitalize="off" spellcheck="false"
      aria-label="Command line" placeholder="type / for commands" data-testid="command" role="combobox" aria-expanded={palette.open} aria-controls="palette"
    />
    <span class="hint" aria-hidden="true">{targets.map((t) => t.id).join(' · ')}</span>
  </label>
</form>

<style>
  .cmd { position: relative; grid-column: 2; grid-row: 2; border-top: 1px solid var(--line); padding: 8px 28px calc(10px + env(safe-area-inset-bottom, 0px)); background: var(--bg); }
  .line { display: flex; align-items: baseline; gap: 10px; }
  .p { color: var(--acc); }
  input { flex: 1; min-width: 0; border: 0; font-size: 14px; padding: 2px 0; caret-color: var(--acc); }
  input:focus-visible { outline: none; }
  .hint { color: var(--faint); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 40%; }
  .note { margin: 0 0 6px; color: var(--b1); font-size: 12px; }
  .cmd :global(.palette) { left: 0; right: 0; }
  @media (max-width: 760px) { .cmd { grid-column: 1; grid-row: 3; padding: 8px 14px calc(10px + env(safe-area-inset-bottom, 0px)); } .hint { display: none; } }
</style>
