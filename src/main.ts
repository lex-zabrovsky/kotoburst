import { mount } from 'svelte';
import App from './App.svelte';
import { registerWhenLoaded } from './app/pwa';
import './ui/theme.css';
import './ui/fonts.css';

mount(App, { target: document.getElementById('app')! });

// Production build only: a worker caching assets under `npm run dev` would break hot reload and the e2e suite.
if (import.meta.env.PROD) registerWhenLoaded(navigator, `${import.meta.env.BASE_URL}sw.js`);
