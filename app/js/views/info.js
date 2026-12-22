/**
 * Info: the settings, the data's status, the app's versions, and the rules and plain-word glossary one step
 * down. In the look of 18 Dec 2026 (draft G): grouped rows with a chevron and facts in cards under small group names,
 * and quiet buttons, since brass is kept for the buying window.
 *
 * @module app/views/info
 */
import { h, fact } from '../dom.js';
import { day, dayTime, usd } from '../format.js';
import { openSheet } from './sheet.js';
import { RULES, ruleLink } from './figure.js';
import { icon } from './icons.js';
import { APPEARANCES } from '../appearance.js';
import { reviewFunds } from '../figures.js';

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
 * @property {'dark' | 'light' | 'auto'} appearance
 * @property {{ state: string, value: string, note: string | null, canTurnOn: boolean, previews: boolean, error: string | null } | null} alerts  what alerts say, or null in the demo, where none are sent
 */

/**
 * @typedef {object} InfoActions
 * @property {() => void} sync
 * @property {() => void} lock
 * @property {() => void} replaceToken
 * @property {() => void} showInstall
 * @property {(on: boolean) => void} setDemo
 * @property {(choice: 'dark' | 'light' | 'auto') => void} setAppearance
 * @property {() => void} turnOnAlerts   asks for permission and subscribes; only ever called from a tap
 * @property {() => void} addToCalendar  hands over the calendar file for the buying window
 */

/** Words the screens use, in plain terms. */
export const GLOSSARY = [
  ['Buying window', 'The first seven days of the month. The monthly purchase is made on a day London trades inside it.'],
  ['Sleeve', 'A group of funds with one job in the plan: the core, growth, or a theme.'],
  ['Target', 'The share of the portfolio a fund or a sleeve is meant to hold.'],
  ['Gap', 'How many dollars a fund is under or over its target share.'],
  ['Limit price', 'The highest price an order will pay for a share, set in IBKR. Here it is the latest close to the cent, or IBKR\u2019s price when one is typed.'],
  ['IBKR\u2019s price now', 'The price IBKR shows for a fund at this moment. Typed on an order ticket, it takes the place of the latest close, and the order is worked out again.'],
  ['Dip', 'A fund that has dropped far enough in one month or three to be worth optional extra cash.'],
  ['Dip bonus', 'An extra purchase made because of a dip. One a month.'],
  ['Cap', 'The most extra cash a fund may take before it passes twice its target.'],
  ['Stale price', 'A price the latest run could not refresh. The last stored close is shown.'],
  ['Held price', 'A large one-day move that waits for a second reading before it is accepted.'],
];

/** @param {string[]} names */
const named = (names) => (names.length ? `${names.length}: ${names.join(', ')}` : '0');

/**
 * A row that opens something: its name, a value where it has one, and a chevron.
 * @param {string} name
 * @param {(opener: HTMLElement) => void} open
 * @param {{ value?: string, id?: string, dialog?: boolean }} [o]
 */
const navRow = (name, open, { value, id, dialog = true } = {}) => h('li', null, h('button', {
  type: 'button', class: 'nav-row', 'data-row': id, 'aria-haspopup': dialog ? 'dialog' : null,
  onclick: (/** @type {Event} */ e) => open(/** @type {HTMLElement} */ (e.currentTarget)),
}, h('span', { text: name }), value && h('span', { class: 'row-value', text: value }), icon('chevron', 18)));

/**
 * @param {InfoFacts} f
 * @param {InfoActions} actions
 * @returns {HTMLElement}
 */
