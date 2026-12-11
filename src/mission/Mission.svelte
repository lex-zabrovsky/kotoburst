<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { session } from '../app/session.svelte';
  import type { Card } from '../core/activity';
  import { showFurigana } from '../core/furigana';
  import { formatInterval } from '../core/format';
  import { commonPrefixLength, normalizeAnswer } from '../core/japanese';
  import { MissionEngine, type AnswerResult } from '../core/mission';
  import { INTERVALS_MIN } from '../core/scheduler';
  import type { CardRecord } from '../core/types';
  import CardMeter from '../ui/CardMeter.svelte';
  import { cueColor, cueFor } from '../ui/cues';
  import { advanceDelayMs, meterPercent, shimmerSeconds, stopHoldMs } from '../ui/feedback';
  import { FONTS, pickFont } from '../ui/fonts';
  import { parseCommand } from '../ux/commands';
  import Palette from '../ux/Palette.svelte';
  import { Palette as PaletteState } from '../ux/paletteState.svelte';
  import { candidates, entropyBits, type Candidate } from '../ux/trace';
  import { ui } from '../ux/ui.svelte';

  let { activityId }: { activityId: string } = $props();

  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const id = untrack(() => activityId);
  const activity = session.activity(id);
  const deck = session.decks[id];
  const engine =
    activity && deck
      ? new MissionEngine({
          activity, deck, sourceId: session.sourceId,
          settings: $state.snapshot(session.settings),
          progress: $state.snapshot(session.progress),
          now: Date.now, rng: Math.random,
        })
      : null;

  interface LogLine { n: number; from: string; wrote: string; to: string; ok: boolean; b0: number | null; b1: number; ms: number | null }

  let empty = $state(false);
  let card = $state<Card | null>(null);
  let result = $state<AnswerResult | null>(null);
  let wrote = $state('');
  let stats = $state({ n: 0, ok: 0, streak: 0, best: 0 });
  let fontIdx = $state<number | null>(null);
  let input = $state('');
  let locked = $state(false);
  let holdMs = $state(0);
  let phase = $state<'idle' | 'ok' | 'no'>('idle');
  let anim = $state<'' | 'out' | 'in'>('');
  let brk = $state(false);
  let audioUrl = $state<string | null>(null);
  /** Whether this card's prompt shows furigana; decided when the card is drawn and held until the next one. */
  let showRuby = $state(true);
  let inputEl = $state<HTMLInputElement>();
  let note = $state('');
  /** The distribution this card was drawn from, the record it had when drawn, and what the answer did to it. */
  let dist = $state<Candidate[]>([]);
  let before = $state<CardRecord | undefined>(undefined);
  let commitMs = $state<number | null>(null);
  let log = $state<LogLine[]>([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let advancing = false;
  let prevId: string | null = null;

  const targets = $derived(session.activities.map((a) => ({ id: a.id, title: a.title, briefing: (session.lessons[a.id] ?? []).length > 0 })));
  const palette = new PaletteState(() => input, () => targets);
  const HELP = '/hub · /dashboard · /settings · /mission:<type> · /briefing:<type>';
  const font = $derived(fontIdx === null ? null : FONTS[fontIdx]!);
  const label = $derived(!result ? 'Check answer' : locked ? 'Look closely' : 'Next card');
  const requires = $derived(deck?.items.find((i) => i.id === result?.card.itemId)?.requires);
  const cue = $derived(cueFor(card?.cue));
  const rec = $derived(result ? result.record : before);
  const hBits = $derived(entropyBits(dist));
  const sampledAt = $derived(dist.findIndex((c) => c.card.id === card?.id));
  const typedNorm = $derived(normalizeAnswer(wrote));
  const aligned = $derived(result ? [...result.expected].filter((ch, i) => typedNorm[i] === ch).length : 0);
  const pct = (p: number) => (p >= 0.995 ? '100' : (p * 100).toFixed(p < 0.1 ? 1 : 0));
  const boxVar = (b: number | null | undefined) => (b === null || b === undefined ? 'var(--faint)' : `var(--b${b})`);

  function draw() {
    const c = engine!.next();
    if (!c) {
      empty = true;
      return;
    }
    card = c;
    dist = candidates({
      activity: activity!, deck: deck!, sourceId: session.sourceId, settings: $state.snapshot(session.settings),
      progress: engine!.progress, nowMin: Math.floor(Date.now() / 60_000), prevId,
    });
    before = engine!.progress.cards[c.id] ? { ...engine!.progress.cards[c.id]! } : undefined;
    prevId = c.id;
    commitMs = null;
    showRuby = showFurigana(session.settings.furigana, engine!.progress.cards[c.id]);
    result = null;
    phase = 'idle';
    input = '';
    locked = false;
    advancing = false;
    audioUrl = null;
    fontIdx = session.settings.fonts ? pickFont(fontIdx, Math.random) : null;
    anim = RM ? '' : 'in';
    tick().then(() => inputEl?.focus({ preventScroll: true }));
  }

  function runCommand(text: string) {
    const c = parseCommand(text, targets);
    if (c.kind === 'go') location.hash = c.hash;
    else note = c.kind === 'help' ? HELP : `cannot read “${c.text}”. ${HELP}`;
    input = '';
  }

  function submit() {
    if (!engine || !card) return;
    if (result) return advance();
    if (/^\s*[/／]/.test(input)) return runCommand(input);
    if (!input.trim()) return;
    note = '';
    const r = engine.answer(input);
    wrote = input.trim();
    result = r;
    stats = engine.stats;
    phase = r.ok ? 'ok' : 'no';
    const t0 = performance.now();
    void session.commit(structuredClone(engine.progress)).then(() => {
      commitMs = performance.now() - t0;
      const last = log[log.length - 1];
      if (last) last.ms = commitMs;
    });
    log = [...log, { n: stats.n, from: r.from, wrote, to: r.expected, ok: r.ok, b0: before ? before.box : null, b1: r.record.box, ms: null }].slice(-40);
    const audio = card.reveal?.audio;
    if (audio) {
      const shown = card;
      void session.mediaUrl(audio.source, audio.id).then((u) => {
        if (card === shown) audioUrl = u;
      });
    }
    clearTimeout(timer);
    if (r.ok) {
      // A fill-in card shows its sentence after the answer: it waits for Next instead of moving on by itself.
      if (!card.reveal) timer = setTimeout(advance, advanceDelayMs(r.streak));
    } else {
      holdMs = stopHoldMs(r.prevStreak);
      locked = true;
      brk = true;
      setTimeout(() => (brk = false), 400);
      timer = setTimeout(() => (locked = false), holdMs);
    }
  }

  function advance() {
    if (advancing || locked || !result) return;
    advancing = true;
    clearTimeout(timer);
    if (phase === 'ok' && !RM) {
      anim = 'out';
      timer = setTimeout(draw, Math.max(120, shimmerSeconds(stats.streak) * 600));
    } else {
      draw();
    }
  }

  function onKey(e: KeyboardEvent) {
    if (palette.handle(e, { fill: (s) => (input = s), run: runCommand, clear: () => (input = '') })) return;
    // Enter while an IME is composing confirms the conversion; it must not submit.
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit();
    }
  }

  onMount(draw);
  onDestroy(() => clearTimeout(timer));
</script>

{#if !activity || !engine}
  <p class="sub">Unknown activity. <a href="#/">Back to hub</a></p>
{:else if empty}
  <div class="panel" data-testid="mission-empty">
    <p>Nothing to practise yet.</p>
    {#if activity.lockedText}
      <p class="sub">{activity.lockedText({ deckEmpty: (deck?.items.length ?? 0) === 0 })}</p>
      <p class="row"><a class="btn ghost" href="#/">Hub</a></p>
    {:else}
      <p class="sub">Missions draw from topics you have reviewed. Review any of: {session.sectionTitles(id, session.status(activity).lockedBy).join(' · ')}</p>
      <p class="row"><a class="btn" href={`#/briefing/${id}`}>Open the briefing</a> <a class="btn ghost" href="#/">Hub</a></p>
    {/if}
  </div>
{:else}
  <div class="decode">
    <section class="lane">
      <header class="bar">
        <a class="btn ghost" href="#/">← Hub</a>
        <span class="fnt" data-testid="stats">
          {stats.ok} of {stats.n} correct · streak <b data-testid="streak">{stats.streak}</b> · best {stats.best}
        </span>
      </header>
      <p class="setup fnt" data-testid="setup-line">
        {activity.setupSummary(session.settings)}
        {#if (session.lessons[id] ?? []).length > 0}<a class="link" href={`#/briefing/${id}`}>Change in briefing</a>{/if}
      </p>

      {#if card}
        <div
          class="stage" class:out={anim === 'out'} class:in={anim === 'in'} class:miss={phase === 'no'}
          data-testid="card" data-state={phase} style:--sp={shimmerSeconds(stats.streak) + 's'} style:--t={cueColor(card.cue)}
        >
          <CardMeter percent={meterPercent(stats.streak)} hot={stats.streak >= 5} broken={brk} />
          <p class="who">
            <span>{activity.title}</span><span>item {card.itemId}</span>
            {#if cue}<span class="tag">{cue.label}</span>{/if}
          </p>
          <div class="big" class:sentence={!!card.gap} data-testid="prompt" style:font-family={font ? `'${font.family}', ${font.generic}` : null}>
            {#if card.gap}
              {card.gap.before}<input
                bind:this={inputEl} bind:value={input} onkeydown={onKey} readonly={!!result}
                class="gap" data-testid="gap-input" type="text" lang="ja" autocomplete="off" autocapitalize="off" spellcheck="false"
                placeholder={card.gap.hint} aria-label={`Fill in the gap: ${card.gap.hint}`} style:width={`${Math.max(card.gap.hint.length * 0.35, card.to.length) + 1.2}em`}
              />{card.gap.after}
            {:else if card.ruby}
              <ruby>{card.ruby.base}{#if showRuby}<rt>{card.ruby.reading}</rt>{/if}</ruby>
            {:else}{card.from}{/if}
          </div>
          <div class="sub">{card.sub}</div>
          <div class="ask" data-testid="ask">{card.ask}</div>
        </div>

        <div class="fb" data-testid="feedback" aria-live="polite">
          {#if result}
            {@const i = commonPrefixLength(result.from, result.expected)}
            <div class="res" class:good={result.ok} class:badc={!result.ok}>
              {result.ok ? 'Correct' : `Not quite. You wrote ${wrote}`}
            </div>
            {#if result.card.reveal}
              {@const rv = result.card.reveal}
              <div class="swap" data-testid="expected">{result.expected}</div>
              <div class="reveal" data-testid="reveal">
                <div class="rvtext" lang="ja">
                  {#if rv.furigana && session.settings.furigana !== 'off'}
                    {#each rv.furigana as seg, n (n)}{#if seg[1]}<ruby>{seg[0]}<rt>{seg[1]}</rt></ruby>{:else}{seg[0]}{/if}{/each}
                  {:else}{rv.text}{/if}
                </div>
                {#if rv.translation}<div class="sub" data-testid="reveal-translation">{rv.translation}</div>{/if}
                {#if audioUrl}
                  <button class="btn ghost" data-testid="play-audio" onmousedown={(e) => e.preventDefault()} onclick={() => new Audio(audioUrl!).play().catch(() => {})}>▶ Play</button>
                {/if}
              </div>
            {:else}
              <div class="swap">{result.from.slice(0, i)}<s>{result.from.slice(i)}</s> {result.expected.slice(0, i)}<b>{result.expected.slice(i)}</b></div>
              <div class="chars" aria-hidden="true">
                {#each [...result.expected] as ch, k (k)}<span class:hit={typedNorm[k] === ch}>{ch}</span>{/each}
                <em>{aligned}/{[...result.expected].length} aligned</em>
              </div>
            {/if}
            <div class="sub">{result.why}</div>
            {#if !result.ok}
              {#if !RM}<div class="hold"><i style:--hd={holdMs + 'ms'}></i></div>{/if}
              <div class="fnt">
                {result.prevStreak >= 3 ? `Streak of ${result.prevStreak} stopped. ` : ''}Look at the change before moving on.
                {#if (session.lessons[activityId] ?? []).length > 0}<a class="link" href={`#/briefing/${activityId}`} onclick={() => (session.briefingTarget = requires ?? null)}>Review in the briefing</a>{/if}
              </div>
            {/if}
          {:else if note}
            <div class="fnt">{note}</div>
          {/if}
        </div>

        <form class="promptline" onsubmit={(e) => { e.preventDefault(); submit(); }}>
          {#if !card.gap}<Palette {palette} text={input} onpick={runCommand} />{/if}
          <span class="p" aria-hidden="true">›</span>
          {#if !card.gap}
            <input
              bind:this={inputEl} bind:value={input} onkeydown={onKey} readonly={!!result}
              type="text" lang="ja" data-testid="answer" autocomplete="off" autocapitalize="off" spellcheck="false"
              placeholder="answer in hiragana  ·  or / for commands"
            />
          {:else}
            <span class="fnt grow">type in the sentence above</span>
          {/if}
          <button type="button" class="btn go" data-testid="check" aria-label={label} disabled={locked} onmousedown={(e) => e.preventDefault()} onclick={submit}><span aria-hidden="true">→</span></button>
        </form>
      {/if}

      {#if log.length > 0}
        <ol class="log" aria-label="This session">
          {#each log.slice().reverse() as l (l.n)}
            <li class:ok={l.ok}>
              <span class="n">{String(l.n).padStart(3, '0')}</span>
              <span class="mk">{l.ok ? '✓' : '✗'}</span>
              <span class="tx">{l.from} → {l.ok ? l.to : `${l.wrote} (${l.to})`}</span>
              <span class="bx"><i style:--c={boxVar(l.b0)}></i>→<i style:--c={boxVar(l.b1)}></i> box {l.b0 ?? '·'}→{l.b1}</span>
              <span class="ms">{l.ms === null ? '' : `${l.ms.toFixed(1)}ms`}</span>
            </li>
          {/each}
        </ol>
      {/if}
    </section>

    {#if card}
      <aside class="trace" aria-label="Scheduler trace">
        <h3 class="lbl">next card · p</h3>
        <div class="mass" role="img" aria-label={`Draw probability over ${dist.length} cards`}>
          {#each dist as c (c.card.id)}
            <i class:me={c.card.id === card.id} style:width={`${c.p * 100}%`} style:--c={boxVar(c.record?.box)}></i>
          {/each}
        </div>
        <div class="axis fnt"><span>0</span><span>{dist.length} cards · H = {hBits.toFixed(2)} bits</span><span>1</span></div>
        <ol class="rows">
          {#each dist.slice(0, 7) as c (c.card.id)}
            <li class:me={c.card.id === card.id}>
              <span class="p">{pct(c.p)}%</span>
              <span class="mk">{c.card.id === card.id ? '▸' : ''}</span>
              <span class="lab" lang="ja">{c.card.from}<small>{cueFor(c.card.cue)?.label ?? ''}</small></span>
              <span class="bx"><i style:--c={boxVar(c.record?.box)}></i>{c.record ? `box ${c.record.box}` : 'new'}</span>
            </li>
          {/each}
          {#if sampledAt >= 7}
            <li class="me"><span class="p">{pct(dist[sampledAt]!.p)}%</span><span class="mk">▸</span><span class="lab" lang="ja">{card.from}<small>{cue?.label ?? ''}</small></span><span class="bx">rank {sampledAt + 1}</span></li>
          {/if}
          {#if dist.length > 7}<li class="fnt more">… {dist.length - 7} more</li>{/if}
        </ol>

        <h3 class="lbl">this card</h3>
        <dl class="rec">
          <dt>id</dt><dd class="id">{card.id.split(':').slice(-1)[0]}</dd>
          <dt>box</dt>
          <dd>
            <span class="steps" aria-hidden="true">{#each [0, 1, 2, 3, 4, 5] as b (b)}<i class:on={rec?.box === b} class:was={result && before?.box === b && before.box !== rec?.box} style:--c={`var(--b${b})`}></i>{/each}</span>
            {#if result}{before ? before.box : '·'} → {result.record.box}{:else}{rec ? rec.box : 'new'}{/if}
          </dd>
          <dt>answered</dt><dd>{#if rec}{rec.ok}/{rec.n}{:else}never{/if}</dd>
          <dt>next due</dt><dd>{#if result}{result.ok ? formatInterval(INTERVALS_MIN[result.record.box]!) : 'now'}{:else}–{/if}</dd>
          <dt>written</dt><dd>{commitMs === null ? (result ? '…' : '–') : `${commitMs.toFixed(1)} ms`}</dd>
        </dl>
      </aside>
    {/if}
  </div>
{/if}

<style>
  .decode { display: grid; grid-template-columns: minmax(0, 1fr) 300px; gap: 0 36px; align-items: start; min-height: 100%; }
  @media (max-width: 1100px) { .decode { grid-template-columns: minmax(0, 1fr); } }
  .lane { min-width: 0; display: flex; flex-direction: column; min-height: calc(100dvh - 62px); }
  .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 4px; }
  .bar [data-testid='stats'] b { color: var(--acc); font-weight: 600; }
  .setup { margin: 0 0 12px; }

  .stage { position: relative; padding: 28px 28px 22px; margin: 6px 0 10px; border-left: 2px solid var(--faint); background: var(--panel); }
  .stage[data-state='ok'] { border-left-color: var(--b3); }
  .stage[data-state='no'] { border-left-color: var(--b0); }
  .who { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 0 0 10px; color: var(--dim); font-size: 11px; letter-spacing: .12em; text-transform: uppercase; }
  .tag { color: var(--t, var(--fg)); }
  /* The verb and the instruction wear one colour (the cue's), so the request is read before the line is. */
  .big { font: 500 3.6rem/1.25 var(--serif); letter-spacing: .04em; color: var(--t, var(--acc)); }
  .big.sentence { font-size: 1.7rem; line-height: 1.9; letter-spacing: .02em; }
  rt { font: 500 .34em var(--jp); color: var(--t, var(--mut)); opacity: .85; letter-spacing: .08em; }
  .stage > .sub { margin-top: 2px; }
  .ask { margin-top: 12px; color: var(--t, var(--fg)); font-weight: 600; }
  .ask::before { content: '▸ '; opacity: .7; }

  .fb { min-height: 118px; margin: 6px 0 12px; }
  .res { font-weight: 600; }
  .good { color: var(--ok); }
  .badc { color: var(--bad); }
  .swap { font: 1.5rem var(--serif); margin: 6px 0 2px; }
  .swap s { color: var(--dim); text-decoration-thickness: 1px; }
  .swap b { color: var(--acc); font-weight: 700; text-decoration: underline; text-underline-offset: 5px; text-decoration-thickness: 2px; }
  .chars { display: flex; gap: 2px; align-items: baseline; margin: 2px 0 6px; font: 15px var(--jp); }
  .chars span { padding: 0 4px; border-bottom: 2px solid var(--b0); color: var(--b0); }
  .chars span.hit { border-bottom-color: var(--b3); color: var(--b3); }
  .chars em { margin-left: 10px; font: 11px var(--mono); color: var(--dim); font-style: normal; }
  .reveal { margin: 8px 0; }
  .rvtext { font: 1.35rem/2 var(--serif); }
  .gap { display: inline-block; vertical-align: baseline; margin: 0 .15em; padding: 0 .2em; border: 0; border-bottom: 2px solid var(--acc); background: transparent; font: inherit; text-align: center; }
  .gap::placeholder { color: var(--dim); font-size: .6em; }
  .hold { height: 2px; background: var(--line); overflow: hidden; margin: 8px 0 0; max-width: 240px; }
  .hold i { display: block; height: 100%; background: var(--bad); width: 100%; }

  .promptline { --ctl: 2.9rem; position: sticky; bottom: 0; display: flex; align-items: center; gap: 10px; padding: 10px 0 12px; margin-top: auto; background: var(--bg); border-top: 1px solid var(--line); }
  .promptline .p { color: var(--acc); }
  .promptline input { flex: 1; min-width: 0; height: var(--ctl); font-size: 20px; padding: 6px 2px; caret-color: var(--acc); }
  .promptline .grow { flex: 1; }
  /* One shared size keeps the button an exact square the height of the answer box, and a 44px touch target. */
  .go { flex: none; width: var(--ctl); height: var(--ctl); padding: 0; font-size: 20px; line-height: 1; }

  .log { list-style: none; margin: 14px 0 0; padding: 10px 0 0; border-top: 1px solid var(--line); font-size: 12px; color: var(--dim); }
  .log li { display: grid; grid-template-columns: 3ch 2ch minmax(0, 1fr) auto 7ch; gap: 0 10px; padding: 1px 0; }
  .log li.ok .mk { color: var(--ok); }
  .log li:not(.ok) .mk { color: var(--bad); }
  .log .tx { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--jp); color: var(--mut); }
  .log .ms { text-align: right; color: var(--dim); }
  .bx { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
  .bx i { display: inline-block; width: 8px; height: 8px; background: var(--c); }

  .trace { position: sticky; top: 0; padding-top: 6px; }
  .trace .lbl { margin: 18px 0 6px; }
  .trace .lbl:first-child { margin-top: 0; }
  .mass { display: flex; height: 22px; background: var(--line); overflow: hidden; }
  .mass i { flex: none; height: 100%; background: color-mix(in oklch, var(--c) 60%, transparent); box-shadow: inset -1px 0 var(--bg); }
  .mass i.me { background: var(--c); outline: 2px solid var(--acc); outline-offset: 1px; z-index: 1; }
  .axis { display: flex; justify-content: space-between; margin-top: 3px; font-size: 10.5px; }
  .rows { list-style: none; margin: 10px 0 0; padding: 0; }
  .rows li { display: grid; grid-template-columns: 5ch 1.5ch minmax(0, 1fr) auto; gap: 0 8px; padding: 1px 0; color: var(--mut); }
  .rows li.me { color: var(--acc); }
  .rows .p { text-align: right; }
  .rows .lab { font-family: var(--jp); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .rows small { margin-left: 8px; font: 10.5px var(--mono); color: var(--dim); }
  .rows .more { display: block; padding-left: 5ch; }
  .rec { display: grid; grid-template-columns: auto 1fr; gap: 1px 14px; margin: 0; }
  .rec dt { color: var(--dim); }
  .rec dd { margin: 0; text-align: right; color: var(--acc); }
  .rec .id { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mut); }
  .steps { display: inline-flex; gap: 2px; margin-right: 8px; vertical-align: middle; }
  .steps i { width: 10px; height: 8px; background: var(--c); opacity: .22; }
  .steps i.on { opacity: 1; }
  .steps i.was { opacity: .6; outline: 1px dashed var(--c); outline-offset: 1px; background: transparent; }

  @media (prefers-reduced-motion: no-preference) {
    .stage.in .big, .stage.in .sub, .stage.in .ask { animation: decode var(--sp, .35s) steps(10, end) backwards; }
    .stage.in .sub { animation-delay: .08s; }
    .stage.in .ask { animation-delay: .16s; }
    @keyframes decode { from { clip-path: inset(0 100% 0 0); opacity: .4; } to { clip-path: inset(0 0 0 0); opacity: 1; } }
    .stage.out { animation: out calc(var(--sp, .3s) * .6) ease-in forwards; }
    @keyframes out { to { opacity: 0; transform: translateX(-24px); } }
    .stage.miss { animation: miss .45s steps(2, end); }
    @keyframes miss { 0%, 40% { opacity: .35; } 20%, 60%, 100% { opacity: 1; } }
    .hold i { animation: hold var(--hd, 2s) linear forwards; }
    @keyframes hold { to { width: 0; } }
  }
</style>
