// Offline support. The page, its code, the engine and the data rules are served from this version's own cache,
// filled in one go, so one release never mixes with another. VERSION and PRECACHE are written by
// scripts/precache.mjs after any published file changes: a test fails when VERSION is not their fingerprint.
//
// This worker holds the app only. It stores no data file, never touches a request to another site (the GitHub
// API, logo images), and never sees the owner's data, which the page keeps encrypted.
const VERSION = 'capitalos-1ac1d276775d';
const PRECACHE = [
  './',
  'index.html',
  'app/js/app.js',
  'app/js/appearance.js',
  'app/js/ask.js',
  'app/js/build.js',
  'app/js/calendar-file.js',
  'app/js/chart.js',
  'app/js/checks.js',
  'app/js/config.js',
  'app/js/crypto.js',
  'app/js/demo.js',
  'app/js/dom.js',
  'app/js/figures.js',
  'app/js/format.js',
  'app/js/from-ibkr.js',
  'app/js/github.js',
  'app/js/install.js',
  'app/js/live.js',
  'app/js/lock.js',
  'app/js/main.js',
  'app/js/marks.js',
  'app/js/merge.js',
  'app/js/model.js',
  'app/js/passkey.js',
  'app/js/passphrase.js',
  'app/js/prices.js',
  'app/js/push.js',
  'app/js/schemas.js',
  'app/js/store.js',
  'app/js/sync.js',
  'app/js/vault.js',
  'app/js/views/activity.js',
  'app/js/views/bars.js',
  'app/js/views/brand.js',
  'app/js/views/charts.js',
  'app/js/views/daymarks.js',
  'app/js/views/details.js',
  'app/js/views/dips.js',
  'app/js/views/families.js',
  'app/js/views/figure.js',
  'app/js/views/fund.js',
  'app/js/views/gate.js',
  'app/js/views/gauge.js',
  'app/js/views/icons.js',
  'app/js/views/info.js',
  'app/js/views/live.js',
  'app/js/views/orders.js',
  'app/js/views/planner.js',
  'app/js/views/portfolio.js',
  'app/js/views/pricechart.js',
  'app/js/views/projection.js',
  'app/js/views/roll.js',
  'app/js/views/sheet.js',
  'app/js/views/stamp.js',
  'app/js/views/tabbar.js',
  'app/js/views/tickets.js',
  'app/js/views/tile.js',
  'app/js/views/today.js',
  'app/js/views/topbar.js',
  'app/js/window.js',
  'app/js/words.js',
  'css/app.css',
  'css/tokens.css',
  'engine/alert-text.js',
  'engine/dips.js',
  'engine/index.js',
  'engine/live-value.js',
  'engine/market.js',
  'engine/month.js',
  'engine/moves.js',
  'engine/orders.js',
  'engine/performance.js',
  'engine/planner.js',
  'engine/positions.js',
  'engine/projection.js',
  'engine/sleeves.js',
  'engine/summary.js',
  'engine/types.js',
  'engine/weekly.js',
  'fonts/Geist-Variable.woff2',
  'fonts/OFL.txt',
  'icons/apple-touch-icon-180.png',
  'icons/favicon-16.png',
  'icons/favicon-32.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-1024.png',
  'icons/icon-maskable-512.png',
  'icons/launch-1125x2436.png',
  'icons/launch-1179x2556.png',
  'icons/launch-1206x2622.png',
  'icons/launch-1320x2868.png',
  'job/calendar.js',
  'job/holidays-london.json',
  'job/quotes.js',
  'job/schema-core.js',
  'job/schemas/alert-log.json',
  'job/schemas/alerts.json',
  'job/schemas/badges.json',
  'job/schemas/bars.json',
  'job/schemas/buys.json',
  'job/schemas/holdings.json',
  'job/schemas/plan.json',
  'job/schemas/prefs.json',
  'job/schemas/prices.json',
  'job/schemas/push.json',
  'job/schemas/settings.json',
  'job/schemas/sleeves.json',
  'job/schemas/status.json',
  'manifest.webmanifest',
];

