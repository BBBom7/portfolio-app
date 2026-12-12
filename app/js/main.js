/**
 * Starts the app in the page.
 *
 * @module app/main
 */
import { createApp } from './app.js';
import { h, fill } from './dom.js';
import { wordmark } from './views/brand.js';

/**
 * Whether another page is showing this one inside a frame. GitHub Pages cannot send the header that forbids
 * framing, and a policy in the page cannot either, so the app refuses for itself.
 * @returns {boolean}
 */
function framed() {
  try { return window.top !== window.self; } catch { return true; }
}

if (framed()) {
  // Show nothing and start nothing: no screen, no worker, no storage.
  document.documentElement.replaceChildren();
} else {
  const root = /** @type {HTMLElement} */ (document.getElementById('app'));
  createApp(root).start().catch((e) => {
    fill(root, h('main', { class: 'gate', 'data-screen': 'error' },
      wordmark(),
      h('h2', { text: 'Not Started' }),
      h('p', { role: 'alert', text: `The app could not start in this browser: ${e instanceof Error ? e.message : String(e)}` }),
      h('p', { text: 'Private browsing blocks the storage the offline copy needs.' })));
  });
}
