// The components test page: each component by itself, with the demo's made-up funds. Not part of the app.
// ?now= sets the moment the demo is worked out from; ?scheme=light shows the light color scheme.
import { h } from '/portfolio-app/app/js/dom.js';
import { demoFiles } from '/portfolio-app/app/js/demo.js';
import { compute, HOLIDAYS } from '/portfolio-app/app/js/model.js';
import { valueSeries } from '/portfolio-app/engine/moves.js';
import { usd, day } from '/portfolio-app/app/js/format.js';
import { dayMarks } from '/portfolio-app/app/js/views/daymarks.js';
import { dipSteps, stepsLine } from '/portfolio-app/app/js/views/gauge.js';
import { barScale } from '/portfolio-app/app/js/views/bars.js';
import { fundCard } from '/portfolio-app/app/js/views/families.js';
import { gainChart, valueLine, projectionBand, chartSpan } from '/portfolio-app/app/js/views/charts.js';
import { roll } from '/portfolio-app/app/js/views/roll.js';
import { tabBar } from '/portfolio-app/app/js/views/tabbar.js';
import { openSheet } from '/portfolio-app/app/js/views/sheet.js';
import { ordersView } from '/portfolio-app/app/js/views/tickets.js';
import { pill, fundId } from '/portfolio-app/app/js/views/pill.js';

const query = new URLSearchParams(location.search);
const NOW = query.get('now') ?? '2027-02-02T09:00:00Z';
if (query.get('scheme') === 'light') document.documentElement.setAttribute('data-scheme', 'light');

const files = demoFiles(NOW);
/** The purchases, with the orders marked filled on this page added as they fill. */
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
roll(hero, usd(values[0], 0), 'hero');   // whole dollars, as on Today and Portfolio

/** What the tests read back after marking orders filled, and after "Edit". */
const filled = /** @type {any[]} */ ([]), edited = /** @type {string[]} */ ([]);
Object.assign(window, { filled, edited, sheetClosed: 0 });

/** @param {Event} e */
function seeOrders(e) {
  const view = ordersView({
    month: 'February', asOf: files.prices.asOf,
    window: dayMarks({ today: action.today_iso, holidays: HOLIDAYS, session: { state: 'before', text: 'Opens today at 18:30, Muscat time.' } }),
    size: (asks) => { const r = compute(files, buys, NOW, asks).result; return { orders: r.buy_plan, total: r.order_total[0], monthAmount: r.action[0].plan_usd }; },
    close,
    pill: (ticker) => pill(ticker, files.badges),
    onEdit: (ticker) => { edited.push(ticker); },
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
/** The five tabs, and the bar the tests move from one to the next. */
const TABS = /** @type {import('/portfolio-app/app/js/views/tabbar.js').Tab[]} */ ([
  { id: 'today', label: 'Today', icon: 'today', href: '#today' },
  { id: 'portfolio', label: 'Portfolio', icon: 'portfolio', href: '#portfolio' },
  { id: 'dips', label: 'Dips', icon: 'dips', href: '#dips', dot: result.dips.length > 0, dotLabel: `${result.dips.length} dips open` },
  { id: 'activity', label: 'Activity', icon: 'activity', href: '#activity' },
  { id: 'info', label: 'Info', icon: 'info', href: '#info' },
]);
const nav = h('nav', { class: 'tabs', 'aria-label': 'Main' });
const showTab = () => tabBar(nav, TABS, TABS.find((t) => t.href === location.hash)?.id ?? 'today');
showTab();
addEventListener('hashchange', showTab);
/** What the gain line was last told, for the tests. */
const ranges = /** @type {string[]} */ ([]);
Object.assign(window, { ranges });

document.getElementById('cases')?.append(
  // the buying window as the orders sheet draws it: while a buy is due, and next month's once the month is done
  kase('window', dayMarks({ today: action.today_iso, holidays: HOLIDAYS, session: { state: 'open', text: 'Open now until 20:15, Muscat time.' } }),
    dayMarks({ today: action.today_iso, holidays: HOLIDAYS, month: '2027-03', quiet: true }),
    h('button', { type: 'button', class: 'primary', 'data-open': 'orders', text: 'See Orders', onclick: seeOrders })),
  kase('hero', h('p', null, hero), h('button', { type: 'button', 'data-next': '', text: 'Next Figure', onclick: () => { shown = (shown + 1) % values.length; roll(hero, usd(values[shown], 0), 'hero'); } })),
  kase('gain-line', gainChart({ points: series.points, onRange: (range) => { ranges.push(range); } })),
  kase('gain-line-short', gainChart({ points: series.points.slice(0, 6) })),
  kase('steps', ...result.dips.map((d) => h('div', { class: 'card', 'data-steps-for': d.ticker }, dipSteps(d), h('p', { class: 'steps-line', text: stepsLine(d) })))),
  kase('targets', h('ul', { class: 'fund-list' }, result.positions.map((p) => fundCard({ p, pill: pill(p.ticker, files.badges), scale, behind: () => ({ title: p.ticker, inputs: [] }) })))),
  kase('value-line', valueLine(series, 'Portfolio value since the first purchase, with a mark on each purchase'), chartSpan(day(series.points[0]?.date), day(series.points.at(-1)?.date))),
  kase('projection', projectionBand(result.projection, 'Projected value over 20 years: a band from the low to the high outcome around the middle one')),
  // every pill the demo has, one the data gives no color, and the same pills as they sit on an ink card
  kase('pills', h('div', { class: 'pill-sheet' }, [...Object.keys(files.badges.funds), 'NEWF'].map((t) => fundId(pill(t, files.badges), files.plan.find((/** @type {{ ticker: string }} */ p) => p.ticker === t)?.label))),
    h('div', { class: 'card ink-card pill-sheet', 'data-on': 'ink' }, Object.keys(files.badges.funds).map((t) => pill(t, files.badges)))),
  kase('tabs', nav),
);
document.documentElement.setAttribute('data-ready', '');
