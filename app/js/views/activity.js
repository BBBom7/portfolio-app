/**
 * Activity: the purchases as a timeline with monthly totals, and the form that adds or edits one. In the look of
 * 18 Dec 2026 (draft G): "Add Purchase" a quiet button beside the title, each month a heading with its total, and one
 * card a purchase (B, 13 Dec 2026), which opens it.
 *
 * @module app/views/activity
 */
import { h } from '../dom.js';
import { usd, shares, day, dayShort } from '../format.js';
import { newId, purchaseProblem } from '../merge.js';
import { figure } from './figure.js';
import { beforeOf, orderFromRow, afterLine, boughtLine, farFromClose } from '../from-ibkr.js';

/** @import { StoredBuy } from '../merge.js' */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** What a purchase cost, fee included. @param {StoredBuy} b */
const cost = (b) => (Number(b.shares) || 0) * (Number(b.price) || 0) + (Number(b.fee) || 0);

/**
 * A purchase as its row says it: the day, then the shares, the price and the fee. The year is in the month's
 * heading, and how the purchase was recorded is in the purchase itself.
 * @param {StoredBuy} b
 * @returns {{ day: string, detail: string }}
 */
export function purchaseLines(b) {
  const n = Number(b.shares);
  return {
    day: /^\d{4}-\d{2}-\d{2}/.test(String(b.date ?? '')) ? dayShort(String(b.date)) : '',
    detail: `${shares(n)} ${n === 1 ? 'share' : 'shares'} at ${usd(Number(b.price))} \u00b7 fee ${usd(Number(b.fee) || 0)}`,
  };
}

/**
 * The purchases by month, the latest month and the latest purchase first.
 * @param {StoredBuy[]} buys
 * @returns {Array<{ ym: string, title: string, total: number, buys: StoredBuy[] }>}
 */
export function byMonth(buys) {
  const sorted = [...buys].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  /** @type {Array<{ ym: string, title: string, total: number, buys: StoredBuy[] }>} */
  const out = [];
  for (const b of sorted) {
    const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(String(b.date ?? ''));
    const ym = m && MONTHS[Number(m[2]) - 1] ? `${m[1]}-${m[2]}` : '';
    let group = out.find((g) => g.ym === ym);
    if (!group) { group = { ym, title: m && ym ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}` : 'No Date', total: 0, buys: [] }; out.push(group); }
    group.buys.push(b);
    group.total += cost(b);
  }
  // purchases whose date cannot be read come last, whatever their date says
  return [...out.filter((g) => g.ym), ...out.filter((g) => !g.ym)];
}

/**
 * @param {object} o
 * @param {StoredBuy[]} o.buys       the purchases, waiting ones included
 * @param {Set<string>} o.waiting    ids not yet stored on GitHub
 * @param {boolean} o.ready          whether the plan is loaded, so a purchase can be added
 * @param {(ticker: string, size?: number) => Node | null} o.tile
 * @returns {HTMLElement}
 */
export function activityView({ buys, waiting, ready, tile }) {
  return h('section', { 'data-view': 'activity' },
    h('div', { class: 'title-row' },
      h('h2', { class: 'screen-title', text: 'Activity' }),
      ready && h('a', { class: 'button quiet-button', href: '#purchase/new', 'data-add': '', text: 'Add Purchase' })),
    byMonth(buys).map((g) => h('section', { class: 'month', 'data-month': g.ym },
      h('div', { class: 'month-head' },
        h('h3', { text: g.title }),
        figure(usd(g.total), () => ({
          title: g.title,
          inputs: [...g.buys.map((b) => /** @type {[string, string]} */ ([`${day(b.date)} ${b.ticker}`, usd(cost(b))])), ['Total, fees included', usd(g.total)]],
          note: 'Every purchase dated in the month, dip bonuses included.',
          rule: 'month',
        }), { id: `month-${g.ym}`, class: 'strong' })),
      h('ul', { class: 'purchases' }, g.buys.map((b) => {
        const lines = purchaseLines(b);
        // the fund's tile sits in the row's first line, where its pill was, so the line of details keeps the row's width
        const inside = [
          h('span', { class: 'fund-names' },
            h('span', { class: 'purchase-top' }, tile(String(b.ticker), 28), h('strong', { class: 'ticker', 'data-ticker': String(b.ticker), text: String(b.ticker) }), lines.day && h('span', { class: 'purchase-day', text: lines.day })),
            h('span', { class: 'quiet small purchase-detail', text: lines.detail })),
          h('span', { class: 'purchase-side' },
            h('strong', { text: usd(cost(b)) }),
            b.id && waiting.has(b.id) && h('span', { class: 'mark', text: 'Waiting to sync' })),
        ];
        // The whole row opens the purchase. One read from an old file with no id cannot be opened, and is only shown.
        return h('li', { 'data-purchase': b.id ?? '' }, b.id ? h('a', { class: 'purchase-row', href: `#purchase/${b.id}` }, inside) : h('div', { class: 'purchase-row' }, inside));
      })))));
}

