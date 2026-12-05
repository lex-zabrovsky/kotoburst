import type { Component } from 'svelte';
import Display from './Display.svelte';
import SessionInfo from './SessionInfo.svelte';

export interface SettingsSection {
  id: string;
  title: string;
  component: Component;
}

/** App-level settings. Adding a section (theme, account, backup…) means adding one entry here. */
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'display', title: 'Display', component: Display },
  { id: 'session', title: 'Session', component: SessionInfo },
];
