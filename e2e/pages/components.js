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
import { tile, fundId } from '/portfolio-app/app/js/views/tile.js';
import { fundChart } from '/portfolio-app/app/js/views/pricechart.js';
import { fundRanges } from '/portfolio-app/app/js/figures.js';
import { detailsForm } from '/portfolio-app/app/js/views/details.js';
import { MARK_NAMES } from '/portfolio-app/app/js/marks.js';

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
/** A fund's tile, as the app draws it from the data files. @param {string} t @param {number} [size] */
const tileOf = (t, size) => tile(t, { badges: files.badges, details: files.prefs.fundDetails, plan: files.plan }, size);

/** @param {string} name @param {...(Node | Node[] | null)} children */
const kase = (name, ...children) => h('section', { 'data-case': name }, h('h3', { text: name }), children);

// Rolling number: the button changes the figure, so the roll can be seen and tested.
const hero = h('span', { class: 't-hero', 'data-hero': '' });
const values = [summary.total, summary.total + 174.85, 99.5];
let shown = 0;
roll(hero, usd(values[0], 0), 'hero');   // whole dollars, as on Today and Portfolio

/** What the tests read back after marking orders filled, after "Edit", after a fund's card is tapped, after a day is held on a price line, and after fund details are saved. */
const filled = /** @type {any[]} */ ([]), edited = /** @type {string[]} */ ([]), opened = /** @type {string[]} */ ([]), read = /** @type {any[]} */ ([]), saved = /** @type {any[]} */ ([]);
Object.assign(window, { filled, edited, opened, read, saved, sheetClosed: 0 });

/** @param {Event} e */
function seeOrders(e) {
  const view = ordersView({
    month: 'February', asOf: files.prices.asOf,
    window: dayMarks({ today: action.today_iso, holidays: HOLIDAYS, session: { state: 'before', text: 'Opens today at 18:30, Muscat time.' } }),
    size: (asks) => { const r = compute(files, buys, NOW, asks).result; return { orders: r.buy_plan, total: r.order_total[0], monthAmount: r.action[0].plan_usd }; },
    close,
    tile: tileOf,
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
  kase('targets', h('ul', { class: 'fund-list' }, result.positions.map((p) => fundCard({ p, tile: tileOf(p.ticker, 40), scale, onOpen: () => { opened.push(p.ticker); } })))),
  kase('value-line', valueLine(series, 'Portfolio value since the first purchase, with a mark on each purchase'), chartSpan(day(series.points[0]?.date), day(series.points.at(-1)?.date))),
  kase('projection', projectionBand(result.projection, 'Projected value over 20 years: a band from the low to the high outcome around the middle one')),
  // every tile the demo has, one for a fund the data gives no color and no mark, the same tiles as they sit on an ink
  // card, each size a tile is drawn at, and every mark of the set
  kase('tiles', h('div', { class: 'tile-sheet' }, [...Object.keys(files.badges.funds), 'NEWF'].map((t) => fundId(tileOf(t), t, files.plan.find((/** @type {{ ticker: string }} */ p) => p.ticker === t)?.label))),
    h('div', { class: 'card ink-card tile-sheet', 'data-on': 'ink' }, Object.keys(files.badges.funds).map((t) => tileOf(t))),
    h('div', { class: 'tile-sheet', 'data-sizes': '' }, [28, 30, 36, 40, 44, 48].map((size) => tileOf('DEMA', size))),
    h('div', { class: 'tile-sheet', 'data-marks': '' }, MARK_NAMES.map((name) => tile('MARK', { badges: { funds: { MARK: { color: 'indigo' } } }, details: { MARK: { mark: name } } }, 44)))),
  // a fund's price line, with its purchases and its average cost; the same fund with a week of closes
  kase('price-line', fundChart({ ticker: 'DEMA', rows: files.prices.funds.DEMA, ranges: fundRanges(files.prices.funds.DEMA, HOLIDAYS), buys, average: result.positions.find((p) => p.ticker === 'DEMA')?.avg_price ?? null, onRead: (row) => { read.push(row); } })),
  kase('price-line-short', fundChart({ ticker: 'DEMA', rows: files.prices.funds.DEMA.slice(-4), ranges: fundRanges(files.prices.funds.DEMA.slice(-4), HOLIDAYS), buys: [] })),
  // fund details: the marks to choose from, and the yearly cost
  kase('details', h('div', { class: 'card' }, detailsForm({ ticker: 'DEMA', hue: 'blue', mark: 'globe', detail: files.prefs.fundDetails.DEMA, onSave: async (detail) => { saved.push(detail); } }))),
  kase('tabs', nav),
);
document.documentElement.setAttribute('data-ready', '');
