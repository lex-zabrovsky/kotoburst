<script lang="ts">
  /**
   * Combo meter drawn as a line around the card edge. Two mirrored halves both start at the
   * bottom-centre and climb their own side to the top-centre, so they meet there when `percent`
   * reaches 100 (a streak of 10). Place inside a `position: relative` card; the card's size is
   * measured so the path follows its rounded corners.
   */
  let { percent, hot, broken }: { percent: number; hot: boolean; broken: boolean } = $props();

  const RADIUS = 14;
  let w = $state(0);
  let h = $state(0);

  /** A mistake lights the whole line red for a moment, even though the streak (percent) is already 0. */
  const shown = $derived(broken ? 100 : percent);
  const lit = $derived(shown / 2);
  const dash = $derived(`${lit} ${50 - lit}`);
  const gid = `meter-${Math.random().toString(36).slice(2, 8)}`;

  const r = $derived(Math.max(0, Math.min(RADIUS, w / 2, h / 2)));
  const right = $derived(
    `M ${w / 2} ${h} L ${w - r} ${h} A ${r} ${r} 0 0 0 ${w} ${h - r} L ${w} ${r} A ${r} ${r} 0 0 0 ${w - r} 0 L ${w / 2} 0`,
  );
  const left = $derived(
    `M ${w / 2} ${h} L ${r} ${h} A ${r} ${r} 0 0 1 0 ${h - r} L 0 ${r} A ${r} ${r} 0 0 1 ${r} 0 L ${w / 2} 0`,
  );
</script>

<div
  class="meter" class:hot class:broken bind:clientWidth={w} bind:clientHeight={h}
  data-testid="card-meter" data-percent={percent} data-broken={broken} aria-hidden="true"
>
  {#if w > 0 && h > 0}
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <defs>
        <linearGradient id={gid} gradientUnits="userSpaceOnUse" x1="0" y1={h} x2="0" y2="0">
          <stop offset="0" stop-color="#ff8e7e" />
          <stop offset=".35" stop-color="#ffd166" />
          <stop offset=".65" stop-color="#5fd49a" />
          <stop offset="1" stop-color="#6cc4ff" />
        </linearGradient>
      </defs>
      {#each [['right', right], ['left', left]] as [half, d] (half)}
        <path
          data-half={half} {d} pathLength="50" fill="none"
          stroke={broken ? '#ff4a4a' : `url(#${gid})`} stroke-width="3" stroke-linecap="butt"
          stroke-dasharray={dash} opacity={shown === 0 ? 0 : 1}
        />
      {/each}
    </svg>
  {/if}
</div>

<style>
  .meter { position: absolute; inset: 0; pointer-events: none; }
  svg { display: block; overflow: visible; }
  .meter.broken path { transition: none; }
  .meter.hot path { filter: drop-shadow(0 0 6px #ff8e7e); }

  @media (prefers-reduced-motion: no-preference) {
    path { transition: stroke-dasharray .35s ease-out, opacity .2s; }
    .meter.hot path { animation: glow 1.4s ease-in-out infinite; }
    @keyframes glow {
      50% { filter: drop-shadow(0 0 12px #ffd166); }
    }
  }
</style>