export function infoView(f, actions) {
  const s = f.status;
  const review = reviewFunds(s);
  const current = APPEARANCES.find((a) => a.value === f.appearance) ?? APPEARANCES[0];

  /** @param {HTMLElement} opener */
  const chooseAppearance = (opener) => {
    const sheet = openSheet({
      title: 'Appearance', opener, id: 'appearance',
      content: h('div', { class: 'choices', role: 'radiogroup', 'aria-label': 'Appearance' }, APPEARANCES.map((a) => h('button', {
        type: 'button', class: 'choice', role: 'radio', 'aria-checked': a.value === f.appearance ? 'true' : 'false', 'data-appearance': a.value,
        onclick: () => { sheet.close(); actions.setAppearance(a.value); },
      }, h('span', { text: a.label }), a.value === f.appearance && icon('check', 20)))),
    });
  };

  return h('section', { 'data-view': 'info' },
    h('h2', { class: 'screen-title', text: 'Info' }),

    !f.demo && h('button', { type: 'button', class: 'quiet-button', 'data-sync': '', disabled: f.busy, text: f.busy ? 'Syncing' : 'Sync Now', onclick: actions.sync }),

    h('h3', { text: 'Settings' }),
    h('ul', { class: 'row-group' },
      navRow('Appearance', chooseAppearance, { value: current.label, id: 'appearance' }),
      !f.demo && navRow('Replace Token', () => actions.replaceToken(), { id: 'replace-token', dialog: false }),
      !f.standalone && navRow('Add to Home Screen', () => actions.showInstall(), { id: 'install' })),
    (f.monthly != null || f.token) && h('dl', { class: 'fact-group', 'data-group': 'monthly' },
      f.monthly != null && fact('Monthly amount', usd(f.monthly, 0), 'monthly'),
      f.token && fact('Token age', `${f.token.ageDays} days. Expires about ${day(f.token.expiresOn).replace(/ /g, '\u00a0')}.`, 'token-age')),

    h('h3', { text: 'Alerts' }),
    h('ul', { class: 'row-group' },
      f.alerts?.canTurnOn && navRow('Turn On Alerts', () => actions.turnOnAlerts(), { value: f.alerts.value, id: 'alerts-on', dialog: false }),
      navRow('Add Buying Window to Calendar', () => actions.addToCalendar(), { id: 'calendar', dialog: false })),
    f.alerts && !f.alerts.canTurnOn && h('dl', { class: 'fact-group', 'data-group': 'alerts' }, fact('Alerts', f.alerts.value, 'alerts')),
    f.alerts && (f.alerts.error || f.alerts.note) && h('p', { class: 'quiet small', 'data-alerts-note': '', text: f.alerts.error || f.alerts.note }),
    f.alerts?.previews && h('p', { class: 'quiet small', 'data-previews': '', text: 'Alert texts carry amounts. In iOS Settings, open Notifications, then CapitalOS, and set Show Previews to When Unlocked.' }),

    h('h3', { text: 'Help' }),
    h('ul', { class: 'row-group' },
      navRow('Rules', (opener) => openSheet({
        title: 'Rules', opener, id: 'rules',
        content: h('ul', { class: 'rule-list' }, Object.entries(RULES).map(([key, r]) => h('li', null, ruleLink(key), h('p', { class: 'quiet small', text: r.text })))),
      }), { id: 'rules' }),
      navRow('Glossary', (opener) => openSheet({
        title: 'Glossary', opener, id: 'glossary',
        content: h('dl', { class: 'glossary' }, GLOSSARY.map(([word, meaning]) => h('div', null, h('dt', { text: word }), h('dd', { text: meaning })))),
      }), { id: 'glossary' })),

    h('h3', { text: 'Data status' }),
    h('dl', { class: 'fact-group', 'data-group': 'data-status' },
      fact('Prices as of', day(f.asOf), 'prices-as-of'),
      s?.lastRun && fact('Last price job', dayTime(s.lastRun), 'last-job'),
      !f.demo && fact('Last sync', dayTime(f.lastSync), 'last-sync'),
      !f.demo && fact('Purchases waiting to sync', String(f.waiting), 'waiting'),
      s && fact('Stale funds', named(s.stale ?? []), 'stale'),
      s && fact('Held prices', named((s.held ?? []).map((x) => x.symbol)), 'held'),
      s && fact('Funds for review', named([...new Set(review)]), 'review')),

    h('h3', { text: 'Versions' }),
    h('dl', { class: 'fact-group', 'data-group': 'versions' },
      fact('Rules version', f.rulesVersion, 'rules-version'),
      fact('App commit', f.commit ? f.commit.slice(0, 7) : 'Not published', 'app-commit'),
      s?.engineVersion && fact('Price job rules version', s.engineVersion, 'job-rules-version'),
      s?.appCommit && fact('Price job commit', s.appCommit.slice(0, 7), 'job-commit')),

    h('div', { class: 'stack' },
      !f.demo && h('button', { type: 'button', class: 'quiet-button', text: 'Lock', onclick: actions.lock }),
      h('button', { type: 'button', class: 'quiet-button', text: f.demo ? 'Leave the Demo' : 'Open the Demo', onclick: () => actions.setDemo(!f.demo) })),
    h('p', { class: 'advice', text: f.advice }));
}
