// The components test page: each component by itself, with the demo's made-up funds. Not part of the app.
// ?now= sets the moment the demo is worked out from; ?scheme=light shows the light color scheme.
import { h } from '/portfolio-app/app/js/dom.js';
import { demoFiles } from '/portfolio-app/app/js/demo.js';
import { compute, HOLIDAYS } from '/portfolio-app/app/js/model.js';
import { valueSeries } from '/portfolio-app/app/js/chart.js';
import { usd, day } from '/portfolio-app/app/js/format.js';
import { decisionHeader } from '/portfolio-app/app/js/views/header.js';
import { dipCard } from '/portfolio-app/app/js/views/gauge.js';
import { targetRow, barScale } from '/portfolio-app/app/js/views/bars.js';
import { sparkline, valueLine, projectionBand, chartSpan } from '/portfolio-app/app/js/views/charts.js';
import { roll } from '/portfolio-app/app/js/views/roll.js';
import { tabLinks } from '/portfolio-app/app/js/views/tabbar.js';
import { openSheet } from '/portfolio-app/app/js/views/sheet.js';
import { ordersView } from '/portfolio-app/app/js/views/tickets.js';
import { badge } from '/portfolio-app/app/js/views/badge.js';

const query = new URLSearchParams(location.search);
const NOW = query.get('now') ?? '2027-02-02T09:00:00Z';
if (query.get('scheme') === 'light') document.documentElement.setAttribute('data-scheme', 'light');
// ?logos=on gives three demo funds a made-up issuer domain and the file a made-up key; ?logos=off keeps them and
// turns the Settings switch off. Without it the file is the demo's own, which can ask the logo service nothing.
const logoMode = query.get('logos');

const files = demoFiles(NOW);
if (logoMode) {
  files.badges = { logos: { key: 'pk_' + 'componentpage01' }, funds: { ...files.badges.funds } };
  for (const [t, domain] of [['DEMA', 'issuer-a.example'], ['DEMB', 'issuer-b.example'], ['DEMC', 'issuer-c.example']]) files.badges.funds[t] = { ...files.badges.funds[t], domain };
}
const logos = logoMode ? { on: logoMode === 'on', online: navigator.onLine } : null;
/** The purchases, with the orders ticked on this page added as they fill. */
let buys = [...files.buys];
const { result } = compute(files, buys, NOW);
const action = result.action[0], summary = result.summary[0];
const series = valueSeries({ plan: files.plan, prices: files.prices, holdings: files.holdings ?? [], buys });
const close = (/** @type {string} */ t) => files.prices.funds[t]?.at(-1)?.[2] ?? null;

/** @param {string} name @param {...(Node | Node[] | null)} children */
const kase = (name, ...children) => h('section', { 'data-case': name }, h('h3', { text: name }), children);

// Rolling number: the button changes the figure, so the roll can be seen and tested.
const hero = h('span', { class: 't-hero', 'data-hero': '' });
const values = [summary.total, summary.total + 174.85, 99.5];
let shown = 0;
roll(hero, usd(values[0]));

/** What the tests read back after ticking orders. */
const filled = /** @type {any[]} */ ([]);
Object.assign(window, { filled, sheetClosed: 0 });

/** @param {Event} e */
function seeOrders(e) {
  const view = ordersView({
    month: 'February', asOf: files.prices.asOf,
    size: (asks) => { const r = compute(files, buys, NOW, asks).result; return { orders: r.buy_plan, total: r.order_total[0] }; },
    close,
    badge: (ticker) => badge(ticker, files.badges, { size: 36, logos }),
    onFilled: (order) => {
      filled.push({ ticker: order.ticker, shares: order.shares, limit: order.limit });
      buys = [...buys, { id: `page-${order.ticker}`, ticker: order.ticker, date: action.today_iso, shares: order.shares, price: order.limit, fee: action.fee_usd }];
    },
    onUnfilled: (ticker) => {
      filled.splice(filled.findIndex((f) => f.ticker === ticker), 1);
      buys = buys.filter((b) => b.id !== `page-${ticker}`);
    },
  });
  openSheet({ title: 'February orders', content: view, behind: document.getElementById('cases'), opener: /** @type {HTMLElement} */ (e.currentTarget), id: 'orders', onClose: () => { /** @type {any} */ (window).sheetClosed += 1; } });
}

const scale = barScale(result.positions);
document.getElementById('cases')?.append(
  kase('header-buy', decisionHeader({ date: 'Tuesday, February 2', pricesFrom: `Prices from ${day(files.prices.asOf)}`, decision: 'Buy now', detail: `${result.buy_plan.length} orders, ${usd(result.order_total[0].spend + result.order_total[0].fees, 0)} with fees.`, today: action.today_iso, holidays: HOLIDAYS }),
    h('button', { type: 'button', class: 'primary', 'data-open': 'orders', text: 'See Orders', onclick: seeOrders })),
  kase('hero', h('p', null, hero), h('button', { type: 'button', 'data-next': '', text: 'Next Figure', onclick: () => { shown = (shown + 1) % values.length; roll(hero, usd(values[shown])); } })),
  kase('sparkline', sparkline(series.points.slice(-30).map((p) => p.value), 'Portfolio value over the last 30 trading days'), chartSpan(day(series.points.at(-30)?.date), day(series.points.at(-1)?.date))),
  kase('dips', h('div', { class: 'dip-cards' }, result.dips.map((d) => dipCard(d, { href: '#dips', badge: badge(d.ticker, files.badges, { logos }) })))),
  kase('targets', h('ul', { class: 'targets' }, result.positions.map((p) => targetRow({ name: p.ticker, detail: p.label, weight: p.weight, target: p.target, gapUsd: p.gap_usd, scale, badge: badge(p.ticker, files.badges, { logos }) })))),
  kase('value-line', valueLine(series, 'Portfolio value since the first purchase, with a mark on each purchase'), chartSpan(day(series.points[0]?.date), day(series.points.at(-1)?.date))),
  kase('projection', projectionBand(result.projection, 'Projected value over 20 years: a band from the low to the high outcome around the middle one')),
  kase('badges', h('div', { class: 'badge-sheet' }, [...Object.keys(files.badges.funds), 'NEWF'].map((t) => badge(t, files.badges, { size: 52, logos })))),
  kase('tabs', h('nav', { class: 'tabs', 'aria-label': 'Main' }, tabLinks([
    { id: 'today', label: 'Today', icon: 'today', href: '#today' },
    { id: 'portfolio', label: 'Portfolio', icon: 'portfolio', href: '#portfolio' },
    { id: 'dips', label: 'Dips', icon: 'dips', href: '#dips', dot: result.dips.length > 0, dotLabel: `${result.dips.length} dips open` },
    { id: 'activity', label: 'Activity', icon: 'activity', href: '#activity' },
    { id: 'info', label: 'Info', icon: 'info', href: '#info' },
  ], 'today'))),
);
document.documentElement.setAttribute('data-ready', '');