/**
 * The purchase form (21 Dec 2026). It opens on "From IBKR": the owner copies the fund's Position and Cost Basis from
 * IBKR's Holdings row and the order is worked out from what is already recorded, so the totals match IBKR's row.
 * "One order" keeps the shares and the price. Both show what IBKR's row should then read. "Dip bonus" is the one
 * kind that changes anything: a dip bonus is left out of the month's buying.
 * @param {object} o
 * @param {StoredBuy | null} o.buy            the purchase being edited, or null for a new one
 * @param {Array<{ ticker: string, label?: string }>} o.plan
 * @param {number} o.fee                      the usual fee, for a new purchase
 * @param {string} o.today                    YYYY-MM-DD
 * @param {{ ticker?: string, how?: string } | null} [o.draft]  what a new purchase starts with: "I Bought Some" on a dip
 * @param {StoredBuy[]} [o.buys]              every purchase, for what is recorded before this one
 * @param {Array<{ ticker?: unknown, shares?: unknown }>} [o.holdings]  shares held before any recorded purchase
 * @param {(ticker: string) => number | null} [o.close]  the fund's latest stored close
 * @param {(buy: StoredBuy & { id: string }) => Promise<void>} o.onSave
 * @param {(id: string) => Promise<void>} o.onDelete
 * @returns {HTMLElement}
 */
