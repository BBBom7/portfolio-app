/**
 * Data Status: how fresh the data is, what the jobs reported, the token's age, and the app's own versions.
 *
 * @module app/views/status
 */
import { h, fact } from '../dom.js';
import { day, dayTime } from '../format.js';

/**
 * @typedef {object} StatusFacts
 * @property {boolean} demo
 * @property {string | null} asOf                 close date of the prices
 * @property {string | null} lastSync             ISO moment of the last full sync
 * @property {number} waiting                     purchases not yet stored on GitHub
 * @property {{ ageDays: number, expiresOn: string, daysLeft: number } | null} token
 * @property {{ lastRun?: string, engineVersion?: string, appCommit?: string | null, stale?: string[], held?: Array<{ symbol: string }>, review?: Array<{ symbol: string, reason: string }> } | null} status
 * @property {string} rulesVersion
 * @property {string} commit
 * @property {string} advice                      the advice line
 * @property {boolean} standalone                 opened from the Home Screen
 * @property {boolean} busy                       a sync is running
 */

/**
 * @typedef {object} StatusActions
 * @property {() => void} sync
 * @property {() => void} lock
 * @property {() => void} replaceToken
 * @property {() => void} showInstall
 * @property {(on: boolean) => void} setDemo
 */

/** @param {string[]} names */
const named = (names) => (names.length ? `${names.length}: ${names.join(', ')}` : '0');

/**
 * @param {StatusFacts} f
 * @param {StatusActions} actions
 * @returns {HTMLElement}
 */
export function statusView(f, actions) {
  const s = f.status;
  const review = (s?.review ?? []).map((r) => r.symbol);
  return h('section', { 'data-view': 'status' },
    h('h2', { text: 'Data Status' }),
    h('dl', { class: 'facts' },
      fact('Prices As Of', day(f.asOf), 'prices-as-of'),
      s?.lastRun && fact('Last Price Job', dayTime(s.lastRun), 'last-job'),
      !f.demo && fact('Last Sync', dayTime(f.lastSync), 'last-sync'),
      !f.demo && fact('Purchases Waiting to Sync', String(f.waiting), 'waiting'),
      f.token && fact('Token Age', `${f.token.ageDays} days. Expires about ${day(f.token.expiresOn)}.`, 'token-age'),
      s && fact('Stale Funds', named(s.stale ?? []), 'stale'),
      s && fact('Held Prices', named((s.held ?? []).map((x) => x.symbol)), 'held'),
      s && fact('Funds for Review', named([...new Set(review)]), 'review')),
    h('h3', { text: 'Versions' }),
    h('dl', { class: 'facts' },
      fact('Rules Version', f.rulesVersion, 'rules-version'),
      fact('App Commit', f.commit ? f.commit.slice(0, 7) : 'Not published', 'app-commit'),
      s?.engineVersion && fact('Price Job Rules Version', s.engineVersion, 'job-rules-version'),
      s?.appCommit && fact('Price Job Commit', s.appCommit.slice(0, 7), 'job-commit')),
    h('div', { class: 'stack' },
      !f.demo && h('button', { type: 'button', class: 'primary', disabled: f.busy, text: f.busy ? 'Syncing' : 'Sync Now', onclick: actions.sync }),
      !f.standalone && h('button', { type: 'button', class: 'plain', text: 'Add to Home Screen', onclick: actions.showInstall }),
      !f.demo && h('button', { type: 'button', class: 'plain', text: 'Replace Token', onclick: actions.replaceToken }),
      !f.demo && h('button', { type: 'button', class: 'plain', text: 'Lock', onclick: actions.lock }),
      h('button', { type: 'button', class: 'plain', text: f.demo ? 'Leave the Demo' : 'Open the Demo', onclick: () => actions.setDemo(!f.demo) })),
    h('p', { class: 'advice', text: f.advice }));
}
