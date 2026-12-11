#!/usr/bin/env node
// Checks a data folder: every file against its schema, one whole-bar file per symbol, and each stored close
// equal to the latest bar for the same day. Reads only; needs no key.
//
// Usage: node job/check-data.mjs <data folder>

import { fileURLToPath } from 'node:url';
import { readData } from './files.js';

/**
 * @param {string} root
 * @returns {{ lines: string[], problems: string[] }}
 */
export function checkData(root) {
  /** @type {string[]} */
  const lines = [];
  /** @type {string[]} */
  const problems = [];
  /** @param {string} name @param {string} schema @param {boolean} [needed] */
  const read = (name, schema, needed = true) => {
    try {
      const value = readData(root, `data/${name}.json`, schema);
      if (value == null) { if (needed) problems.push(`data/${name}.json is missing`); }
      else lines.push(`data/${name}.json passes its schema`);
      return value;
    } catch (e) {
      problems.push(e instanceof Error ? e.message : String(e));
      return null;
    }
  };

  const plan = read('plan', 'plan');
  for (const name of ['settings', 'holdings', 'buys']) read(name, name);
  read('prefs', 'prefs', false);
  read('sleeves', 'sleeves', false);
  read('status', 'status', false);
  const prices = read('prices', 'prices');
  if (!plan || !prices) return { lines, problems };

  for (const symbol of ['SPX', ...plan.map((/** @type {{ ticker: string }} */ p) => p.ticker)]) {
    let bars;
    try { bars = readData(root, `data/bars/${symbol}.json`, 'bars'); } catch (e) { problems.push(e instanceof Error ? e.message : String(e)); continue; }
    if (!bars) { problems.push(`${symbol}: no bar file`); continue; }
    const latest = new Map(bars.map((/** @type {any[]} */ r) => [r[0], r[4]]));
    const rows = (symbol === 'SPX' ? prices.spx.series : prices.funds[symbol]) ?? [];
    const shared = rows.filter((/** @type {any[]} */ r) => latest.has(r[0]));
    const differ = shared.filter((/** @type {any[]} */ r) => latest.get(r[0]) !== r[2]);
    if (differ.length) problems.push(`${symbol}: ${differ.length} close(s) differ between prices and bars, first on ${differ[0][0]}`);
    if (!shared.length) problems.push(`${symbol}: the prices and the bars share no day`);
    lines.push(`${symbol}: ${rows.length} prices, ${bars.length} bar rows, ${shared.length} shared days, ${differ.length} differ, `
      + `${rows[0]?.[0] ?? 'none'} to ${rows.at(-1)?.[0] ?? 'none'}`);
  }
  return { lines, problems };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const root = process.argv[2];
  if (!root) { console.error('usage: node job/check-data.mjs <data folder>'); process.exit(2); }
  const { lines, problems } = checkData(root);
  for (const line of lines) console.log(line);
  for (const p of problems) console.error('PROBLEM ' + p);
  console.log(problems.length ? `check-data: FAIL, ${problems.length} problem(s)` : 'check-data: pass');
  process.exit(problems.length ? 1 : 0);
}
