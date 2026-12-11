// CapitalOS probe service worker. Exists only so the probe can test push; it caches nothing and handles no requests.
const sw = /** @type {any} */ (self);

sw.addEventListener('install', () => sw.skipWaiting());
sw.addEventListener('activate', (/** @type {any} */ event) => event.waitUntil(sw.clients.claim()));

sw.addEventListener('push', (/** @type {any} */ event) => {
  const text = event.data ? event.data.text() : 'Push received.';
  event.waitUntil(sw.registration.showNotification('CapitalOS probe', { body: text }));
});

sw.addEventListener('notificationclick', (/** @type {any} */ event) => {
  event.notification.close();
  event.waitUntil(sw.clients.matchAll({ type: 'window' }).then((/** @type {any[]} */ list) =>
    list.length ? list[0].focus() : sw.clients.openWindow('./')));
});
