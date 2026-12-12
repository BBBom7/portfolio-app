/**
 * The app itself: what it holds while unlocked, and what each tap does. The screens are plain until Phase 4.
 *
 * While locked the app holds nothing: no key, no token and no data. Unlocking opens the encrypted copy,
 * shows it at once, and then syncs with the data repository.
 *
 * @module app/app
 */
import { h, fill } from './dom.js';
import { RULES_VERSION, DISCLAIMER } from '../../engine/index.js';
import { COMMIT } from './build.js';
import { readMeta, createVault, openVault, wipe, askToPersist } from './vault.js';
import { memoryStore } from './store.js';
import { createGitHub, findDataRepo, tokenProblem, GitHubError } from './github.js';
import { FILES, syncAll, readFiles, readQueue, queueOp } from './sync.js';
import { applyOps } from './merge.js';
import { compute, canCompute, HOLIDAYS } from './model.js';
import { demoFiles } from './demo.js';
import { versionWarnings, tokenStatus, pricesAge } from './checks.js';
import { watchBackground } from './lock.js';
import { mountInstall } from './install.js';
import { day, dayTime } from './format.js';
import { setupScreen, tokenScreen, unlockScreen } from './views/gate.js';
import { todayView } from './views/today.js';
import { wordmark } from './views/brand.js';
import { holdingsView } from './views/holdings.js';
import { purchasesView, purchaseForm } from './views/purchases.js';
import { statusView } from './views/status.js';

/** @import { Store } from './store.js' */
/** @import { UnlockMeta } from './vault.js' */
/** @import { GitHub } from './github.js' */
/** @import { Op, StoredBuy } from './merge.js' */
/** @import { Result } from '../../engine/types.js' */

const DEMO_FLAG = 'capitalos-demo';
const TABS = [['today', 'Today'], ['holdings', 'Holdings'], ['purchases', 'Purchases'], ['status', 'Status']];

/**
 * What the app holds while it is open. All of it is dropped on lock.
 * @typedef {object} Session
 * @property {boolean} demo
 * @property {Store} store
 * @property {AbortController} stop     stops every GitHub request of this session; used when the app locks
 * @property {GitHub | null} github
 * @property {{ repo: string, savedAt: string } | null} token
 * @property {Record<string, any>} files
 * @property {Op[]} queue
 * @property {Result | null} result
 * @property {string | null} problem      why the figures could not be worked out
 * @property {{ busy: boolean, again: boolean, at: string | null, offline: boolean, error: string | null, problems: string[] }} sync
 */

/** @returns {boolean | null} what the address asks for: on, off, or nothing */
function demoInAddress() {
  const flag = new URLSearchParams(location.search).get('demo');
  return flag === null ? null : flag !== '0';
}

/**
 * @param {HTMLElement} root
 */
