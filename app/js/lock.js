/**
 * The key is dropped after five minutes in the background, so a phone left unlocked on a table does not leave
 * the data open.
 *
 * @module app/lock
 */

export const RELOCK_MS = 5 * 60 * 1000;

/**
 * @param {number | null} hiddenAt  when the app went to the background, or null when it did not
 * @param {number} now
 */
export const shouldRelock = (hiddenAt, now) => hiddenAt != null && now - hiddenAt >= RELOCK_MS;

/**
 * Calls `lock` once the page has been hidden for five minutes. A phone pauses timers in the background, so the
 * time away is also checked the moment the page shows again.
 * @param {object} o
 * @param {() => void} o.lock
 * @param {Document} [o.doc]
 * @param {() => number} [o.now]
 * @param {(fn: () => void, ms: number) => any} [o.setTimer]
 * @param {(id: any) => void} [o.clearTimer]
 */
export function watchBackground({ lock, doc = document, now = () => Date.now(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) }) {
  /** @type {number | null} */
  let hiddenAt = null;
  /** @type {any} */
  let timer = null;
  doc.addEventListener('visibilitychange', () => {
    clearTimer(timer);
    if (doc.visibilityState === 'hidden') {
      hiddenAt = now();
      timer = setTimer(() => { hiddenAt = null; lock(); }, RELOCK_MS);
      return;
    }
    const away = hiddenAt;
    hiddenAt = null;
    if (shouldRelock(away, now())) lock();
  });
}
