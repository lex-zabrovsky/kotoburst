<script lang="ts">
  /**
   * Combo meter drawn as a line around the card edge. `percent` (0-100) is how much of the
   * perimeter is lit; a full lap is a streak of 10. Place inside a `position: relative` card.
   */
  let { percent, hot, broken }: { percent: number; hot: boolean; broken: boolean } = $props();

  /** A mistake lights the whole line red for a moment, even though the streak (percent) is already 0. */
  const shown = $derived(broken ? 100 : percent);
  const gid = `meter-${Math.random().toString(36).slice(2, 8)}`;
</script>

<svg class="meter" class:hot class:broken data-testid="card-meter" data-percent={percent} data-broken={broken} aria-hidden="true">
  <defs>
    <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff8e7e" />
      <stop offset=".35" stop-color="#ffd166" />
      <stop offset=".65" stop-color="#5fd49a" />
      <stop offset="1" stop-color="#6cc4ff" />
    </linearGradient>
  </defs>
  <rect
    x="0" y="0" width="100%" height="100%" rx="14" ry="14" pathLength="100" fill="none"
    stroke={broken ? '#ff4a4a' : `url(#${gid})`} stroke-width="3" stroke-linecap="butt"
    stroke-dasharray={`${shown} ${100 - shown}`} opacity={shown === 0 ? 0 : 1}
  />
</svg>

<style>
  .meter { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
  .meter.broken rect { transition: none; }
  .meter.hot rect { filter: drop-shadow(0 0 6px #ff8e7e); }

  @media (prefers-reduced-motion: no-preference) {
    rect { transition: stroke-dasharray .35s ease-out, opacity .2s; }
    .meter.hot rect { animation: glow 1.4s ease-in-out infinite; }
    @keyframes glow {
      50% { filter: drop-shadow(0 0 12px #ffd166); }
    }
  }
</style>
