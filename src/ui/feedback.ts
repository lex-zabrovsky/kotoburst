/** Feedback timing curves. Pure functions of the streak; the UI maps them to animation. */

/** How long a correct card lingers before the next one slides in. */
export const advanceDelayMs = (streak: number): number => Math.max(500, 1200 - streak * 100);

/** Forced "look closely" pause after a mistake; longer when a bigger streak was lost. */
export const stopHoldMs = (prevStreak: number): number => Math.min(2600, 1800 + Math.min(prevStreak, 8) * 100);

export const meterPercent = (streak: number): number => Math.min(streak, 10) * 10;

export const shimmerSeconds = (streak: number): number => Math.max(0.22, 0.6 - streak * 0.04);
