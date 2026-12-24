/**
 * The app itself: what it holds while unlocked, and what each tap does.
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
import { FILES, syncAll, readFiles, readQueue, queueOp, queuePrefs, readPendingPrefs, queuePush, mergePrefs } from './sync.js';
import { PUSH_PUBLIC_KEY } from './config.js';
import { alertStatus, turnOn, serverKey } from './push.js';
import { buyingWindowIcs, FILE_NAME } from './calendar-file.js';
import { fetchLive } from './live.js';
import { liveBlock } from './views/live.js';
import { applyAppearance, asAppearance, rememberedAppearance, followSystem } from './appearance.js';
import { applyOps, newId } from './merge.js';
import { compute, canCompute, nextBuy, liveFigures, HOLIDAYS } from './model.js';
import { demoFiles } from './demo.js';
import { versionWarnings, tokenStatus, pricesAge } from './checks.js';
import { watchBackground } from './lock.js';
import { mountInstall } from './install.js';
import { day, dayTime } from './format.js';
import { sessionNote } from './window.js';
import { setupScreen, tokenScreen, unlockScreen } from './views/gate.js';
import { todayView, decide, buyNotice, dueNote, pinnedGain, overallBehind, NO_ORDER } from './views/today.js';
import { dayMarks } from './views/daymarks.js';
import { nextOrdersView } from './views/orders.js';
import { wordmark } from './views/brand.js';
import { portfolioView, pinnedValue, valueBehind } from './views/portfolio.js';
import { priceStamp } from './views/stamp.js';
import { dipsView } from './views/dips.js';
import { activityView, purchaseForm } from './views/activity.js';
import { infoView } from './views/info.js';
import { ordersView } from './views/tickets.js';
import { tile } from './views/tile.js';
import { fundView } from './views/fund.js';
import { plannerView, openingChoice, isChanged } from './views/planner.js';
import { detailsForm } from './views/details.js';
import { fillBar, watchBar, noticePill, gainCapsule, valueCapsule, backButton, fundCapsule, addButton, plannerPill, resetButton } from './views/topbar.js';
import { explain } from './views/figure.js';
import { detailsInUse } from './figures.js';
import { markFor } from './marks.js';
import { priceNow } from './prices.js';
import { usd } from './format.js';
import { tabBar } from './views/tabbar.js';
import { icon } from './views/icons.js';
import { openSheet, closeSheets, sheets } from './views/sheet.js';

/** @import { Store } from './store.js' */
/** @import { LivePrice } from './live.js' */
/** @import { UnlockMeta } from './vault.js' */
/** @import { GitHub } from './github.js' */
/** @import { Op, StoredBuy } from './merge.js' */
/** @import { Result, Order } from '../../engine/types.js' */
/** @import { LiveView } from '../../engine/live-value.js' */
/** @import { Tab } from './views/tabbar.js' */
/** @import { TodayChoice } from './views/today.js' */
/** @import { FundChoice } from './views/fund.js' */
/** @import { PlannerChoice } from './views/planner.js' */
/** @import { FundDetail } from './figures.js' */

