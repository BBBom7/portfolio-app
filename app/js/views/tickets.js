/**
 * The orders sheet while a buy is due: the buying window's seven days, then the month's orders as tickets: what to
 * type into IBKR. The quantity and the limit price copy at a tap; the ticker, the exchange and the currency are
 * listed under them for checking. If IBKR's price has moved, the price is typed and the engine works the order out
 * again. "Mark Filled" records the purchase, and "All Filled" is the sheet's one brass button.
 *
 * @module app/views/tickets
 */
import { h, fill as put } from '../dom.js';
import { icon } from './icons.js';
import { usd, shares, day } from '../format.js';
import { parseAsk, askCheck } from '../ask.js';
import { fundId } from './tile.js';
import { liveTime } from '../live.js';
/** @import { LivePrice } from '../live.js' */

/** @import { Order, OrderTotal } from '../../../engine/types.js' */

/** Where and in what the plan's funds trade. The plan holds no other kind. */
export const EXCHANGE = 'LSEETF', CURRENCY = 'USD';
/** The exchange as a fund's page names it. */
export const EXCHANGE_NAME = 'London';

/** A price as IBKR takes it: two decimals, no sign. @param {number} n */
const plain = (n) => n.toFixed(2);
/** @param {number} n */
const count = (n) => `${shares(n)} ${n === 1 ? 'share' : 'shares'}`;

/** An amount of money in a sentence: whole dollars as they are, anything else to the cent. @param {number} n */
const money = (n) => usd(n, Number.isInteger(n) ? 0 : 2);

/**
 * What a ticket says once IBKR's price has changed its order. Nothing is sized here: both orders and the
 * month's amount are the engine's.
 *
 * @param {Pick<Order, 'shares' | 'limit' | 'cost'>} order             the order at IBKR's price
 * @param {Pick<Order, 'shares' | 'limit' | 'cost'> | null} planned    the order at the stored close, when the fund had one
 * @param {OrderTotal | undefined} total   the engine's total for the list with this order in it
 * @param {number | null | undefined} monthAmount  the engine's amount for the whole month, orders already filled included
 * @returns {{ lead: string, order: string, rest: string } | null} null when there is nothing new to say
 */
export function newOrderLine(order, planned, total, monthAmount) {
  if (!(order.shares > 0)) return null;
  if (planned && planned.shares === order.shares && plain(planned.limit) === plain(order.limit)) return null;
  const was = planned && planned.shares > 0 ? ` (was ${shares(planned.shares)} at ${plain(planned.limit)}).` : '.';
  const within = total && total.left >= 0 && Number(monthAmount) > 0 ? ` Still within this month\u2019s ${money(Number(monthAmount))}.` : '';
  return { lead: 'New order: ', order: `${count(order.shares)} at ${plain(order.limit)}`, rest: `, ${usd(order.cost)}${was}${within}` };
}

/**
 * What a ticket says when another fund's price has taken its order off the list.
 * @param {Pick<Order, 'shares' | 'limit' | 'cost'> | null} planned  the order before that price
 * @returns {{ lead: string, order: string, rest: string } | null}
 */
export function noOrderLine(planned) {
  if (!planned || !(planned.shares > 0)) return null;
  return { lead: 'Nothing to buy now ', order: '', rest: `(was ${shares(planned.shares)} at ${plain(planned.limit)}).` };
}

/**
 * The line under the tickets: the fees, what is left to place, what is filled, and what is left over. The fees are
 * named first, so the tickets' costs and the total with fees agree (18 Dec 2026).
 *
 * @param {OrderTotal | undefined} total  the engine's total for the orders still to place
 * @param {number} filled                 the orders marked filled
 */
export function footerLine(total, filled) {
  const open = total && total.orders > 0 ? total : null;
  return [
    open && `Fees about ${usd(open.fees)}.`,
    open && `${open.orders} ${open.orders === 1 ? 'order' : 'orders'} to place, ${usd(open.spend + open.fees)} with fees.`,
    filled > 0 && `${filled} filled.`,
    open && `${usd(open.left)} left over this month.`,
  ].filter(Boolean).join(' ');
}

