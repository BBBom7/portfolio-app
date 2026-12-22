// The demo's made-up data with thirteen funds in place of six: ten held, three not bought yet, some up and some down.
// The screens were first drawn for six; this is what they must also hold. Nothing here is real.
import { demoFiles } from '../app/js/demo.js';

/** Ticker, label, the demo fund its closes are made from, a factor, a tilt over the last quarter, and shares held. */
const MORE = /** @type {Array<[string, string, string, number, number, number]>} */ ([
  ['DEMG', 'Harbors', 'DEMD', 1.4, -0.09, 9], ['DEMH', 'Rails', 'DEMF', 0.6, 0.06, 5], ['DEMI', 'Bridges', 'DEMD', 2.1, -0.05, 4], ['DEMJ', 'Canals', 'DEMF', 0.9, -0.13, 6],
  ['DEMK', 'Towers', 'DEMD', 0.8, 0.01, 0], ['DEML', 'Lamps', 'DEMF', 1.2, 0, 0], ['DEMM', 'Wells', 'DEMD', 1.1, 0.02, 0],
]);
const TARGETS = /** @type {Record<string, number>} */ ({ DEMA: 30, DEMB: 20, DEMC: 15, DEMD: 5, DEME: 6, DEMF: 4, DEMG: 4, DEMH: 3, DEMI: 3, DEMJ: 3, DEMK: 3, DEML: 2, DEMM: 2 });
const cents = (/** @type {number} */ n) => Math.round(n * 100) / 100;

/** @param {string} now @returns {Record<string, any>} the data files by name, as `demoFiles` gives them */
export function manyFunds(now) {
  const demo = demoFiles(now), funds = { ...demo.prices.funds }, buys = [...demo.buys];
  MORE.forEach(([ticker, , from, factor, tilt, held], i) => {
    const rows = /** @type {any[]} */ (funds[from]), first = rows.length - 60;
    const at = (/** @type {number} */ k) => factor * (1 + tilt * Math.max(0, k - first) / 59);
    funds[ticker] = rows.map((r, k) => [r[0], cents(r[1] * at(k)), cents(r[2] * at(k)), r[3]]);
    if (held > 0) buys.push({ id: `manyfunds${String(i).padStart(9, '0')}`, date: rows.at(-26)[0], ticker, shares: held, price: funds[ticker].at(-26)[2], fee: 2, how: 'filled' });
  });
  const plan = [...demo.plan, ...MORE.map(([ticker, label]) => ({ ticker, name: `Demo ${label} Fund`, sleeve: 'Theme', role: label, label }))].map((p) => ({ ...p, target: TARGETS[p.ticker] }));
  return { ...demo, plan, buys, holdings: plan.map((p) => ({ ticker: p.ticker, shares: 0 })), prices: { ...demo.prices, funds } };
}
