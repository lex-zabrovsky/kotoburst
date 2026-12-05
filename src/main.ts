import { mount } from 'svelte';
import App from './App.svelte';
import './ui/theme.css';
import './ui/fonts.css';

mount(App, { target: document.getElementById('app')! });
