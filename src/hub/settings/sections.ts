import type { Component } from 'svelte';
import Credits from './Credits.svelte';
import Display from './Display.svelte';
import SessionInfo from './SessionInfo.svelte';
import Content from './Content.svelte';

export interface SettingsSection {
  id: string;
  title: string;
  component: Component;
}

/** App-level settings. Adding a section (theme, account, backup…) means adding one entry here. */
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { id: 'display', title: 'Display', component: Display },
  { id: 'session', title: 'Session', component: SessionInfo },
  { id: 'content', title: 'Content', component: Content },
  { id: 'credits', title: 'Credits', component: Credits },
];
