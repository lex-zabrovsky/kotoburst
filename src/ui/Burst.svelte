<script lang="ts">
  import { untrack } from 'svelte';

  let { n, streak }: { n: number; streak: number } = $props();

  const COLORS = ['#ff8e7e', '#ffd166', '#5fd49a', '#6cc4ff', '#c792ff', '#ffffff'];
  // One burst per mount: the parent re-creates this component for each answer.
  const gems = untrack(() =>
    Array.from({ length: n }, (_, i) => {
      const a = Math.random() * Math.PI * 2;
      const r = 60 + Math.random() * (90 + streak * 12);
      return [
        `--dx:${Math.cos(a) * r}px`, `--dy:${Math.sin(a) * r}px`, `--c:${COLORS[i % COLORS.length]}`,
        `--r:${Math.round(Math.random() * 360)}deg`, `--s:${5 + Math.random() * 7}px`,
        `animation-duration:${0.5 + Math.random() * 0.4}s`,
      ].join(';');
    }),
  );
</script>

{#each gems as g, i (i)}<i class="gem" style={g}></i>{/each}

<style>
  .gem {
    position: absolute; left: 50%; top: 45%; width: var(--s); height: var(--s); background: var(--c);
    clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%); pointer-events: none;
    animation: gem .8s cubic-bezier(.1, .7, .3, 1) forwards;
  }
  @keyframes gem {
    from { transform: translate(-50%, -50%) scale(.4); opacity: 1; }
    to { transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) scale(1.2) rotate(var(--r)); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) { .gem { display: none; } }
</style>