export function createApp(root) {
  /** @type {UnlockMeta | undefined} */
  let meta;
  /** @type {Session | null} */
  let session = null;
  /** True while setup, the token screen or the unlock screen is showing: a reload then would interrupt it. */
  let gate = true;
  const now = () => new Date();

  const install = mountInstall({ isBusy: () => gate || Boolean(session?.queue.length), host: document.body });

  // ---------- what is on screen ----------

  /**
   * @param {HTMLElement} screen
   * @param {boolean} isGate
   */
  const show = (screen, isGate) => { gate = isGate; fill(root, screen); window.scrollTo(0, 0); };
  const route = () => location.hash.replace(/^#/, '') || 'today';

  /** @param {Session} s */
  const buysOf = (s) => applyOps(/** @type {StoredBuy[]} */ (s.files.buys ?? []), s.queue);

  /** @param {Session} s */
  function work(s) {
    s.result = null;
    s.problem = null;
    if (!canCompute(s.files)) return;
    try { s.result = compute(s.files, buysOf(s), now()).result; } catch (e) { s.problem = `The figures could not be worked out: ${e instanceof Error ? e.message : String(e)}`; }
  }

  /**
   * @param {Session} s
   * @returns {string[]} what stands out, and only when it does
   */
  function notices(s) {
    /** @type {string[]} */
    const out = [];
    if (s.sync.offline) out.push(`Offline. Showing the copy from ${dayTime(s.sync.at)}.`);
    if (s.queue.length) out.push(`${s.queue.length} purchase ${s.queue.length === 1 ? 'change is' : 'changes are'} waiting to sync.`);
    if (s.sync.error) out.push(s.sync.error);
    out.push(...s.sync.problems);
    if (s.problem) out.push(s.problem);
    out.push(...versionWarnings({ status: s.files.status, rulesVersion: RULES_VERSION }));
    if (s.files.prices && pricesAge(s.files.prices.asOf, now(), HOLIDAYS).old) {
      out.push(`Prices are more than one trading day old: the last close is ${day(s.files.prices.asOf)}.`);
    }
    if (s.token && meta) {
      const t = tokenStatus({ savedAt: s.token.savedAt, method: meta.method, now: now() });
      if (t.expired) out.push(`The GitHub token passed its expiry date, ${day(t.expiresOn)}. Create a new one and enter it under Status.`);
      else if (t.remind) out.push(`The GitHub token expires in ${t.daysLeft} days, on ${day(t.expiresOn)}. Create a new one and enter it under Status.`);
    }
    return out;
  }

  /** @param {Session} s */
  function view(s) {
    const at = route();
    if (at === 'holdings') return holdingsView({ result: s.result });
    if (at === 'purchases') {
      const waiting = new Set(s.queue.map((op) => (op.type === 'put' ? op.buy.id : op.id)));
      return purchasesView({ buys: buysOf(s), waiting, ready: Boolean(s.files.plan) });
    }
    if (at.startsWith('purchase/') && s.files.plan) {
      const id = at.slice('purchase/'.length);
      const existing = id === 'new' ? null : buysOf(s).find((b) => b.id === id) ?? null;
      if (id === 'new' || existing) {
        return purchaseForm({
          buy: existing, plan: s.files.plan, fee: Number(s.files.settings?.fee_per_order_usd) || 0,
          today: s.result?.action[0].today_iso ?? now().toISOString().slice(0, 10),
          onSave: (buy) => change({ type: 'put', buy }),
          onDelete: (buyId) => change({ type: 'delete', id: buyId }),
        });
      }
    }
    if (at === 'status') {
      return statusView({
        demo: s.demo, asOf: s.files.prices?.asOf ?? null, lastSync: s.sync.at, waiting: s.queue.length,
        token: s.token && meta ? tokenStatus({ savedAt: s.token.savedAt, method: meta.method, now: now() }) : null,
        status: s.files.status ?? null, rulesVersion: RULES_VERSION, commit: COMMIT, advice: DISCLAIMER,
        standalone: install.standalone, busy: s.sync.busy,
      }, { sync: () => { void sync(); }, lock, replaceToken, showInstall: install.show, setDemo });
    }
    return todayView({ result: s.result, asOf: s.files.prices?.asOf ?? null, holidays: HOLIDAYS });
  }

  /** Draws the open app. A form in use is left alone unless `all` is set. @param {boolean} [all] */
  function draw(all = true) {
    const s = session;
    if (!s) return;
    const at = route();
    let shell = /** @type {HTMLElement | null} */ (root.querySelector('[data-screen="app"]'));
    if (!shell) {
      shell = h('div', { class: 'shell', 'data-screen': 'app' }, h('header'), h('ul', { class: 'notices', 'aria-label': 'Notices' }), h('main'), h('nav', { 'aria-label': 'Screens' }));
      show(shell, false);
      all = true;
    }
    const [header, list, main, nav] = /** @type {HTMLElement[]} */ ([...shell.children]);
    fill(header, wordmark(), s.demo && h('span', { class: 'mark', 'data-demo': '', text: 'Demo Data' }), s.sync.busy && h('span', { class: 'mark', text: 'Syncing' }));
    fill(list, notices(s).map((text) => h('li', { text })));
    fill(nav, TABS.map(([id, label]) => h('a', { href: `#${id}`, 'aria-current': at === id || (id === 'purchases' && at.startsWith('purchase/')) ? 'page' : null, text: label })));
    if (all || !main.querySelector('form')) fill(main, view(s));
  }

  // ---------- opening and closing ----------

  /**
   * @param {Store} store
   * @param {boolean} demo
   * @returns {Promise<Session>}
   */
  async function open(store, demo) {
    const saved = demo ? null : await store.get('token');
    const last = demo ? null : await store.get('sync');
    const stop = new AbortController();
    /** @type {Session} */
    const s = {
      demo, store, stop, github: saved ? createGitHub({ token: saved.token, signal: stop.signal }) : null,
      token: saved ? { repo: saved.repo, savedAt: saved.savedAt } : null,
      files: await readFiles(store), queue: await readQueue(store), result: null, problem: null,
      sync: { busy: false, again: false, at: last?.at ?? null, offline: false, error: null, problems: [] },
    };
    work(s);
    return s;
  }

  async function openDemo() {
    const store = memoryStore();
    const files = demoFiles(now());
    for (const { name } of FILES) await store.set(`file:${name}`, { etag: null, sha: '', value: files[name] });
    session = await open(store, true);
    draw();
  }

  /** The app opens on Today, whatever screen it was closed on. */
  function goToday() {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }

  /** @param {Store} store */
  async function enter(store) {
    session = await open(store, false);
    goToday();
    if (!session.token) { showToken(); return; }
    draw();
    void sync();
  }

  /** Ends a session: nothing of it stays in use, and its requests to GitHub stop where they are. */
  function end() {
    session?.stop.abort();
    session = null;
  }

  function lock() {
    if (!session || session.demo) return;
    end();
    showUnlock();
  }

  function showSetup() {
    show(setupScreen({
      now,
      installFirst: install.ios && !install.standalone,
      onDemo: () => setDemo(true),
      onKey: async (key, newMeta) => {
        const store = await createVault(newMeta, key);
        meta = newMeta;
        void askToPersist();
        await enter(store);
      },
    }), true);
  }

  function showUnlock() {
    if (!meta) { showSetup(); return; }
    show(unlockScreen({
      meta,
      onUnlock: async (key) => { await enter(await openVault(key)); void askToPersist(); },
      onReset: async () => { await wipe(); meta = undefined; showSetup(); },
    }), true);
  }

  /** @param {boolean} [replacing] */
  function showToken(replacing = false) {
    show(tokenScreen({
      onCancel: replacing ? () => draw() : null,
      onToken: async (typed) => {
        const s = session;
        if (!s) return;
        const problem = tokenProblem(typed);
        if (problem) throw new Error(problem);
        const token = typed.trim();
        const github = createGitHub({ token, signal: s.stop.signal });
        const repo = await findDataRepo(github);
        await github.readFile(repo, 'data/buys.json'); // the token must read the data, not only list the repository
        const savedAt = now().toISOString();
        await s.store.set('token', { token, repo, savedAt });
        s.github = github;
        s.token = { repo, savedAt };
        draw();
        void sync();
      },
    }), true);
  }

  const replaceToken = () => showToken(true);

  /** @param {boolean} on */
  function setDemo(on) {
    try { if (on) localStorage.setItem(DEMO_FLAG, '1'); else localStorage.removeItem(DEMO_FLAG); } catch { /* private mode */ }
    end();
    const url = new URL(location.href);
    url.searchParams.delete('demo');
    url.hash = '';
    history.replaceState(null, '', url);
    void (on ? openDemo() : begin());
  }

  // ---------- data ----------

  async function sync() {
    const s = session;
    if (!s || s.demo || !s.github || !s.token) return;
    if (s.sync.busy) { s.sync.again = true; return; } // something changed during a sync: one more follows it
    const { github, store } = s, repo = s.token.repo;
    s.sync.busy = true;
    s.sync.again = false;
    draw(false);
    try {
      const { problems, pushError } = await syncAll({ github, repo, store });
      const at = now().toISOString();
      await store.set('sync', { at });
      s.sync = { ...s.sync, at, offline: false, error: pushError, problems };
    } catch (e) {
      const offline = e instanceof GitHubError && e.kind === 'offline';
      const stopped = e instanceof GitHubError && e.kind === 'stopped'; // locked meanwhile: nothing to say
      s.sync = { ...s.sync, offline, error: offline || stopped ? null : e instanceof Error ? e.message : String(e), problems: [] };
    }
    try {
      if (session === s) { // locked while the sync ran: nothing is kept in memory
        s.files = await readFiles(store);
        s.queue = await readQueue(store);
        work(s);
      }
    } catch (e) {
      s.sync.error = `The offline copy could not be read: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      s.sync.busy = false;
      if (session === s) draw(false);
    }
    if (session === s && s.sync.again) void sync(); // asked for during this sync: a save, or the connection coming back
  }

  /**
   * A purchase added, edited or deleted on the phone.
   * @param {Op} op
   */
  async function change(op) {
    const s = session;
    if (!s) return;
    if (s.demo) {
      // the demo has no repository: the change lives in memory until the page closes
      s.files.buys = applyOps(s.files.buys ?? [], [op]);
    } else {
      await queueOp(s.store, op);
      s.queue = await readQueue(s.store);
    }
    work(s);
    location.hash = '#purchases';
    draw();
    void sync();
  }

  // ---------- start ----------

  async function begin() {
    meta = await readMeta();
    showUnlock();
  }

  /**
   * While the page is hidden nothing of it is drawn, so the picture the phone keeps of a background app holds
   * no figure and no passphrase. On return the cover goes; if the five minutes passed, the lock has already put
   * the unlock screen in place of the data.
   * @param {boolean} hidden
   */
  function cover(hidden) {
    root.hidden = hidden;
    const shown = document.querySelector('[data-cover]');
    if (hidden && !shown) document.body.append(h('div', { class: 'cover', 'data-cover': '' }, wordmark()));
    if (!hidden) shown?.remove();
  }

  async function start() {
    watchBackground({ lock }); // first, so that on return the lock is decided before the cover goes
    addEventListener('online', () => { void sync(); });
    document.addEventListener('visibilitychange', () => {
      cover(document.visibilityState === 'hidden');
      if (document.visibilityState === 'visible') void sync();
    });
    addEventListener('hashchange', () => { if (!gate) draw(); });
    let demo = demoInAddress();
    if (demo === null) { try { demo = localStorage.getItem(DEMO_FLAG) === '1'; } catch { demo = false; } }
    await (demo ? openDemo() : begin());
  }

  return { start };
}
