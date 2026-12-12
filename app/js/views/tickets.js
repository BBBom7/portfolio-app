/**
 * The month's orders as tickets ready to type into IBKR. The ticker, the quantity and the limit copy at a tap; the
 * exchange and the currency never change, so they are only shown. A field takes the live
 * ask, and the order is then sized again by the engine. Each order is ticked when it fills.
 *
 * @module app/views/tickets
 */
import { h } from '../dom.js';
import { icon } from './icons.js';
import { usd, day } from '../format.js';
import { parseAsk, askCheck } from '../ask.js';

/** @import { Order, OrderTotal } from '../../../engine/types.js' */

/** Where and in what the plan's funds trade. The plan holds no other kind. */
export const EXCHANGE = 'LSEETF', CURRENCY = 'USD';

/** A price as IBKR takes it: two decimals, no sign. @param {number} n */
const plain = (n) => n.toFixed(2);

/**
 * @typedef {object} OrdersOptions
 * @property {string} month    the month being bought, in words
 * @property {string | null} asOf  the date of the close the limits come from, YYYY-MM-DD
 * @property {(asks: Record<string, number>) => { orders: Order[], total: OrderTotal | undefined }} size
 *   the engine's orders, given the asks accepted so far
 * @property {(ticker: string) => number | null} close   a fund's last close
 * @property {Order[]} [filled]            orders already recorded this month; they open ticked
 * @property {(order: Order) => void | Promise<void>} onFilled    records the order as a purchase; the list is sized again once it has
 * @property {(ticker: string) => void | Promise<void>} onUnfilled  takes that purchase back
 * @property {(ticker: string) => Node | null} [badge]
 */

/**
 * @param {OrdersOptions} o
 * @returns {HTMLElement}
 */
