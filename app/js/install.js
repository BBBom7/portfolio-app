/**
 * Registers the service worker, reloads once when a new version takes over, and shows the iPhone steps for
 * adding the app to the Home Screen: once on its own, and again on request.
 *
 * @module app/install
 */
import { h } from './dom.js';

const SEEN = 'capitalos-install-steps-seen';
const RELOADED = 'capitalos-reloaded-at';

/**
 * Whether the steps open on their own: on an iPhone or iPad, in Safari, the first time only.
 * @param {{ ios: boolean, standalone: boolean, seen: boolean }} env
 */
export const opensItself = ({ ios, standalone, seen }) => ios && !standalone && !seen;

/**
 * Whether the page reloads when a new version of the worker takes over. The app is served from the worker's
 * own cache, so a release reaches the screen by one reload. Never on a first visit (`had`: a worker already
 * served this page), never while the app is busy (the unlock prompt is showing, a purchase is waiting to sync,
 * something is being typed), and never twice in a minute. A skipped reload costs nothing: the next opening
 * shows the new version.
 * @param {{ had: boolean, busy: boolean, lastAt: number, now: number }} state
 */
export const reloadsForNewVersion = ({ had, busy, lastAt, now }) => had && !busy && !(now - lastAt < 60e3);

/** @param {() => boolean} isBusy */
function watchForNewVersion(isBusy) {
  const sw = navigator.serviceWorker, had = Boolean(sw.controller);
  sw.register('sw.js').catch(() => {});
  sw.addEventListener('controllerchange', () => {
    const typing = [...document.querySelectorAll('input, textarea')].some((i) => /** @type {HTMLInputElement} */ (i).value.trim() !== '');
    let lastAt = 0;
    try { lastAt = Number(sessionStorage.getItem(RELOADED)) || 0; } catch { /* no session storage */ }
    if (!reloadsForNewVersion({ had, busy: isBusy() || typing, lastAt, now: Date.now() })) return;
    try { sessionStorage.setItem(RELOADED, String(Date.now())); } catch { /* no session storage */ }
    location.reload();
  });
}

/**
 * @param {object} o
 * @param {() => boolean} o.isBusy  true while a reload would interrupt: locked, or a purchase waiting to sync
 * @param {HTMLElement} o.host      where the steps are shown
 * @returns {{ show: () => void, standalone: boolean, ios: boolean }}
 */
export function mountInstall({ isBusy, host }) {
  if ('serviceWorker' in navigator) watchForNewVersion(isBusy);
  const standalone = matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  /** @type {HTMLElement | null} */
  let box = null;

  const seen = () => { try { return localStorage.getItem(SEEN) === '1'; } catch { return true; } };
  const close = () => {
    try { localStorage.setItem(SEEN, '1'); } catch { /* private mode */ }
    box?.remove();
    box = null;
  };

  /** @param {boolean} asked */
  function show(asked) {
    box?.remove();
    const closeButton = h('button', { type: 'button', class: 'plain', onclick: close, text: 'Close' });
    box = h('aside', { class: 'install', role: asked ? 'dialog' : 'status', 'aria-labelledby': 'install-title' },
      h('h2', { id: 'install-title', text: 'Add to Home Screen' }),
      h('ol', null,
        h('li', { text: 'Tap the Share button in Safari.' }),
        h('li', { text: 'Choose Add to Home Screen, then Add.' }),
        h('li', { text: 'Open CapitalOS from the Home Screen and set it up there.' })),
      h('p', { text: 'The Home Screen app keeps its own offline copy, apart from Safari, and notifications arrive only there.' }),
      closeButton);
    host.append(box);
    if (asked) closeButton.focus();
  }

  if (opensItself({ ios, standalone, seen: seen() })) {
    // not over something in use: wait until nothing is being typed
    const attempt = () => {
      if (box || seen()) return;
      if (document.activeElement?.matches('input, textarea, select')) { setTimeout(attempt, 1000); return; }
      show(false);
    };
    setTimeout(attempt, 3000);
  }
  return { show: () => show(true), standalone, ios };
}
