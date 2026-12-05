import type { Component } from 'svelte';
import ConjugationSetup from './conjugation/Setup.svelte';

/** Per-activity UI pieces. Lives in the UI layer because `src/core` cannot hold Svelte components. */
export const ACTIVITY_UI: Record<string, { Setup?: Component }> = {
  conjugation: { Setup: ConjugationSetup },
};
