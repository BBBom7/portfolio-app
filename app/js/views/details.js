/**
 * Fund details (B, 18 Dec 2026): the logo a fund's tile wears, a mark chosen from the app's set, and the fund's yearly
 * cost, typed in by the owner. Nothing here is looked up or filled in ahead: a fund with no cost entered shows none.
 * Saved with the phone's other settings, as a purchase is saved: at once on the phone, and to GitHub at the next sync.
 *
 * @module app/views/details
 */
import { h } from '../dom.js';
import { MARKS, MARK_NAMES } from '../marks.js';
import { markDrawing, tileColor } from './tile.js';
import { readCost, COST_MAX } from '../figures.js';

/** @import { FundDetail } from '../figures.js' */

/**
 * The sheet's content.
 *
 * @param {object} o
 * @param {string} o.ticker
 * @param {string | undefined} o.group  the fund's sleeve, whose color its tile takes
 * @param {string} o.mark         the mark the fund wears now: the one chosen, or its group's
 * @param {FundDetail} o.detail   what is stored for the fund
 * @param {(detail: FundDetail) => Promise<void>} o.onSave
 * @returns {HTMLElement}
 */
export function detailsForm({ ticker, group, mark, detail, onSave }) {
  let chosen = mark;
  const marks = MARK_NAMES.map((name) => h('button', {
    type: 'button', class: 'mark-choice', role: 'radio', 'data-mark-choice': name, 'aria-label': MARKS[name].label, 'aria-checked': String(name === chosen),
    onclick: () => { chosen = name; for (const b of marks) b.setAttribute('aria-checked', String(b.dataset.markChoice === chosen)); },
  }, h('span', { class: 'tile', 'aria-hidden': 'true', vars: { '--tile-color': `var(${tileColor(group)})`, '--tile-size': '44px' } }, markDrawing(name))));
  const cost = /** @type {HTMLInputElement} */ (h('input', { id: 'fund-cost', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0.00', value: detail.cost == null ? '' : detail.cost.toFixed(2), 'aria-describedby': 'fund-cost-note' }));
  const alert = h('p', { class: 'alert', role: 'alert' });
  const save = /** @type {HTMLButtonElement} */ (h('button', { type: 'submit', class: 'primary', text: 'Save' }));
  let saving = false;

  const form = /** @type {HTMLFormElement} */ (h('form', { class: 'details', 'data-details': ticker, novalidate: true },
    h('div', { class: 'field' },
      h('span', { class: 'field-name', id: 'fund-mark-name', text: 'Logo' }),
      h('div', { class: 'mark-grid', role: 'radiogroup', 'aria-labelledby': 'fund-mark-name' }, marks)),
    h('div', { class: 'field' },
      h('label', { for: 'fund-cost', text: 'Yearly cost' }),
      h('div', { class: 'with-unit' }, cost, h('span', { class: 'unit', 'aria-hidden': 'true', text: '%' })),
      h('p', { class: 'field-note', id: 'fund-cost-note', text: `In percent a year, from 0 to ${COST_MAX}. Leave it empty to show none.` })),
    alert, save));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return;
    const read = readCost(cost.value);
    if (!read.ok) { alert.textContent = read.problem; cost.focus(); return; }
    saving = true;
    save.disabled = true;
    alert.textContent = '';
    try {
      await onSave(read.value == null ? { mark: chosen } : { mark: chosen, cost: read.value });
    } catch (err) {
      // not stored on this phone: say so and let Save be tapped again
      alert.textContent = `The details were not saved: ${err instanceof Error ? err.message : String(err)}`;
      saving = false;
      save.disabled = false;
    }
  });
  return form;
}