/**
 * @typedef {object} OrdersOptions
 * @property {string} month    the month being bought, in words
 * @property {string | null} asOf  the date of the close the limits come from, YYYY-MM-DD
 * @property {string} [note]       what stands out about this buy, said before the close's date: "The window closed on the 7th."
 * @property {Node | null} [window]  the buying window's day-marks, drawn over the tickets
 * @property {(asks: Record<string, number>) => { orders: Order[], total: OrderTotal | undefined, monthAmount?: number | null }} size
 *   the engine's orders, given the prices accepted so far, and its amount for the whole month
 * @property {(ticker: string) => number | null} close   a fund's last close
 * @property {Order[]} [filled]            orders already recorded this month; they open folded
 * @property {(order: Order) => void | Promise<void>} onFilled    records the order as a purchase; the list is sized again once it has
 * @property {(ticker: string) => void | Promise<void>} onUnfilled  takes that purchase back
 * @property {(ticker: string) => void} [onEdit]  opens that purchase, for a fill at another price
 * @property {(ticker: string, size?: number) => Node | null} [tile]
 * @property {(ticker: string) => LivePrice | null} [live]  the fund's live price from the owner's sheet, if any
 * @property {Date | number} [now]  the moment, for the live price's time on the phone's clock
 */

/**
 * @param {OrdersOptions} o
 * @returns {HTMLElement}
 */
