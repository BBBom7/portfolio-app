/**
 * Info: the settings, the data's status, the app's versions, and the rules and plain-word glossary one step
 * down.
 *
 * @module app/views/info
 */
import { h, fact } from '../dom.js';
import { day, dayTime, usd } from '../format.js';
import { openSheet } from './sheet.js';
import { RULES, ruleLink } from './figure.js';

/**
 * @typedef {object} InfoFacts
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
 * @property {number | null} monthly              the monthly amount in use
 * @property {{ on: boolean } | null} logos       the official-logos switch; null when the data names no logo service
 */

/**
 * @typedef {object} InfoActions
 * @property {() => void} sync
 * @property {() => void} lock
 * @property {() => void} replaceToken
 * @property {() => void} showInstall
 * @property {(on: boolean) => void} setDemo
 * @property {(on: boolean) => void} setLogos
 */

/** Words the screens use, in plain terms. */
export const GLOSSARY = [
  ['Buying window', 'The first seven days of the month. The monthly purchase is made on a day London trades inside it.'],
  ['Sleeve', 'A group of funds with one job in the plan: the core, growth, or a theme.'],
  ['Target', 'The share of the portfolio a fund or a sleeve is meant to hold.'],
  ['Gap', 'How many dollars a fund is under or over its target share.'],
  ['Limit price', 'The most an order will pay for a share. Here it is the latest price to the cent, or the live ask when one is typed.'],
  ['Live ask', 'The price sellers ask right now, read from IBKR. It replaces yesterday\u2019s close on an order ticket.'],
  ['Dip', 'A fund that has dropped far enough in one month or three to be worth optional extra cash.'],
  ['Dip bonus', 'An extra purchase made because of a dip. One a month.'],
  ['Cap', 'The most extra cash a fund may take before it passes twice its target.'],
  ['Stale price', 'A price the latest run could not refresh. The last stored close is shown.'],
  ['Held price', 'A large one-day move that waits for a second reading before it is accepted.'],
];

/** @param {string[]} names */
const named = (names) => (names.length ? `${names.length}: ${names.join(', ')}` : '0');

/**
 * @param {InfoFacts} f
 * @param {InfoActions} actions
 * @returns {HTMLElement}
 */
export function infoView(f, actions) {
  const s = f.status;
  const review = (s?.review ?? []).map((r) => r.symbol);
  /** @param {Event} e @returns {HTMLElement} */
  const from = (e) => /** @type {HTMLElement} */ (e.currentTarget);

  return h('section', { 'data-view': 'info' },
    h('h2', { class: 'screen-title', text: 'Info' }),

    h('div', { class: 'stack' },
      !f.demo && h('button', { type: 'button', class: 'primary', disabled: f.busy, text: f.busy ? 'Syncing' : 'Sync Now', onclick: actions.sync }),
      h('button', { type: 'button', class: 'plain', 'aria-haspopup': 'dialog', text: 'Rules', onclick: (/** @type {Event} */ e) => openSheet({
        title: 'Rules', opener: from(e), id: 'rules',
        content: h('ul', { class: 'rule-list' }, Object.entries(RULES).map(([key, r]) => h('li', null, ruleLink(key), h('p', { class: 'quiet small', text: r.text })))),
      }) }),
      h('button', { type: 'button', class: 'plain', 'aria-haspopup': 'dialog', text: 'Glossary', onclick: (/** @type {Event} */ e) => openSheet({
        title: 'Glossary', opener: from(e), id: 'glossary',
        content: h('dl', { class: 'glossary' }, GLOSSARY.map(([word, meaning]) => h('div', null, h('dt', { text: word }), h('dd', { text: meaning })))),
      }) })),

    h('h3', { text: 'Settings' }),
    f.logos && h('label', { class: 'switch-row' },
      h('span', null, h('strong', { text: 'Official Logos' }), h('span', { class: 'quiet small', text: 'Each issuer\u2019s logo is asked of Logo.dev by its web domain. Off, the badges show.' })),
      h('input', { type: 'checkbox', role: 'switch', checked: f.logos.on, 'data-setting': 'logos', onchange: (/** @type {Event} */ e) => actions.setLogos(/** @type {HTMLInputElement} */ (e.currentTarget).checked) })),
    h('dl', { class: 'facts' },
      f.monthly != null && fact('Monthly Amount', usd(f.monthly, 0), 'monthly'),
      f.token && fact('Token Age', `${f.token.ageDays} days. Expires about ${day(f.token.expiresOn)}.`, 'token-age')),
    h('div', { class: 'stack' },
      !f.standalone && h('button', { type: 'button', class: 'plain', text: 'Add to Home Screen', onclick: actions.showInstall }),
      !f.demo && h('button', { type: 'button', class: 'plain', text: 'Replace Token', onclick: actions.replaceToken }),
      !f.demo && h('button', { type: 'button', class: 'plain', text: 'Lock', onclick: actions.lock }),
      h('button', { type: 'button', class: 'plain', text: f.demo ? 'Leave the Demo' : 'Open the Demo', onclick: () => actions.setDemo(!f.demo) })),

    h('h3', { text: 'Data Status' }),
    h('dl', { class: 'facts' },
      fact('Prices As Of', day(f.asOf), 'prices-as-of'),
      s?.lastRun && fact('Last Price Job', dayTime(s.lastRun), 'last-job'),
      !f.demo && fact('Last Sync', dayTime(f.lastSync), 'last-sync'),
      !f.demo && fact('Purchases Waiting to Sync', String(f.waiting), 'waiting'),
      s && fact('Stale Funds', named(s.stale ?? []), 'stale'),
      s && fact('Held Prices', named((s.held ?? []).map((x) => x.symbol)), 'held'),
      s && fact('Funds for Review', named([...new Set(review)]), 'review')),

    h('h3', { text: 'Versions' }),
    h('dl', { class: 'facts' },
      fact('Rules Version', f.rulesVersion, 'rules-version'),
      fact('App Commit', f.commit ? f.commit.slice(0, 7) : 'Not published', 'app-commit'),
      s?.engineVersion && fact('Price Job Rules Version', s.engineVersion, 'job-rules-version'),
      s?.appCommit && fact('Price Job Commit', s.appCommit.slice(0, 7), 'job-commit')),

    h('p', { class: 'advice', text: f.advice }));
}