const DEMO_FLAG = 'capitalos-demo';
/** @type {Tab[]} */
const TABS = [
  { id: 'today', label: 'Today', icon: 'today', href: '#today' },
  { id: 'portfolio', label: 'Portfolio', icon: 'portfolio', href: '#portfolio' },
  { id: 'dips', label: 'Dips', icon: 'dips', href: '#dips' },
  { id: 'activity', label: 'Activity', icon: 'activity', href: '#activity' },
  { id: 'info', label: 'Info', icon: 'info', href: '#info' },
];
/** The Phase 3 screens' addresses, and where each now lives. */
const MOVED = /** @type {Record<string, string>} */ ({ holdings: 'portfolio', purchases: 'activity', status: 'info', 'dip-alert': 'dips' });
/** The end of a dip alert's address (job/alerts.js): a tap opens Dips. */
const DIP_TAP = '#dip-alert';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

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
 * @property {LiveView | null} figures  the value, the gain overall and the moves, at the live prices that count and the
 *   stored closes otherwise, with the value day by day for the charts (17 Dec 2026)
 * @property {{ ticker?: string, how?: string } | null} draft  what the next new purchase starts with
 * @property {'dark' | 'light' | 'auto'} appearance  the chosen appearance: the file's, or a choice still waiting to be sent
 * @property {Record<string, FundDetail>} details  each fund's mark and yearly cost: the file's, with the changes still waiting to be sent
 * @property {{ busy: boolean, again: boolean, at: string | null, offline: boolean, error: string | null, problems: string[] }} sync
 * @property {PlannerChoice} [planner]  what is chosen on the planner, kept while the app is open
 * @property {string | null} alertError  why the last tap on Turn On Alerts did not work
 * @property {{ prices: Record<string, LivePrice>, error: string | null, at: number, busy: boolean }} live  the owner's live prices, when a sheet is set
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
  /** The timer that draws the screen again when the buying session opens or closes. */
  let sessionTick = /** @type {ReturnType<typeof setTimeout> | undefined} */ (undefined);
  /** Draws the open orders sheet's day-marks again, so the line under them follows the buying session. */
  let redrawWindow = /** @type {(() => void) | null} */ (null);
  /** Today's range and which gain its columns show, kept from one drawing to the next. */
  const todayChoice = /** @type {TodayChoice} */ ({ range: 'All', shown: 'overall' });
  /** A fund page's range, kept while that page is open. */
  const fundChoice = /** @type {FundChoice} */ ({ range: '3M' });
  /** Where a fund's page was opened from, and how far down that screen was: Back returns there. */
  let fundFrom = /** @type {{ route: string, y: number } | null} */ (null);

  const install = mountInstall({ isBusy: () => gate || Boolean(session?.queue.length), host: document.body });

  // ---------- what is on screen ----------

  /**
   * @param {HTMLElement} screen
   * @param {boolean} isGate
   */
  const show = (screen, isGate) => { closeSheets(); gate = isGate; fill(root, screen); window.scrollTo(0, 0); };
  const route = () => { const at = location.hash.replace(/^#/, '') || 'today'; return MOVED[at] ?? at; };
  sheets.host = root;   // a sheet lives inside the app's root, so it is covered and cleared with everything else

  /** @param {Session} s */
  const buysOf = (s) => applyOps(/** @type {StoredBuy[]} */ (s.files.buys ?? []), s.queue);

  /** @param {Session} s */
  function work(s) {
    s.result = null;
    s.problem = null;
    s.figures = null;
    if (!canCompute(s.files)) return;
    try {
      s.result = compute(s.files, buysOf(s), now()).result;
      // live prices count only while a sheet is set: one taken out of the settings leaves the closes
      s.figures = liveFigures(s.files, buysOf(s), liveUrl(s) ? s.live.prices : {});
    } catch (e) { s.problem = `The figures could not be worked out: ${e instanceof Error ? e.message : String(e)}`; }
  }

  /**
   * A fund's tile, in its group's color, with the mark chosen for it or its group's.
   * @param {Session} s
   * @returns {(ticker: string, size?: number) => HTMLElement}
   */
  const tileOf = (s) => (ticker, size) => tile(ticker, { details: s.details, plan: s.files.plan }, size);

  /** Opens a fund's own page, remembering the screen it is opened from. @param {string} ticker */
  function openFund(ticker) {
    fundFrom = { route: route(), y: window.scrollY };
    fundChoice.range = '3M';
    location.hash = `#fund/${ticker}`;
  }

  /** Opens the planner, remembering the screen it is opened from. */
  function goPlanner() {
    fundFrom = { route: route(), y: window.scrollY };
    location.hash = '#planner';
  }

  /** Back from a fund's page: to the screen it was opened from, where that screen was left. */
  function leaveFund() {
    if (fundFrom && history.length > 1) history.back();
    else location.hash = `#${fundFrom?.route ?? 'today'}`;
  }

  /**
   * The fund details sheet, from a fund's page: the mark its tile wears and its yearly cost.
   * @param {Session} s
   * @param {string} ticker
   * @param {HTMLElement} opener
   */
  function openDetails(s, ticker, opener) {
    const group = (s.files.plan ?? []).find((/** @type {any} */ p) => p.ticker === ticker)?.sleeve;
    const sheet = openSheet({
      title: 'Fund details', opener, id: 'details',
      content: detailsForm({
        ticker, group, mark: markFor(ticker, s.details, group), detail: s.details[ticker] ?? {},
        onSave: async (detail) => { await saveDetails(ticker, detail); sheet.close(); },
      }),
    });
  }

  /**
   * A fund's details, saved as a purchase is: at once on this phone, and to GitHub with the next sync. The demo
   * keeps them until the page closes.
   * @param {string} ticker
   * @param {FundDetail} detail
   */
  async function saveDetails(ticker, detail) {
    const s = session;
    if (!s) return;
    const change = { fundDetails: { [ticker]: detail } };
    if (s.demo) s.files.prefs = mergePrefs(s.files.prefs ?? {}, change);
    else await queuePrefs(s.store, change);
    await settlePrefs(s);
    draw();
    void sync();
  }

  /**
   * @param {Session} s
   * @returns {Array<{ text: string, calm?: boolean }>} what stands out, and only when it does. A calm one is no
   *   fault: it says where things stand.
   */
  function notices(s) {
    /** @type {Array<{ text: string, calm?: boolean }>} */
    const out = [];
    if (s.sync.offline) out.push({ text: `Offline. Showing the copy from ${dayTime(s.sync.at)}.`, calm: true });
    if (s.queue.length) out.push({ text: `${s.queue.length} purchase ${s.queue.length === 1 ? 'change is' : 'changes are'} waiting to sync.`, calm: true });
    if (s.sync.error) out.push({ text: s.sync.error });
    out.push(...s.sync.problems.map((text) => ({ text })));
    if (s.problem) out.push({ text: s.problem });
    out.push(...versionWarnings({ status: s.files.status, rulesVersion: RULES_VERSION }).map((text) => ({ text })));
    if (s.files.prices && pricesAge(s.files.prices.asOf, now(), HOLIDAYS).old) {
      // Scheduled price runs start hours late for now, so this is the usual state of a morning, not a fault.
      out.push({ text: `Prices are from the ${day(s.files.prices.asOf)} close. A newer close has not arrived yet.`, calm: true });
    }
    if (s.token && meta) {
      const t = tokenStatus({ savedAt: s.token.savedAt, method: meta.method, now: now() });
      if (t.expired) out.push({ text: `The GitHub token passed its expiry date, ${day(t.expiresOn)}. Create a new one and enter it under Info.` });
      else if (t.remind) out.push({ text: `The GitHub token expires in ${t.daysLeft} days, on ${day(t.expiresOn)}. Create a new one and enter it under Info.` });
    }
    return out;
  }

  /**
   * The orders sheet, from the buying notice on Today. While a buy is due: the buying window's seven days and the
   * month's orders as tickets. "Mark Filled" records a purchase at the order's limit price; "Undo" removes that
   * purchase again, and "Edit" opens it. Once the month is done: the next buying day, the next window's days and
   * the orders the next buy would place at today's prices (B, 16 Dec 2026).
   * @param {Session} s
   * @param {HTMLElement} opener
   */
  function seeOrders(s, opener) {
    const result = s.result, action = result?.action[0];
    if (!result || !action) return;
    const next = action.state === 'done' ? nextBuy(s.files, buysOf(s), now(), action.amount_usd) : null;
    const d = decide(action, result.buy_plan, result.order_total[0], HOLIDAYS, next);
    const tiles = tileOf(s);
    const month = MONTHS[Number(d.month.slice(5, 7)) - 1], asOf = s.files.prices?.asOf ?? null;
    const marks = () => dayMarks({ today: action.today_iso, holidays: HOLIDAYS, month: d.month, session: d.buy ? sessionNote(now(), HOLIDAYS) : null, quiet: !d.buy });
    let window = marks();
    const mine = () => buysOf(s).filter((b) => b.how === 'filled' && String(b.date ?? '').slice(0, 7) === action.ym);
    const labels = Object.fromEntries((s.files.plan ?? []).map((/** @type {any} */ p) => [p.ticker, p.label]));
    openSheet({
      title: `${month} orders`, opener, id: 'orders',
      // the notice is drawn again with the screen, so the focus goes back to the one now on it
      onClose: () => { redrawWindow = null; /** @type {HTMLElement | null} */ (root.querySelector('[data-open-orders]'))?.focus(); },
      content: !d.buy
        ? nextOrdersView({ line: d.detail, window, orders: next?.orders ?? [], total: next?.total, asOf, tile: tiles })
        : ordersView({
          month, asOf, window,
          note: [dueNote(action, HOLIDAYS), result.buy_plan.length === 0 && mine().length === 0 && NO_ORDER].filter(Boolean).join(' '),
          size: (asks) => { const r = compute(s.files, buysOf(s), now(), asks).result; return { orders: r.buy_plan, total: r.order_total[0], monthAmount: r.action[0].plan_usd }; },
          close: (ticker) => s.files.prices?.funds?.[ticker]?.at(-1)?.[2] ?? null,
          filled: mine().map((b) => /** @type {Order} */ ({ ticker: b.ticker, label: labels[b.ticker], shares: Number(b.shares), price: Number(b.price), limit: Number(b.price), cost: Number(b.shares) * Number(b.price) })),
          tile: tiles,
          live: (ticker) => s.live.prices[ticker] ?? null, now: now(),
          onFilled: (order) => change({ type: 'put', buy: { id: newId(), date: action.today_iso, ticker: order.ticker, shares: order.shares, price: order.limit, fee: action.fee_usd, how: 'filled' } }, true),
          onUnfilled: async (ticker) => { const b = mine().find((x) => x.ticker === ticker); if (b?.id) await change({ type: 'delete', id: b.id }, true); },
          // Leaving for the purchase closes the sheet: a change of screen always does.
          onEdit: (ticker) => { const b = mine().find((x) => x.ticker === ticker); if (b?.id) location.hash = `#purchase/${b.id}`; },
        }),
    });
    redrawWindow = () => { const again = marks(); window.replaceWith(again); window = again; };
  }

  /** @param {Session} s */
  function view(s) {
    const at = route(), asOf = s.files.prices?.asOf ?? null, tiles = tileOf(s);
    const prices = s.files.prices ? { funds: s.files.prices.funds ?? {}, spx: s.files.prices.spx ?? null, live: s.live.prices, buys: buysOf(s), now: now().getTime(), holidays: HOLIDAYS } : null;
    if (at === 'portfolio') {
      return portfolioView({ result: s.result, asOf, figures: s.figures, tile: tiles, onFund: openFund, families: s.files.sleeves ?? null, prices, onPlanner: goPlanner });
    }
    if (at === 'planner') {
      return plannerView({ result: s.result, choice: s.planner ??= openingChoice(), onChanged: (changed) => { const reset = /** @type {HTMLElement | null} */ (root.querySelector('[data-plan-reset]')); if (reset) reset.hidden = !changed; } });
    }
    if (at === 'dips') {
      return dipsView({ result: s.result, asOf, status: s.files.status ?? null, tile: tiles, onBought: (ticker) => { s.draft = { ticker, how: 'bonus' }; location.hash = '#purchase/new'; } });
    }
    if (at === 'activity') {
      const waiting = new Set(s.queue.map((op) => (op.type === 'put' ? op.buy.id : op.id)));
      return activityView({ buys: buysOf(s), waiting, ready: Boolean(s.files.plan), tile: tiles });
    }
    if (at.startsWith('fund/')) {
      const ticker = at.slice('fund/'.length), waiting = new Set(s.queue.map((op) => (op.type === 'put' ? op.buy.id : op.id)));
      return fundView({
        ticker, result: s.result, figures: s.figures, asOf, prices, plan: s.files.plan ?? [], tile: tiles, detail: s.details[ticker], now: now(), holidays: HOLIDAYS,
        waiting, choice: fundChoice, onDetails: (opener) => openDetails(s, ticker, opener),
      });
    }
    if (at.startsWith('purchase/') && s.files.plan) {
      const id = at.slice('purchase/'.length);
      const existing = id === 'new' ? null : buysOf(s).find((b) => b.id === id) ?? null;
      if (id === 'new' || existing) {
        return purchaseForm({
          buy: existing, plan: s.files.plan, fee: Number(s.files.settings?.fee_per_order_usd) || 0,
          today: s.result?.action[0].today_iso ?? now().toISOString().slice(0, 10),
          draft: id === 'new' ? s.draft : null,
          buys: buysOf(s), holdings: s.files.holdings ?? [],
          close: (ticker) => s.files.prices?.funds?.[ticker]?.at(-1)?.[2] ?? null,
          onSave: (buy) => change({ type: 'put', buy }),
          onDelete: (buyId) => change({ type: 'delete', id: buyId }),
        });
      }
    }
    if (at === 'info') {
      return infoView({
        demo: s.demo, asOf, lastSync: s.sync.at, waiting: s.queue.length,
        token: s.token && meta ? tokenStatus({ savedAt: s.token.savedAt, method: meta.method, now: now() }) : null,
        status: s.files.status ?? null, rulesVersion: RULES_VERSION, commit: COMMIT, advice: DISCLAIMER,
        standalone: install.standalone, busy: s.sync.busy,
        monthly: s.result?.action[0].monthly_usd ?? null,
        appearance: s.appearance, alerts: alertsFor(s),
      }, {
        sync: () => { void sync(); }, lock, replaceToken, showInstall: install.show, setDemo, setAppearance: (choice) => { void setAppearance(choice); },
        turnOnAlerts: () => { void turnOnAlerts(); }, addToCalendar,
      });
    }
    const lastClose = (/** @type {string} */ ticker) => s.files.prices?.funds?.[ticker]?.at(-1)?.[2] ?? null;
    const live = liveUrl(s) ? liveBlock({ plan: s.files.plan ?? [], prices: s.live.prices, error: s.live.at ? s.live.error : null, close: lastClose, now: now(), tile: tiles }) : null;
    return todayView({ result: s.result, asOf, holidays: HOLIDAYS, now: now(), figures: s.figures, livePrices: s.live.prices, tile: tiles, onOrders: (opener) => seeOrders(s, opener), onFund: openFund, families: s.files.sleeves ?? null, live, prices, choice: todayChoice });
  }

  /** Draws the open app. A form in use is left alone unless `all` is set. @param {boolean} [all] */
  function draw(all = true) {
    const s = session;
    if (!s) return;
    const at = route();
    let shell = /** @type {HTMLElement | null} */ (root.querySelector('[data-screen="app"]'));
    if (!shell) {
      // The top bar's glass parts float over the page, and the page is covered behind the status bar; the name
      // itself is the first thing on the page and leaves with it (B, 18 Dec 2026, draft H).
      shell = h('div', { class: 'shell', 'data-screen': 'app' },
        h('div', { class: 'over-top', 'aria-hidden': 'true' }), h('div', { class: 'topbar', 'data-topbar': '' }),
        h('header'), h('ul', { class: 'notices', 'aria-label': 'Notices' }), h('main'), h('div', { class: 'under-bar', 'aria-hidden': 'true' }), h('nav', { class: 'tabs', 'aria-label': 'Main' }));
      show(shell, false);
      all = true;
    }
    sheets.behind = shell;
    const [, bar, header, list, main, under, nav] = /** @type {HTMLElement[]} */ ([...shell.children]);
    if (all || !main.querySelector('form')) fill(main, view(s));
    // A fund's own page is a full page: no name over it and no tab bar under it.
    const fund = main.querySelector(':scope > [data-view="fund"][data-fund]')?.getAttribute('data-fund') ?? null;
    // The planner is a full page too, named beside its back button.
    const plan = main.querySelector(':scope > [data-view="planner"]') !== null;
    shell.dataset.page = fund || plan ? 'fund' : 'tabs';
    under.hidden = nav.hidden = fund !== null || plan;
    fill(header,
      h('div', { class: 'name' }, !fund && !plan && wordmark(), plan && h('h2', { class: 'page-name', text: 'Investment planner' }), s.demo && h('span', { class: 'mark', 'data-demo': '', text: 'Demo data' }), s.sync.busy && h('span', { class: 'mark', text: 'Syncing' })));
    // The bar's floating parts. On Today: the buying notice (B, 18 Dec 2026), which opens the orders sheet, and the
    // overall gain once the headline has gone. On a fund's page: Back, the fund once its own headline has gone, and
    // Add Purchase, which opens the purchase form with this fund chosen.
    const action = s.result?.action[0], onToday = Boolean(main.querySelector(':scope > [data-view="today"]'));
    const notice = action && onToday ? buyNotice(action, HOLIDAYS) : null, pinned = onToday ? pinnedGain(s.figures) : null;
    // On Portfolio the value is pinned once it has gone (the 12b prompt left a pinned figure for the other tabs to 12c).
    const onPortfolio = Boolean(main.querySelector(':scope > [data-view="portfolio"]')), worth = onPortfolio ? pinnedValue(s.figures) : null;
    if (fund) {
      const price = priceNow({ rows: s.files.prices?.funds?.[fund] ?? [], live: s.live.prices[fund], after: s.figures?.last ?? s.files.prices?.asOf ?? null });
      fillBar(bar, {
        left: [backButton(leaveFund), fundCapsule(tileOf(s)(fund, 28), fund, price ? usd(price.price) : '')],
        right: s.files.plan ? addButton(() => { s.draft = { ticker: fund }; location.hash = '#purchase/new'; }) : null,
      });
    } else if (plan) {
      const reset = resetButton(() => { s.planner = { ...openingChoice(), find: s.planner?.find ?? 'value', field: s.planner?.field ?? 'monthly' }; draw(); });
      reset.hidden = !s.planner || !isChanged(s.planner);
      fillBar(bar, { left: [backButton(leaveFund)], right: reset });
    } else {
      fillBar(bar, {
        left: [
          pinned && s.figures && gainCapsule(pinned, (opener) => { if (s.figures) explain(overallBehind(s.figures, { buys: buysOf(s), tile: tileOf(s), onFund: openFund }), opener); }),
          onPortfolio && worth !== null && valueCapsule(worth, (opener) => { if (s.figures) explain(valueBehind(s.figures, priceStamp(s.figures, s.live.prices, now(), s.files.prices?.asOf ?? null).text), opener); }),
        ],
        right: onPortfolio && s.result ? plannerPill(goPlanner) : notice && noticePill(notice, (opener) => seeOrders(s, opener)),
      });
    }
    fill(list, notices(s).map((n) => h('li', { class: n.calm ? 'calm' : null }, icon(n.calm ? 'clock' : 'notice', 18), h('span', { text: n.text }))));
    const dips = s.result?.dips.length ?? 0, current = TABS.some((t) => t.id === at) ? at : at.startsWith('purchase/') ? 'activity' : 'today';
    tabBar(nav, TABS.map((t) => (t.id === 'dips' && dips > 0 ? { ...t, dot: true, dotLabel: `${dips} ${dips === 1 ? 'dip' : 'dips'} open` } : t)), current);
    redrawWindow?.();
    void refreshLive(s);
    // The orders sheet says when the buying session opens and closes: it is drawn again when that changes.
    clearTimeout(sessionTick);
    const changes = sessionNote(now(), HOLIDAYS)?.changesAt;
    if (changes) sessionTick = setTimeout(() => { if (session && !gate) draw(false); }, Math.max(1000, Date.parse(changes) - now().getTime() + 1000));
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
      figures: null, draft: null, alertError: null, live: { prices: {}, error: null, at: 0, busy: false },
      appearance: rememberedAppearance(), details: {},
      sync: { busy: false, again: false, at: last?.at ?? null, offline: false, error: null, problems: [] },
    };
    // the last live prices read, shown at once with their own time until the sheet is read again (B, 18 Dec 2026); a
    // price that traded before the latest stored close does not count, so an old reading changes nothing
    const lastLive = demo ? null : await store.get('live');
    if (liveUrl(s) && lastLive && typeof lastLive.prices === 'object' && lastLive.prices !== null) s.live.prices = lastLive.prices;
    work(s);
    await settlePrefs(s);
    if (!demo) await readDevice();
    return s;
  }

  /**
   * The settings in use: the appearance (a choice still waiting to be sent, else the one in prefs.json, else dark)
   * and each fund's details (the file's, with the changes still waiting to be sent).
   * @param {Session} s
   */
  async function settlePrefs(s) {
    const waiting = s.demo ? null : await readPendingPrefs(s.store);
    s.details = detailsInUse(s.files.prefs?.fundDetails, waiting?.fundDetails);
    if (s.demo) return;   // the demo keeps the appearance on this phone only
    s.appearance = asAppearance(waiting?.appearance ?? s.files.prefs?.appearance);
    applyAppearance(s.appearance);
  }

  /**
   * Dark, light, or the iPhone's own. Kept in prefs.json; the demo keeps it on this phone only.
   * @param {'dark' | 'light' | 'auto'} choice
   */
  async function setAppearance(choice) {
    const s = session;
    if (!s) return;
    s.appearance = choice;
    applyAppearance(choice);
    if (!s.demo) await queuePrefs(s.store, { appearance: choice });
    draw();
    void sync();
  }

  // ---------- live prices (B, 16 Dec 2026) ----------

  /** How often the sheet is read, and how soon a read that failed is tried again. */
  const LIVE_EVERY_MS = 120000, LIVE_RETRY_MS = 15000;

  /** The sheet's address, from prefs.json; none in the demo. @param {Session} s */
  const liveUrl = (s) => (s.demo ? null : s.files.prefs?.livePricesUrl ?? null);

  /**
   * Reads the sheet again when the last reading is more than two minutes old: Google refreshes it about every five. A
   * read that fails, or finds no price, keeps the last good prices, which show their own time, and is tried again in
   * 15 seconds (B, 18 Dec 2026). A good reading is kept in the offline copy for the next opening.
   * @param {Session} s
   */
  async function refreshLive(s) {
    const url = liveUrl(s);
    if (!url || s.live.busy || now().getTime() - s.live.at < LIVE_EVERY_MS) return;
    s.live.busy = true;
    let failed = false;
    try {
      const { prices } = await fetchLive(url, { signal: s.stop.signal });
      failed = Object.keys(prices).length === 0;
      s.live = { ...s.live, prices: failed ? s.live.prices : prices, error: failed ? 'Live prices could not be read just now.' : null };
    } catch {
      failed = true;
      s.live = { ...s.live, error: 'Live prices could not be read just now.' };
    }
    s.live.at = now().getTime() - (failed ? LIVE_EVERY_MS - LIVE_RETRY_MS : 0);
    s.live.busy = false;
    if (failed) setTimeout(() => { if (session === s && !gate && document.visibilityState === 'visible') void refreshLive(s); }, LIVE_RETRY_MS);
    else if (!s.demo) s.store.set('live', { prices: s.live.prices }).catch(() => { /* the next opening reads the sheet */ });
    // the value, the gain and the moves follow the prices just read, or fall back to the closes when none could be
    if (s.result) {
      try { s.figures = liveFigures(s.files, buysOf(s), liveUrl(s) ? s.live.prices : {}); } catch { /* the figures already shown stand */ }
    }
    if (session === s && !gate) draw(false);
  }
  setInterval(() => { if (session && !gate && document.visibilityState === 'visible') void refreshLive(session); }, 60000);

  // ---------- alerts ----------

  /** What this phone says about notifications now: whether it can, whether it was allowed, and its subscription. */
  let device = { supported: false, permission: 'default', endpoint: /** @type {string | null} */ (null) };

  async function readDevice() {
    const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    let endpoint = null;
    if (supported) {
      try { endpoint = (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription())?.endpoint ?? null; } catch { /* no subscription to read */ }
    }
    device = { supported, permission: supported ? Notification.permission : 'default', endpoint };
  }

  /** @param {Session} s */
  function alertsFor(s) {
    if (s.demo) return null;
    const status = alertStatus({
      hasKey: Boolean(PUSH_PUBLIC_KEY), supported: device.supported, standalone: install.standalone, ios: install.ios,
      permission: device.permission, deviceEndpoint: device.endpoint, stored: s.files.push ?? null, gone: s.files.alerts?.push?.gone ?? null,
    });
    return { ...status, previews: ['on', 'off', 'expired'].includes(status.state), error: s.alertError };
  }

  /**
   * The tap on Turn On Alerts. Permission is asked for first, from this tap; the subscription then waits in the
   * queue like a purchase does, and is written at the next sync.
   */
  async function turnOnAlerts() {
    const s = session;
    if (!s || s.demo) return;
    s.alertError = null;
    try {
      const expired = alertsFor(s)?.state === 'expired';
      const record = await turnOn({
        requestPermission: () => Notification.requestPermission(),
        // after the job saw the subscription end, the phone may still hold it: it is dropped so that a new one is made
        dropOld: expired ? async () => (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe() : undefined,
        subscribe: async () => (await navigator.serviceWorker.ready).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: /** @type {BufferSource} */ (serverKey(PUSH_PUBLIC_KEY)) }),
        tokenExpiresOn: s.token && meta ? tokenStatus({ savedAt: s.token.savedAt, method: meta.method, now: now() }).expiresOn : null,
        now: now().toISOString(),
      });
      await queuePush(s.store, record);
      s.files.push = record;
    } catch (e) {
      s.alertError = e instanceof Error ? e.message : String(e);
    }
    await readDevice();
    if (session === s) { draw(); void sync(); }
  }

  /** Hands over the calendar file; the phone offers to add it to Calendar. */
  function addToCalendar() {
    const url = URL.createObjectURL(new Blob([buyingWindowIcs()], { type: 'text/calendar' }));
    const link = h('a', { href: url, download: FILE_NAME });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  async function openDemo() {
    const store = memoryStore();
    const files = demoFiles(now());
    for (const { name } of FILES) await store.set(`file:${name}`, { etag: null, sha: '', value: files[name] });
    session = await open(store, true);
    draw();
  }

  /**
   * The app opens on Today, whatever screen it was closed on, but a tap on a dip alert opens Dips (B, 17 Dec 2026). The
   * alert's address ends in #dip-alert, which the app never sets itself, so a screen left open is never mistaken for it.
   */
  function goToday() {
    if (location.hash === DIP_TAP) history.replaceState(null, '', location.pathname + location.search + '#dips');
    else if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }

  /** @param {Store} store */
  async function enter(store) {
    session = await open(store, false);
    goToday();
    if (!session.token) { showToken(); return; }
    draw();
    void sync();
  }

  /** Ends a session: nothing of it stays in use or on screen, and its requests to GitHub stop where they are. */
  function end() {
    closeSheets();
    clearTimeout(sessionTick);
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
        // The weekly summary reports when the token ends, from the file the phone keeps beside its subscription.
        if (s.files.push?.subscription && meta) {
          const record = { ...s.files.push, tokenExpiresOn: tokenStatus({ savedAt, method: meta.method, now: now() }).expiresOn };
          await queuePush(s.store, record);
          s.files.push = record;
        }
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
    // The figures on screen belong to the session that just ended: they go before the next one is drawn.
    show(h('main', { class: 'gate' }, wordmark()), true);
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
        await settlePrefs(s);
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
   * @param {boolean} [stay]  keep the screen where it is: an order ticked on the Orders sheet
   */
  async function change(op, stay = false) {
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
    s.draft = null;
    if (!stay) location.hash = '#activity';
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
    applyAppearance(rememberedAppearance());   // the chosen colors, before anything is unlocked
    followSystem(() => session?.appearance ?? rememberedAppearance());
    watchBackground({ lock }); // first, so that on return the lock is decided before the cover goes
    addEventListener('online', () => { void sync(); });
    document.addEventListener('visibilitychange', () => {
      cover(document.visibilityState === 'hidden');
      if (document.visibilityState === 'visible') void sync();
    });
    // One screen gives way to the next at once. A view transition was tried and taken out on 12 Dec 2026: see
    // scripts/test/motion.test.mjs.
    addEventListener('hashchange', () => {
      if (gate) return;   // while locked, the alert's address waits for goToday after the unlock
      // a tap on a dip alert while the app is open and unlocked
      if (location.hash === DIP_TAP) history.replaceState(null, '', location.pathname + location.search + '#dips');
      closeSheets(); draw();
      // Back from a fund's page returns to where the screen it was opened from was left; any other change of screen
      // starts at its top.
      const at = route(), onFund = at.startsWith('fund/') || at === 'planner';
      window.scrollTo(0, fundFrom && !onFund && at === fundFrom.route ? fundFrom.y : 0);
      if (!onFund) fundFrom = null;
    });
    try { history.scrollRestoration = 'manual'; } catch { /* the browser keeps its own */ }
    watchBar();
    let demo = demoInAddress();
    if (demo === null) { try { demo = localStorage.getItem(DEMO_FLAG) === '1'; } catch { demo = false; } }
    await (demo ? openDemo() : begin());
  }

  return { start };
}
