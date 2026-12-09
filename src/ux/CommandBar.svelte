<script lang="ts">
  import { session } from '../app/session.svelte';
  import { parseCommand } from './commands';
  import { ui } from './ui.svelte';

  let text = $state('');
  let inputEl = $state<HTMLInputElement>();

  const targets = $derived(session.activities.map((a) => ({ id: a.id, title: a.title })));
  const HELP = 'run <activity> · brief <activity> · hub · settings · help — or just an activity name';
  const hint = $derived(
    text.trim() === ''
      ? `try: ${targets.map((t) => t.id).join(' · ')}`
      : (() => {
          const c = parseCommand(text, targets);
          return c.kind === 'go' ? `↵  ${c.hash}` : c.kind === 'settings' ? '↵  settings' : c.kind === 'help' ? '↵  help' : 'unknown, ? for help';
        })(),
  );

  function submit() {
    const c = parseCommand(text, targets);
    ui.note = '';
    if (c.kind === 'go') location.hash = c.hash;
    else if (c.kind === 'settings') {
      location.hash = '#/';
      ui.settings = !ui.settings;
    } else if (c.kind === 'help') ui.note = HELP;
    else if (text.trim()) ui.note = `cannot read “${c.text}”. ${HELP}`;
    text = '';
  }

  function onGlobalKey(e: KeyboardEvent) {
    const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      inputEl?.focus();
    }
  }
</script>

<svelte:window onkeydown={onGlobalKey} />

<form class="cmd" onsubmit={(e) => { e.preventDefault(); submit(); }}>
  {#if ui.note}<p class="note" role="status">{ui.note}</p>{/if}
  <label class="line">
    <span class="p" aria-hidden="true">›</span>
    <input
      bind:this={inputEl} bind:value={text} type="text" lang="en" autocomplete="off" autocapitalize="off" spellcheck="false"
      aria-label="Command line" placeholder="type a command, or press / from anywhere" data-testid="command"
    />
    <span class="hint" aria-hidden="true">{hint}</span>
  </label>
</form>

<style>
  .cmd { grid-column: 2; grid-row: 2; border-top: 1px solid var(--line); padding: 8px 28px calc(10px + env(safe-area-inset-bottom, 0px)); background: var(--bg); }
  .line { display: flex; align-items: baseline; gap: 10px; }
  .p { color: var(--acc); }
  input { flex: 1; min-width: 0; border: 0; font-size: 14px; padding: 2px 0; caret-color: var(--acc); }
  input:focus-visible { outline: none; }
  .hint { color: var(--dim); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 45%; }
  .note { margin: 0 0 6px; color: var(--b1); font-size: 12px; }
  @media (max-width: 760px) { .cmd { grid-column: 1; grid-row: 3; padding: 8px 14px calc(10px + env(safe-area-inset-bottom, 0px)); } .hint { display: none; } }
</style>