const sw = /** @type {any} */ (self);
const PREFIX = 'capitalos-';
const HOME = sw.location.pathname.replace(/[^/]*$/, ''); // the folder this worker is served from
/** @type {Record<string, string>} */
const KIND = { js: 'javascript', css: 'css', json: 'json', webmanifest: 'json', html: 'html', png: 'image' };

/**
 * Whether a response is the file that was asked for. A hotel or airport sign-in page answers every address with
 * its own page and "200 OK"; stored, it would replace the app. So a response is kept only when it is not a
 * redirect and its type fits the file's name.
 * @param {Response} res
 * @param {string} path
 */
function usable(res, path) {
  if (!res || !res.ok || res.redirected) return false;
  const want = KIND[/\.([a-z0-9]+)$/.exec(path)?.[1] ?? 'html'];
  return !want || (res.headers.get('content-type') || '').includes(want);
}

// All or nothing: if one file cannot be fetched, this version is not installed and the one in use stays whole.
// Every file is fetched past the browser's own cache.
sw.addEventListener('install', (/** @type {any} */ e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    await Promise.all(PRECACHE.map(async (path) => {
      const res = await fetch(path, { cache: 'reload' });
      if (!usable(res, path === './' ? 'index.html' : path)) throw new Error(`precache: ${path} could not be fetched`);
      await cache.put(path, res);
    }));
    await sw.skipWaiting();
  })());
});

sw.addEventListener('activate', (/** @type {any} */ e) => {
  e.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== VERSION).map((n) => caches.delete(n)));
    await sw.clients.claim();
  })());
});

/**
 * This version's cache answers. A file it does not hold comes from the network and is not kept: the next
 * version brings it, whole, with everything else.
 * @param {Request} req
 * @param {Request | string} key
 */
async function fromThisVersion(req, key) {
  const hit = await (await caches.open(VERSION)).match(key, { ignoreSearch: true });
  return hit || fetch(req);
}

sw.addEventListener('fetch', (/** @type {any} */ e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== sw.location.origin) return;
  if (!url.pathname.startsWith(HOME) || url.pathname.startsWith(`${HOME}probe/`)) return;
  const isPage = req.mode === 'navigate' && (url.pathname === HOME || url.pathname === `${HOME}index.html`);
  e.respondWith(fromThisVersion(req, isPage ? './' : req));
});

// Alerts from the job. From iOS 18.4 the phone shows a declarative alert by itself, and `event.notification` is already
// made: nothing more is added. Before that, the same payload reaches this handler, which shows it as it came. Since
// 17 Dec 2026 (B) an alert carries no advice line; Info keeps it.
sw.addEventListener('push', (/** @type {any} */ e) => {
  if (e.notification) return;
  /** @type {{ title: string, body: string, tag?: string, navigate?: string }} */
  let note = { title: 'CapitalOS', body: 'Open the app for the latest.' };
  if (e.data) {
    let json = null;
    try { json = e.data.json(); } catch { /* not JSON: it is plain text */ }
    if (json && json.web_push === 8030 && json.notification && typeof json.notification.title === 'string') {
      const n = json.notification;
      note = { title: n.title, body: String(n.body ?? ''), tag: typeof n.tag === 'string' ? n.tag : undefined, navigate: typeof n.navigate === 'string' ? n.navigate : undefined };
    } else {
      note.body = e.data.text();
    }
  }
  e.waitUntil(sw.registration.showNotification(note.title, { body: note.body, ...(note.tag ? { tag: note.tag } : {}), ...(note.navigate ? { data: { navigate: note.navigate } } : {}) }));
});

/** The address a tap on an alert opens: the one the alert carries when it is this app's own, else the app. @param {any} data */
function opens(data) {
  try {
    const url = new URL(data && data.navigate, sw.location.href);
    if (data && data.navigate && url.origin === sw.location.origin) return url.href;
  } catch { /* not an address */ }
  return './';
}

sw.addEventListener('notificationclick', (/** @type {any} */ e) => {
  e.notification.close();
  const target = opens(e.notification.data);
  e.waitUntil(sw.clients.matchAll({ type: 'window' }).then((/** @type {any[]} */ list) => (list.length ? list[0].focus() : sw.clients.openWindow(target))));
});
