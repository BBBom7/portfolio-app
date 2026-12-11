/**
 * Holdings: each fund's shares, value, average cost and gain, and the mix by sleeve.
 *
 * @module app/views/holdings
 */
import { h, fact } from '../dom.js';
import { usd, shares, percent, weight } from '../format.js';

/** @import { Result } from '../../../engine/types.js' */

/**
 * @param {object} o
 * @param {Result | null} o.result
 * @returns {HTMLElement}
 */
export function holdingsView({ result }) {
  if (!result) return h('section', { 'data-view': 'holdings' }, h('h2', { text: 'Holdings' }), h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const summary = result.summary[0];
  return h('section', { 'data-view': 'holdings' },
    h('h2', { text: 'Holdings' }),
    h('dl', { class: 'facts' },
      fact('Portfolio Value', usd(summary.total), 'value'),
      fact('Invested', usd(summary.invested)),
      fact('Gain', `${usd(summary.gain)} (${percent(summary.gain_pct)})`)),
    h('ul', { class: 'rows' }, result.positions.map((p) => h('li', { 'data-holding': p.ticker },
      h('strong', { text: `${p.ticker} ${p.label ?? ''}`.trim() }),
      p.shares > 0
        ? h('span', { text: `${shares(p.shares)} shares worth ${usd(p.value)}. Average cost ${usd(p.avg_price)}. Gain ${usd(p.gain)} (${percent(p.gain_pct)}).` })
        : h('span', { text: 'Not bought yet.' }),
      h('span', { text: `Weight ${weight(p.weight)} of a ${weight(p.target)} target.` })))),
    h('h3', { text: 'Mix by Sleeve' }),
    h('ul', { class: 'rows' }, result.sleeves.map((s) => h('li', null,
      h('strong', { text: s.sleeve }),
      h('span', { text: `${weight(s.weight)} of a ${weight(s.target)} target, ${usd(s.value)}` })))));
}
