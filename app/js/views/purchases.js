/**
 * Purchases: the log, and the form that adds or edits one.
 *
 * @module app/views/purchases
 */
import { h } from '../dom.js';
import { usd, shares, day } from '../format.js';
import { newId, purchaseProblem } from '../merge.js';

/** @import { StoredBuy } from '../merge.js' */

const HOW = [['manual', 'Manual'], ['filled', 'Filled'], ['bonus', 'Dip Bonus']];
/** @param {unknown} how */
const howLabel = (how) => HOW.find(([value]) => value === how)?.[1] ?? 'Manual';

/**
 * @param {object} o
 * @param {StoredBuy[]} o.buys       the purchases, waiting ones included
 * @param {Set<string>} o.waiting    ids not yet stored on GitHub
 * @param {boolean} o.ready          whether the plan is loaded, so a purchase can be added
 * @returns {HTMLElement}
 */
export function purchasesView({ buys, waiting, ready }) {
  const sorted = [...buys].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  return h('section', { 'data-view': 'purchases' },
    h('h2', { text: 'Purchases' }),
    ready && h('a', { class: 'button primary', href: '#purchase/new', text: 'Add Purchase' }),
    h('ul', { class: 'rows' }, sorted.map((b) => h('li', { 'data-purchase': b.id ?? '' },
      h('strong', { text: `${day(b.date)} ${b.ticker}` }),
      h('span', { text: `${shares(Number(b.shares))} shares at ${usd(Number(b.price))}, fee ${usd(Number(b.fee) || 0)}. ${howLabel(b.how)}.` }),
      b.id && waiting.has(b.id) && h('span', { class: 'mark', text: 'Waiting to sync' }),
      b.id && h('a', { href: `#purchase/${b.id}`, text: 'Edit' })))));
}

/**
 * @param {object} o
 * @param {StoredBuy | null} o.buy            the purchase being edited, or null for a new one
 * @param {Array<{ ticker: string, label?: string }>} o.plan
 * @param {number} o.fee                      the usual fee, for a new purchase
 * @param {string} o.today                    YYYY-MM-DD
 * @param {(buy: StoredBuy & { id: string }) => Promise<void>} o.onSave
 * @param {(id: string) => Promise<void>} o.onDelete
 * @returns {HTMLElement}
 */
export function purchaseForm({ buy, plan, fee, today, onSave, onDelete }) {
  /** @param {string} id @param {string} label @param {HTMLElement} control */
  const field = (id, label, control) => { control.id = id; return h('div', { class: 'field' }, h('label', { for: id, text: label }), control); };
  /** @param {Record<string, any>} props @returns {HTMLInputElement} */
  const input = (props) => /** @type {HTMLInputElement} */ (h('input', props));
  const date = input({ type: 'date', max: today, value: buy?.date ?? today, required: true });
  const fund = /** @type {HTMLSelectElement} */ (h('select', { required: true }, plan.map((p) => h('option', { value: p.ticker, selected: p.ticker === buy?.ticker, text: p.label ? `${p.ticker} ${p.label}` : p.ticker }))));
  const count = input({ type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: buy?.shares ?? '', required: true });
  const price = input({ type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: buy?.price ?? '', required: true });
  const fees = input({ type: 'number', inputmode: 'decimal', min: '0', step: 'any', value: buy?.fee ?? fee });
  const how = /** @type {HTMLSelectElement} */ (h('select', null, HOW.map(([value, label]) => h('option', { value, selected: value === (buy?.how ?? 'manual'), text: label }))));
  const alert = h('p', { class: 'alert', role: 'alert' });
  // One id for the life of this form, so a second tap on Save is the same purchase, not another one.
  const id = buy?.id ?? newId();
  const save = /** @type {HTMLButtonElement} */ (h('button', { type: 'submit', class: 'primary', text: 'Save' }));
  let saving = false;

  const form = /** @type {HTMLFormElement} */ (h('form', { novalidate: true },
    field('p-date', 'Date', date), field('p-fund', 'Fund', fund), field('p-shares', 'Shares', count),
    field('p-price', 'Price', price), field('p-fee', 'Fee', fees), field('p-how', 'Type', how),
    alert,
    save,
    h('a', { class: 'button plain', href: '#purchases', text: 'Cancel' }),
    buy?.id && h('button', {
      type: 'button', class: 'plain danger', text: 'Delete',
      onclick: async () => { if (confirm('Delete this purchase?')) await onDelete(/** @type {string} */ (buy.id)); },
    })));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return;
    const next = {
      id, date: date.value, ticker: fund.value,
      shares: count.value === '' ? NaN : Number(count.value), price: price.value === '' ? NaN : Number(price.value),
      fee: fees.value === '' ? 0 : Number(fees.value), how: how.value,
    };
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

  return h('section', { 'data-view': 'purchase' }, h('h2', { text: buy ? 'Edit Purchase' : 'Add Purchase' }), form);
}
