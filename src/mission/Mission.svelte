<script lang="ts">
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { session } from '../app/session.svelte';
  import type { Card } from '../core/activity';
  import { showFurigana } from '../core/furigana';
  import { commonPrefixLength } from '../core/japanese';
  import { MissionEngine, type AnswerResult } from '../core/mission';
  import Burst from '../ui/Burst.svelte';
  import CardMeter from '../ui/CardMeter.svelte';
  import Cue from '../ui/Cue.svelte';
  import { advanceDelayMs, burstCount, comboLabel, meterPercent, shimmerSeconds, stopHoldMs } from '../ui/feedback';
  import { FONTS, pickFont } from '../ui/fonts';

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
  let anim = $state<'' | 'hit' | 'stop' | 'out' | 'in'>('');
  let combo = $state<string | null>(null);
  let burst = $state<{ key: number; n: number; streak: number } | null>(null);
  let brk = $state(false);
  let audioUrl = $state<string | null>(null);
  /** Whether this card's prompt shows furigana; decided when the card is drawn and held until the next one. */
  let showRuby = $state(true);
  let inputEl = $state<HTMLInputElement>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let advancing = false;
  let burstKey = 0;

  const font = $derived(fontIdx === null ? null : FONTS[fontIdx]!);
  const label = $derived(!result ? 'Check answer' : locked ? 'Look closely' : 'Next card');
  const requires = $derived(deck?.items.find((i) => i.id === result?.card.itemId)?.requires);

  function draw(animateIn: boolean) {
    const c = engine!.next();
    if (!c) {
      empty = true;
      return;
    }
    card = c;
    showRuby = showFurigana(session.settings.furigana, engine!.progress.cards[c.id]);
    result = null;
    phase = 'idle';
    input = '';
    locked = false;
    advancing = false;
    combo = null;
    burst = null;
    audioUrl = null;
    fontIdx = session.settings.fonts ? pickFont(fontIdx, Math.random) : null;
    anim = animateIn && !RM ? 'in' : '';
    tick().then(() => inputEl?.focus({ preventScroll: true }));
  }

  function submit() {
    if (!engine || !card) return;
    if (result) return advance();
    if (!input.trim()) return;
    const r = engine.answer(input);
    wrote = input.trim();
    result = r;
    stats = engine.stats;
    phase = r.ok ? 'ok' : 'no';
    void session.commit(structuredClone(engine.progress));
    const audio = card.reveal?.audio;
    if (audio) {
      const shown = card;
      void session.mediaUrl(audio.source, audio.id).then((u) => {
        if (card === shown) audioUrl = u;
      });
    }
    clearTimeout(timer);
    if (r.ok) {
      combo = comboLabel(r.streak);
      if (!RM) {
        anim = 'hit';
        burst = { key: ++burstKey, n: burstCount(r.streak), streak: r.streak };
      }
      // A fill-in card shows its sentence after the answer: it waits for Next instead of moving on by itself.
      if (!card.reveal) timer = setTimeout(advance, advanceDelayMs(r.streak));
    } else {
      holdMs = stopHoldMs(r.prevStreak);
      locked = true;
      if (!RM) anim = 'stop';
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
      timer = setTimeout(() => draw(true), Math.max(120, shimmerSeconds(stats.streak) * 600));
    } else {
      draw(false);
    }
  }

  function onKey(e: KeyboardEvent) {
    // Enter while an IME is composing confirms the conversion; it must not submit.
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      submit();
    }
  }

  onMount(() => draw(false));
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
      class="card" class:ok={phase === 'ok'} class:no={phase === 'no'}
      class:hit={anim === 'hit'} class:stop={anim === 'stop'} class:out={anim === 'out'} class:in={anim === 'in'}
      data-testid="card" data-state={phase} style:--sp={shimmerSeconds(stats.streak) + 's'}
    >
      <CardMeter percent={meterPercent(stats.streak)} hot={stats.streak >= 5} broken={brk} />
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
      <div class="askrow">
        {#if card.cue}<Cue id={card.cue} size={24} />{/if}
        <div class="ask" data-testid="ask">{card.ask}</div>
      </div>
      {#if combo}<span class="cmb" style:font-size={0.9 + Math.min(stats.streak, 10) * 0.07 + 'rem'}>{combo}</span>{/if}
      {#if burst}{#key burst.key}<Burst n={burst.n} streak={burst.streak} />{/key}{/if}
    </div>
    <div class="answerrow">
      {#if !card.gap}
        <input
          bind:this={inputEl} bind:value={input} onkeydown={onKey} readonly={!!result}
          type="text" lang="ja" data-testid="answer" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="Answer in hiragana"
        />
      {/if}
      <button class="btn go" data-testid="check" aria-label={label} disabled={locked} onmousedown={(e) => e.preventDefault()} onclick={submit}><span aria-hidden="true">→</span></button>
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
        {/if}
        <div class="sub">{result.why}</div>
        {#if !result.ok}
          {#if !RM}<div class="hold"><i style:--hd={holdMs + 'ms'}></i></div>{/if}
          <div class="fnt">
            {result.prevStreak >= 3 ? `Streak of ${result.prevStreak} stopped. ` : ''}Look at the change before moving on.
            {#if (session.lessons[activityId] ?? []).length > 0}<a class="link" href={`#/briefing/${activityId}`} onclick={() => (session.briefingTarget = requires ?? null)}>Review in the briefing</a>{/if}
          </div>
        {/if}
      {/if}
    </div>
  {/if}
{/if}

<style>
  .bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
  .card { position: relative; background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 40px 20px 28px; text-align: center; margin: 14px 0; }
  .card.ok { box-shadow: 0 0 18px rgba(95, 212, 154, .22); }
  .card.no { box-shadow: 0 0 18px rgba(255, 74, 74, .22); }
  .big { font: 500 3.2rem/1.2 var(--serif); letter-spacing: .04em; }
  rt { font: 500 .36em system-ui, "Hiragino Sans", sans-serif; color: var(--acc); letter-spacing: .06em; }
  .askrow { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 14px; }
  .ask { font-weight: 600; text-align: left; }
  .setup { margin: 0 0 4px; text-align: center; }
  /* One shared size keeps the button an exact square the height of the answer box. */
  .answerrow { --ctl: 3.25rem; display: flex; align-items: center; gap: 8px; }
  .go { flex: none; width: var(--ctl); height: var(--ctl); padding: 0; font-size: 1.6rem; line-height: 1; }
  input { flex: 1; min-width: 0; box-sizing: border-box; height: var(--ctl); background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 11px 12px; font-size: 1.4rem; text-align: center; }
  .fb { min-height: 112px; margin-top: 14px; text-align: center; }
  .res { font-weight: 600; }
  .good { color: var(--ok); }
  .badc { color: var(--bad); }
  .swap { font: 1.6rem var(--serif); margin: 6px 0; }
  .big.sentence { font-size: 1.6rem; letter-spacing: .02em; line-height: 1.9; }
  .gap { display: inline-block; vertical-align: baseline; margin: 0 .15em; height: auto; padding: 0 .2em; border: 0; border-bottom: 2px solid var(--acc); border-radius: 0; background: transparent; font: inherit; text-align: center; }
  .gap:focus-visible { outline: none; border-bottom-width: 3px; background: rgba(255, 142, 126, .08); }
  .gap::placeholder { color: var(--mut); font-size: .6em; }
  .reveal { margin: 8px 0; }
  .rvtext { font: 1.4rem/2 var(--serif); }
  .swap s { color: var(--mut); text-decoration-thickness: 2px; }
  .swap b { color: var(--acc); font-weight: 700; }
  .hold { height: 3px; background: var(--line); border-radius: 3px; overflow: hidden; margin: 10px auto 0; max-width: 220px; }
  .hold i { display: block; height: 100%; background: var(--bad); width: 100%; }
  .link { color: var(--acc); text-decoration: underline; margin-left: 4px; }
  .cmb { position: absolute; left: 50%; top: 6px; transform: translateX(-50%); font-weight: 700; color: #ffd166; letter-spacing: .04em; white-space: nowrap; pointer-events: none; }

  @media (prefers-reduced-motion: no-preference) {
    .card { transition: border-color .2s; }
    .cmb { animation: cmb 1s ease-out forwards; }
    @keyframes cmb {
      from { opacity: 0; transform: translate(-50%, 10px) scale(.7); }
      20% { opacity: 1; transform: translate(-50%, 0) scale(1.15); }
      to { opacity: 0; transform: translate(-50%, -28px) scale(1); }
    }
    .card.hit { animation: hit .35s ease-out; }
    @keyframes hit {
      0% { transform: scale(1); }
      35% { transform: scale(1.04); box-shadow: 0 0 28px 4px rgba(95, 212, 154, .4); }
      100% { transform: scale(1); box-shadow: none; }
    }
    .card.hit::after {
      content: ''; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
      background: linear-gradient(100deg, transparent 35%, rgba(255, 200, 150, .35) 50%, transparent 65%) 150% 0 / 250% 100% no-repeat;
      animation: shine var(--sp, .5s) cubic-bezier(.5, 0, 1, .5) forwards;
    }
    @keyframes shine { to { background-position: -150% 0; } }
    .card.out { animation: out calc(var(--sp, .3s) * .6) cubic-bezier(.6, 0, 1, .6) forwards; }
    @keyframes out { to { transform: translateX(60px); opacity: 0; } }
    .card.in { animation: in var(--sp, .3s) cubic-bezier(0, .6, .4, 1); }
    @keyframes in { from { transform: translateX(-60px); opacity: 0; } }
    .card.stop { animation: stop .5s linear forwards; }
    @keyframes stop {
      0% { transform: translateX(0); } 8% { transform: translateX(16px); } 18% { transform: translateX(-12px); }
      30% { transform: translateX(7px); } 42% { transform: translateX(-3px); }
      55%, 100% { transform: translateX(0); filter: saturate(.35) brightness(.85); }
    }
    .hold i { animation: hold var(--hd, 2s) linear forwards; }
    @keyframes hold { to { width: 0; } }
  }
</style>