export function purchaseForm({ buy, plan, fee, today, draft = null, buys = [], holdings = [], close = () => null, onSave, onDelete }) {
  /** @param {string} id @param {string} label @param {HTMLElement} control @param {HTMLElement | null} [note] */
  const field = (id, label, control, note = null) => { control.id = id; return h('div', { class: 'field' }, h('label', { for: id, text: label }), control, note); };
  /** @param {Record<string, any>} props @returns {HTMLInputElement} */
  const input = (props) => /** @type {HTMLInputElement} */ (h('input', props));
  /** @param {unknown} value */
  const number = (value) => input({ type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: value ?? '', oninput: () => draw() });
  const date = input({ type: 'date', max: today, value: buy?.date ?? today, required: true });
  const fund = /** @type {HTMLSelectElement} */ (h('select', { required: true, onchange: () => { prefill(); draw(); } }, plan.map((p) => h('option', { value: p.ticker, selected: p.ticker === (buy?.ticker ?? draft?.ticker), text: p.label ? `${p.ticker} ${p.label}` : p.ticker }))));
  const position = number(''), costBasis = number('');
  const count = number(buy?.shares), price = number(buy?.price), fees = number(buy?.fee ?? fee);
  const posNote = h('p', { class: 'field-note' }), costNote = h('p', { class: 'field-note' });
  const bonus = input({ type: 'checkbox', role: 'switch', id: 'p-bonus', checked: (buy?.how ?? draft?.how) === 'bonus' });
  const kept = buy?.how === 'filled' ? 'filled' : 'manual';
  const bought = h('strong'), after = h('p', { class: 'quiet small' }), far = h('p', { class: 'field-note' });
  const worked = h('div', { class: 'worked', 'data-worked': '', hidden: true }, bought, after, far);
  const alert = h('p', { class: 'alert', role: 'alert' });
  // One id for the life of this form, so a second tap on Save is the same purchase, not another one.
  const id = buy?.id ?? newId();
  const exceptId = buy?.id ?? null;
  const save = /** @type {HTMLButtonElement} */ (h('button', { type: 'submit', class: 'primary', text: 'Save' }));
  let saving = false;
  /** @type {'ibkr' | 'order'} */
  let mode = 'ibkr';

  const fromRow = h('div', { class: 'field-group', 'data-mode': 'ibkr' },
    field('p-position', 'IBKR Position', position, posNote), field('p-cost', 'IBKR Cost Basis', costBasis, costNote));
  const oneOrder = h('div', { class: 'field-group', 'data-mode': 'order', hidden: true },
    field('p-shares', 'Shares', count), field('p-price', 'Price', price));
  const modes = /** @type {const} */ ([['ibkr', 'From IBKR'], ['order', 'One order']]).map(([key, text]) =>
    /** @type {HTMLButtonElement} */ (h('button', { type: 'button', 'data-entry': key, 'aria-pressed': String(key === mode), text, onclick: () => setMode(key) })));

  /** @param {'ibkr' | 'order'} next */
  function setMode(next) {
    mode = next;
    for (const b of modes) b.setAttribute('aria-pressed', String(b.dataset.entry === mode));
    fromRow.hidden = mode !== 'ibkr';
    oneOrder.hidden = mode !== 'order';
    alert.textContent = '';
    draw();
  }

  /** Editing: the two fields start at the fund's totals with this purchase, so only what differs from IBKR is typed. */
  function prefill() {
    if (!buy) { position.value = ''; costBasis.value = ''; return; }
    if (fund.value !== buy.ticker) { position.value = ''; costBasis.value = ''; return; }
    const all = beforeOf(fund.value, buys, holdings, null);
    position.value = String(all.shares);
    costBasis.value = all.cost.toFixed(2);
  }

  const num = (/** @type {HTMLInputElement} */ el) => (el.value === '' ? NaN : Number(el.value));
  const feeNow = () => (fees.value === '' ? 0 : Number(fees.value));

  /** @returns {{ shares: number, price: number, fee: number } | { problem: string }} */
  function order() {
    if (mode === 'order') return { shares: num(count), price: num(price), fee: feeNow() };
    return orderFromRow({ ticker: fund.value, position: num(position), costBasis: num(costBasis), fee: feeNow(), buys, holdings, exceptId });
  }

  /** The notes and the worked card, as the fields stand. Nothing is shown until there is something to show. */
  function draw() {
    const before = beforeOf(fund.value, buys, holdings, exceptId);
    posNote.textContent = `Before this purchase: ${shares(before.shares)} ${before.shares === 1 ? 'share' : 'shares'}`;
    costNote.textContent = `Before this purchase: ${usd(before.cost)}`;
    const o = order();
    const ok = !('problem' in o) && o.shares > 0 && o.price > 0 && Number.isFinite(o.fee);
    worked.hidden = !ok;
    if (!ok || 'problem' in o) return;
    const total = Math.round((before.cost + o.shares * o.price + o.fee) * 100) / 100;
    bought.textContent = mode === 'ibkr' ? boughtLine(o) : '';
    bought.hidden = mode !== 'ibkr';
    after.textContent = afterLine(fund.value, Number((before.shares + o.shares).toFixed(6)), total);
    far.textContent = farFromClose(o.price, close(fund.value)) ?? '';
    far.hidden = !far.textContent;
  }

  const form = /** @type {HTMLFormElement} */ (h('form', { novalidate: true },
    h('div', { class: 'pick-row' }, h('div', { class: 'pick', role: 'group', 'aria-label': 'Entry' }, modes)),
    field('p-date', 'Date', date), field('p-fund', 'Fund', fund),
    fromRow, oneOrder,
    field('p-fee', 'Fee', fees),
    h('label', { class: 'switch-row', for: 'p-bonus' },
      h('span', null, h('strong', { text: 'Dip bonus' }), h('span', { class: 'field-note', text: 'An extra buy on a dip. Not counted in the month\u2019s buying.' })),
      bonus),
    worked,
    alert,
    save,
    h('a', { class: 'button plain', href: '#activity', text: 'Cancel' }),
    buy?.id && h('button', {
      type: 'button', class: 'plain danger', text: 'Delete',
      onclick: async () => { if (confirm('Delete this purchase?')) await onDelete(/** @type {string} */ (buy.id)); },
    })));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return;
    const o = order();
    if ('problem' in o) { alert.textContent = o.problem; return; }
    const next = { id, date: date.value, ticker: fund.value, shares: o.shares, price: o.price, fee: o.fee, how: bonus.checked ? 'bonus' : kept };
    const problem = purchaseProblem(next, plan.map((p) => p.ticker), today);
    if (problem) { alert.textContent = problem; return; }
    saving = true;
    save.disabled = true;
    alert.textContent = '';
    try {
      await onSave(next);
    } catch (err) {
      // not stored on this phone: say so and let Save be tapped again
      alert.textContent = `The purchase was not saved: ${err instanceof Error ? err.message : String(err)}`;
      saving = false;
      save.disabled = false;
    }
  });

  prefill();
  draw();
  return h('section', { 'data-view': 'purchase' }, h('h2', { class: 'screen-title', text: buy ? 'Edit purchase' : 'Add purchase' }), form);
}