export function ordersView(o) {
  /** IBKR's prices in use, by ticker. A price far from the close is not here until it is confirmed. */
  /** @type {Record<string, number>} */
  const asks = {};
  /** @type {Map<string, ReturnType<typeof ticket>>} */
  const tickets = new Map();

  const status = h('p', { class: 'sheet-status', role: 'status' });
  const list = h('div', { class: 'tickets' });
  const totals = h('p', { class: 'tickets-total', 'data-fact': 'orders-total' });
  const allFilled = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: 'primary', 'data-all-filled': '', text: 'All Filled', onclick: async () => {
    allFilled.disabled = true;
    for (const t of [...tickets.values()]) if (!t.filled() && t.order().shares > 0) await t.fill();
    sized();
  } }));

  /**
   * Copies a field. Its mark turns to a check for a moment, and the line under the tickets says what was copied.
   * @param {string} text @param {string} what @param {HTMLElement} mark
   */
  async function copy(text, what, mark) {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = `${what} copied`;
      mark.classList.add('copied');
      put(mark, icon('check', 18));
      setTimeout(() => { mark.classList.remove('copied'); put(mark, icon('copy', 18)); }, 1200);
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
    let order = first, isFilled = ticked, moved = false;
    /** @type {[(Order | null)?, OrderTotal?, (number | null)?]} what show() was last told: the order to tell against, the total, the month's amount */
    let last = [];
    const t = first.ticker, name = first.label ? `${t} ${first.label}` : t;

    /** A large field that copies at a tap. @param {string} label @param {string} id */
    const field = (label, id) => {
      const value = h('strong', { class: 'big-value', 'data-value': '' }), mark = h('span', { class: 'copy-mark' }, icon('copy', 18));
      const button = h('button', { type: 'button', class: 'copy', 'data-copy': id, onclick: () => copy(value.textContent ?? '', `${t} ${label.toLowerCase()}`, mark) },
        h('span', { class: 'copy-text' }, h('span', { class: 'copy-key', text: label }), value), mark);
      return { el: button, value, button, label };
    };
    const fields = { quantity: field('Quantity', 'quantity'), limit: field('Limit price', 'limit') };
    const cost = h('strong', { class: 'ticket-cost', 'data-cost': '' });

    const input = /** @type {HTMLInputElement} */ (h('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': `IBKR’s price now for ${name}`, oninput: () => typed() }));
    const note = h('p', { class: 'ticket-note', role: 'alert' });
    const use = h('button', { type: 'button', text: 'Use This Price', onclick: () => { asks[t] = /** @type {number} */ (parseAsk(input.value)); asking(null); sized(); } });
    const clear = h('button', { type: 'button', text: 'Clear', onclick: () => { input.value = ''; typed(); input.focus(); } });
    const check = h('div', { class: 'ticket-check', hidden: true }, h('p', { 'data-price-check': '' }), h('div', { class: 'ticket-check-buttons' }, use, clear));
    const again = h('p', { class: 'ticket-new', 'data-new-order': '' });
    const panel = h('div', { class: 'ticket-moved', 'data-panel': '', hidden: true },
      h('label', { class: 'price-now' }, h('span', { text: 'IBKR’s price now' }), input), note, check, again);

    const movedLink = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: 'link', 'data-moved': '', onclick: () => (moved ? planAgain() : priceMoved()) }));
    const mark = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: 'solid', 'data-fill': '', 'aria-label': `Mark Filled: ${name}`, text: 'Mark Filled', onclick: async () => { await fill(); sized(); undo.focus(); } }));
    const undo = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: 'solid', 'data-undo': '', 'aria-label': `Undo: ${name}`, text: 'Undo', onclick: async () => { await unfill(); sized(); mark.focus(); } }));
    const edit = o.onEdit ? h('button', { type: 'button', class: 'link', 'data-edit': '', 'aria-label': `Edit: ${name}`, text: 'Edit', onclick: () => o.onEdit?.(t) }) : null;
    const doneText = h('span', { 'data-done': '' });
    // The fund's live price (B, 16 Dec 2026): shown, and put in as IBKR's price only by a tap.
    const liveText = h('span', { 'data-live-price': '' });
    const useLive = h('button', { type: 'button', class: 'link', 'aria-label': `Use live price for ${t}`, text: 'Use live price', onclick: () => {
      const q = o.live?.(t);
      if (!q) return;
      moved = true;
      input.value = plain(q.price);
      typed();
      show(order);
    } });
    const liveLine = h('p', { class: 'ticket-live', hidden: true }, liveText, useLive);

    const body = h('div', { class: 'ticket-body' },
      h('p', { class: 'ticket-lead', text: 'In IBKR, place a limit order to buy:' }),
      h('div', { class: 'ticket-fields' }, Object.values(fields).map((f) => f.el)),
      // The ticker, the exchange and the currency are for checking: read, not copied.
      h('p', { class: 'ticket-where', 'data-where': '', text: `${t} · ${EXCHANGE} · ${CURRENCY}` }),
      liveLine,
      panel,
      h('div', { class: 'ticket-foot' }, movedLink, mark));
    const done = h('div', { class: 'ticket-done', hidden: true }, h('span', { class: 'done-check' }, icon('check', 18)), doneText, h('span', { class: 'done-links' }, edit, undo));

    const el = h('article', { class: 'ticket', 'data-ticket': t, 'aria-label': name },
      h('div', { class: 'ticket-head' }, fundId(o.tile?.(t, 36), t, first.label), cost),
      body, done);

    /** Asks before a far price is used, or stops asking. @param {string | null} text */
    function asking(text) {
      check.hidden = text === null;
      /** @type {HTMLElement} */ (check.firstElementChild).textContent = text ?? '';
    }

    /** "Price moved?": opens the field for IBKR's price. */
    function priceMoved() {
      moved = true;
      show(order);
      input.focus();
    }

    /** "Use the planned price": the typed price goes, and the order is the planned one again. */
    function planAgain() {
      moved = false;
      input.value = '';
      delete asks[t];
      asking(null);
      note.textContent = '';
      input.removeAttribute('aria-invalid');
      sized();
      movedLink.focus();
    }

    function typed() {
      const text = input.value, price = parseAsk(text), close = o.close(t);
      delete asks[t];
      asking(null);
      note.textContent = '';
      input.removeAttribute('aria-invalid');
      if (text.trim() !== '' && price === null) {
        input.setAttribute('aria-invalid', 'true');
        note.textContent = 'Type a price, such as 135.40.';
      } else if (price !== null) {
        const c = askCheck(price, close);
        if (!c.far) asks[t] = price;
        else if (c.pct === null || close === null) asking(`There is no last close to compare ${plain(price)} with. Use it?`);
        else asking(`${plain(price)} is ${Math.abs(c.pct).toFixed(1)}% ${c.pct > 0 ? 'above' : 'below'} the last close of ${plain(close)}. Use it?`);
      }
      sized();
    }

    /**
     * @param {Order | null} next        the order as the engine now sizes it, or null when the fund is off the list
     * @param {[(Order | null)?, OrderTotal?, (number | null)?]} told  when the list is sized: the order this one is
     *   told against (without this ticket's own price when it has one in use, otherwise with no typed price at
     *   all; null when the fund was not on that list), the engine's total, and its amount for the whole month.
     *   Left out when the ticket draws itself again ("Price moved?", a fill): what it was last told stays.
     */
    function show(next, ...told) {
      if (told.length > 0) last = told;
      const [planned = null, total = undefined, monthAmount = undefined] = last;
      if (isFilled) next = order;
      else if (next) order = next;
      else order = { ...order, shares: 0, cost: 0, limit: asks[t] ?? order.limit };
      const inUse = asks[t] > 0 && !isFilled;
      el.classList.toggle('has-price', inUse);
      el.classList.toggle('is-filled', isFilled);
      fields.quantity.value.textContent = String(order.shares);
      fields.limit.value.textContent = plain(order.limit);
      for (const f of Object.values(fields)) {
        f.button.setAttribute('aria-label', `Copy ${f.label.toLowerCase()}, ${f.value.textContent}`);
        f.value.classList.toggle('long', (f.value.textContent ?? '').length > 6);   // a price in the thousands keeps clear of its copy mark
      }
      cost.textContent = usd(order.cost);
      input.placeholder = plain(o.close(t) ?? order.limit);
      body.hidden = isFilled;
      done.hidden = !isFilled;
      doneText.textContent = isFilled ? `Filled: ${count(order.shares)} at ${plain(order.limit)}` : '';
      panel.hidden = !moved;
      const q = isFilled ? null : o.live?.(t) ?? null;
      liveLine.hidden = !q;
      liveText.textContent = q ? `Live price ${usd(q.price)} at ${liveTime(q.at, o.now ?? Date.now())}` : '';
      movedLink.textContent = moved ? 'Use the planned price' : 'Price moved?';
      mark.disabled = order.shares === 0;
      if (inUse && order.shares === 0 && check.hidden && !note.textContent) note.textContent = 'Nothing to buy at this price.';
      else if (note.textContent === 'Nothing to buy at this price.' && (order.shares > 0 || !inUse)) note.textContent = '';
      // A ticket with its own price says what that price did. Any other ticket whose order a typed price changed
      // says so too, in the same words: an order placed in IBKR before the change may not be the one shown now.
      const said = isFilled ? null
        : order.shares > 0 ? newOrderLine(order, planned, total, monthAmount)
        : inUse ? null : noOrderLine(planned);
      put(again, said && [said.lead, said.order && h('strong', { text: said.order }), said.rest]);
      // under IBKR's price when the ticket has its own, under the order otherwise
      if (moved) { if (again.parentElement !== panel) panel.append(again); } else if (again.parentElement !== body) panel.after(again);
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

    return { el, show, fill, filled: () => isFilled, order: () => order, inUse: () => moved || input.value.trim() !== '' };
  }

  /** Asks the engine for the orders again and brings every ticket up to date. */
  function sized() {
    const { orders, total, monthAmount } = o.size(asks);
    /** The orders with no typed price at all. */
    const base = Object.keys(asks).length > 0 ? o.size({}).orders : orders;
    /**
     * What a fund's order is told against: without its own price when it has one, so the line names what that
     * price did; otherwise the order with no typed price, so the line names what other prices did.
     * @param {string} name
     */
    const planned = (name) => {
      if (!(asks[name] > 0)) return base.find((x) => x.ticker === name) ?? null;
      const { [name]: _own, ...others } = asks;
      return o.size(others).orders.find((x) => x.ticker === name) ?? null;
    };
    for (const order of orders) {
      let t = tickets.get(order.ticker);
      if (!t) { t = ticket(order, false); tickets.set(order.ticker, t); list.append(t.el); }
      t.show(order, planned(order.ticker), total, monthAmount);
    }
    for (const [name, t] of tickets) {
      if (orders.some((x) => x.ticker === name)) continue;
      // kept: it is done, its price is being typed, or another fund's price took it off the planned list
      if (t.filled() || t.inUse() || base.some((x) => x.ticker === name)) t.show(null, planned(name));
      else { t.el.remove(); tickets.delete(name); }
    }
    const open = [...tickets.values()].filter((t) => !t.filled() && t.order().shares > 0);
    totals.textContent = footerLine(total, [...tickets.values()].filter((t) => t.filled()).length);
    allFilled.disabled = open.length === 0;
    allFilled.hidden = open.length === 0;   // nothing left to fill: no button
  }

  for (const done of o.filled ?? []) { const t = ticket(done, true); tickets.set(done.ticker, t); list.append(t.el); t.show(done); }
  sized();

  /** @param {string} term @param {string} text */
  const word = (term, text) => h('div', { class: 'fact' }, h('dt', { text: term }), h('dd', { text }));
  const line = [o.note, o.asOf && `Limit prices come from the ${day(o.asOf)} close.`].filter(Boolean).join(' ');
  return h('div', { class: 'orders', 'data-orders': '' },
    line && h('p', { class: 'sheet-line', 'data-orders-line': '', text: line }),
    o.window ?? null,
    // The words on the tickets, one step down and before the tickets, where a first reading finds them.
    h('details', { class: 'sheet-help' }, h('summary', { text: 'Help' }),
      h('dl', { class: 'facts' },
        word('Limit price', 'The highest price you will pay. You set it in IBKR.'),
        word('Mark Filled', 'IBKR bought the shares. The purchase is recorded at the limit price shown.'),
        word('Price moved?', 'Optional. Only when IBKR’s price is above the limit price and the order should still go in today.'))),
    list, totals, allFilled, status);
}