export function ordersView(o) {
  /** Asks in use, and asks typed that wait for a yes because they are far from the close. */
  /** @type {Record<string, number>} */
  const asks = {};
  /** @type {Map<string, ReturnType<typeof ticket>>} */
  const tickets = new Map();

  const status = h('p', { class: 'sheet-status', role: 'status' });
  const list = h('div', { class: 'tickets' });
  const totals = h('p', { class: 'tickets-total', 'data-fact': 'orders-total' });
  const allFilled = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: 'primary', text: 'All Filled', onclick: async () => {
    allFilled.disabled = true;
    for (const t of [...tickets.values()]) if (!t.filled() && t.order().shares > 0) await t.fill();
    sized();
  } }));

  /** @param {string} text @param {string} what */
  async function copy(text, what) {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = `${what} copied`;
    } catch {
      status.textContent = `Could not copy. ${what}: ${text}`;
    }
  }

  /**
   * One order.
   * @param {Order} first
   * @param {boolean} ticked
   */
  function ticket(first, ticked) {
    let order = first, isFilled = ticked;
    const t = first.ticker, name = first.label ? `${t} ${first.label}` : t;

    /** @param {string} label @param {string} id */
    const field = (label, id) => {
      const value = h('span', { 'data-value': '' });
      const button = h('button', { type: 'button', class: 'copy', 'data-copy': id, onclick: () => copy(value.textContent ?? '', `${t} ${label.toLowerCase()}`) },
        h('span', { class: 'copy-key', text: label }), h('span', { class: 'copy-value' }, value, icon('copy', 12)));
      return { el: button, value, button, label };
    };
    /** The exchange and the currency are the same on every ticket: shown to be read, not copied. @param {string} label @param {string} id @param {string} text */
    const shown = (label, id, text) => h('div', { class: 'ticket-plain', 'data-field': id }, h('span', { class: 'copy-key', text: label }), h('span', { class: 'copy-value', text }));
    const fields = { quantity: field('Quantity', 'quantity'), limit: field('Limit', 'limit') };
    // The ticker is the ticket's own heading, and copies like any other field.
    const ticker = h('button', { type: 'button', class: 'copy copy-ticker', 'data-copy': 'ticker', 'aria-label': `Copy ticker, ${t}`, onclick: () => copy(t, `${t} ticker`) },
      h('span', { class: 'copy-value' }, h('strong', { text: t }), icon('copy', 12)), first.label && h('span', { class: 'quiet small', text: first.label }));
    const cost = h('strong', { class: 'ticket-cost', 'data-cost': '' });

    const input = /** @type {HTMLInputElement} */ (h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': `Live ask for ${name}`, oninput: () => typed() }));
    const tick = /** @type {HTMLInputElement} */ (h('input', { type: 'checkbox', 'aria-label': `${name} filled`, onchange: async () => { if (tick.checked) await fill(); else await unfill(); sized(); } }));
    const note = h('p', { class: 'ticket-note', role: 'alert' });
    const use = h('button', { type: 'button', text: 'Use This Price', onclick: () => { asks[t] = /** @type {number} */ (parseAsk(input.value)); asking(null); sized(); } });
    const clear = h('button', { type: 'button', text: 'Clear', onclick: () => { input.value = ''; typed(); input.focus(); } });
    const check = h('div', { class: 'ticket-check', hidden: true }, h('p', { 'data-ask-check': '' }), h('div', { class: 'ticket-check-buttons' }, use, clear));

    const el = h('article', { class: 'ticket', 'data-ticket': t, 'aria-label': name },
      h('div', { class: 'ticket-head' },
        h('div', { class: 'fund-id' }, o.badge?.(t) ?? null, ticker),
        cost),
      h('div', { class: 'ticket-fields' }, shown('Exchange', 'exchange', EXCHANGE), shown('Currency', 'currency', CURRENCY), Object.values(fields).map((f) => f.el)),
      h('div', { class: 'ticket-row' },
        h('label', { class: 'ask' }, h('span', { text: 'Ask' }), input),
        h('label', { class: 'filled' }, tick, h('span', { text: 'Filled' }))),
      note, check);

    /** Asks before a far price is used, or stops asking. @param {string | null} text */
    function asking(text) {
      check.hidden = text === null;
      /** @type {HTMLElement} */ (check.firstElementChild).textContent = text ?? '';
    }

    function typed() {
      const text = input.value, ask = parseAsk(text), close = o.close(t);
      delete asks[t];
      asking(null);
      note.textContent = '';
      input.removeAttribute('aria-invalid');
      if (text.trim() !== '' && ask === null) {
        input.setAttribute('aria-invalid', 'true');
        note.textContent = 'Type a price, such as 135.40.';
      } else if (ask !== null) {
        const c = askCheck(ask, close);
        if (!c.far) asks[t] = ask;
        else if (c.pct === null || close === null) asking(`There is no last close to compare ${plain(ask)} with. Use it?`);
        else asking(`${plain(ask)} is ${Math.abs(c.pct).toFixed(1)}% ${c.pct > 0 ? 'above' : 'below'} the last close of ${plain(close)}. Use it?`);
      }
      sized();
    }

    /** @param {Order | null} next  the order as the engine now sizes it, or null when the fund is off the list */
    function show(next) {
      if (isFilled) next = order;
      else if (next) order = next;
      else order = { ...order, shares: 0, cost: 0, limit: asks[t] ?? order.limit };
      const inUse = asks[t] > 0 && !isFilled;
      el.classList.toggle('has-ask', inUse);
      el.classList.toggle('is-filled', isFilled);
      fields.quantity.value.textContent = String(order.shares);
      fields.limit.value.textContent = plain(order.limit);
      for (const f of Object.values(fields)) f.button.setAttribute('aria-label', `Copy ${f.label.toLowerCase()}, ${f.value.textContent}`);
      cost.textContent = usd(order.cost);
      input.placeholder = plain(o.close(t) ?? order.limit);
      input.disabled = isFilled;
      tick.checked = isFilled;
      tick.disabled = !isFilled && order.shares === 0;
      if (!isFilled && order.shares === 0 && check.hidden && !note.textContent) note.textContent = 'Nothing to buy at this price.';
      else if (note.textContent === 'Nothing to buy at this price.' && order.shares > 0) note.textContent = '';
    }

    // The list is sized again only after the app has recorded the change: sized sooner, the engine would
    // still count the purchase that was just taken back, and the ticket would drop off the list.
    async function fill() {
      if (isFilled) return;
      isFilled = true;
      asking(null);
      show(order);
      await o.onFilled(order);
    }
    async function unfill() {
      isFilled = false;
      await o.onUnfilled(t);
    }

    return { el, show, fill, filled: () => isFilled, order: () => order, hasText: () => input.value.trim() !== '' };
  }

  /** Asks the engine for the orders again and brings every ticket up to date. */
  function sized() {
    const { orders, total } = o.size(asks);
    for (const order of orders) {
      let t = tickets.get(order.ticker);
      if (!t) { t = ticket(order, false); tickets.set(order.ticker, t); list.append(t.el); }
      t.show(order);
    }
    for (const [name, t] of tickets) {
      if (orders.some((x) => x.ticker === name)) continue;
      if (t.filled() || t.hasText()) t.show(null);      // kept: it is done, or its ask is being typed
      else { t.el.remove(); tickets.delete(name); }
    }
    const open = [...tickets.values()].filter((t) => !t.filled() && t.order().shares > 0);
    totals.textContent = total && total.orders > 0
      ? `${total.orders} ${total.orders === 1 ? 'order' : 'orders'}, ${usd(total.spend + total.fees)} with fees. ${usd(total.left)} left over.`
      : '';
    allFilled.disabled = open.length === 0;
  }

  for (const done of o.filled ?? []) { const t = ticket(done, true); tickets.set(done.ticker, t); list.append(t.el); t.show(done); }
  sized();

  return h('div', { class: 'orders', 'data-orders': '' },
    h('p', { class: 'quiet small', text: o.asOf ? `Limits come from the ${day(o.asOf)} close. If IBKR shows a different ask, type it and the order is sized again.` : 'If IBKR shows a different ask, type it and the order is sized again.' }),
    list, totals, allFilled, status);
}
