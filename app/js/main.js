/**
 * Starts the app in the page.
 *
 * @module app/main
 */
import { createApp } from './app.js';
import { h, fill } from './dom.js';

const root = /** @type {HTMLElement} */ (document.getElementById('app'));

createApp(root).start().catch((e) => {
  fill(root, h('main', { class: 'gate', 'data-screen': 'error' },
    h('h1', { text: 'CapitalOS' }),
    h('h2', { text: 'Not Started' }),
    h('p', { role: 'alert', text: `The app could not start in this browser: ${e instanceof Error ? e.message : String(e)}` }),
    h('p', { text: 'Private browsing blocks the storage the offline copy needs.' })));
});
