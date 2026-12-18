/**
 * The projection (B, 18 Dec 2026: "improve and enhance the 20 year projection and let it have more functionalities
 * and options and possibilities"; draft G). A quiet card on Portfolio, and the sheet it opens: the middle outcome of
 * the year chosen as the headline, with the low and high outcomes and the money put in under it; the picture, where a
 * tap or a drag chooses a year; four options (the years, the middle return, the monthly amount in $100 steps, the
 * yearly raise of that amount); and what the outcome means. Every figure is the engine's own `projection` and `projFacts`, run again with the options
 * chosen. The sheet opens on the plan's monthly amount, 20 years and no raise, and keeps nothing chosen. The returns are said wherever an outcome is shown, so the raise of the monthly amount is not
 * read as a return (B, 18 Dec 2026: "is it really only 3-5%").
 *
 * @module app/views/projection
 */
import { h, s, fill } from '../dom.js';
import { usd } from '../format.js';
import { bandPaths, bandPoint, yearAt } from '../chart.js';
import { readByTouch } from './charts.js';
import { openSheet } from './sheet.js';
import { RULES, ruleLink } from './figure.js';
import { icon } from './icons.js';
import { projection, projFacts } from '../../../engine/index.js';

/** @import { Result, ProjectionRow } from '../../../engine/types.js' */

/** The options the sheet offers, and the most and least a month (draft G); the middle returns (B, 18 Dec 2026). */
export const YEARS = [10, 20, 30], RAISES = [0, 3, 5], RETURNS = [5, 7, 10], MONTHLY_STEP = 100, MONTHLY_MIN = 100, MONTHLY_MAX = 10000;

/** The three yearly returns in words, for a middle return. @param {number} middle */
export const returnsText = (middle) => `${middle - 3}% (low), ${middle}% (middle) and ${middle + 3}% (high)`;

/**
 * The sheet's options as it opens: the plan's monthly amount, 20 years, a 7% middle return and no raise.
 * @param {Result} result
 * @returns {{ years: number, monthly: number, step: number, rate: number }}
 */
export function openingChoice(result) {
  return { years: 20, monthly: result.proj_facts[0]?.monthly ?? 0, step: 0, rate: 7 };
}

/**
 * The monthly amount one step up or down, inside its limits.
 * @param {number} monthly @param {number} by  +1 or -1
 */
export const stepMonthly = (monthly, by) => Math.min(MONTHLY_MAX, Math.max(MONTHLY_MIN, monthly + by * MONTHLY_STEP));

/**
 * The engine's projection for a choice of options.
 * @param {Result} result
 * @param {{ years: number, monthly: number, step: number, rate: number }} c
 */
export function projectFor(result, c) {
  const rows = projection(result.summary, result.action, { proj_years: c.years, proj_monthly: c.monthly, proj_step: c.step, proj_rate: c.rate });
  return { rows, facts: projFacts(rows, c.rate)[0] };
}

/** The year a projection starts in: the engine's today. @param {Result} result */
const startYear = (result) => Number(String(result.action[0]?.today_iso ?? '').slice(0, 4)) || new Date().getUTCFullYear();

/** A whole-dollar amount. @param {number} n */
const dollars = (n) => usd(n, 0);

/**
 * When a milestone is passed, in words.
 * @param {number | null} year  years from now, or null when it is not passed
 * @param {number} base  the year the projection starts in
 * @param {number} years  the years projected
 */
export const passes = (year, base, years) => (year == null ? `Not in ${years} years` : year === 0 ? 'Already' : `In ${base + year}`);

const W = 353, H = 150, PAD = 8;

/**
 * The card on Portfolio: the band, the middle line and the money put in, and the three outcomes. It opens the sheet.
 * @param {Result} result
 * @returns {HTMLElement | null}
 */
export function projectionCard(result) {
  const facts = result.proj_facts[0];
  if (!facts || result.projection.length < 2) return null;
  const b = bandPaths(result.projection, { width: W, height: 130, pad: PAD });
  const card = h('button', {
    type: 'button', class: 'proj-card', 'data-proj-card': '', 'aria-haspopup': 'dialog',
    'aria-label': `${facts.years}-year projection: low ${dollars(facts.end_low)}, middle ${dollars(facts.end_mid)}, high ${dollars(facts.end_high)}. Show the options.`,
    onclick: (/** @type {Event} */ e) => openProjection(result, /** @type {HTMLElement} */ (e.currentTarget)),
  },
  h('span', { class: 'proj-head' }, h('b', { text: `${facts.years}-year projection` }), h('span', { class: 'go' }, icon('chevron', 18))),
  s('svg', { class: 'chart projection', viewBox: `0 0 ${W} 130`, 'aria-hidden': 'true', preserveAspectRatio: 'none' },
    s('path', { class: 'chart-band', d: b.band }), s('path', { class: 'chart-put-in', d: b.putIn }), s('path', { class: 'chart-line', d: b.mid })),
  h('span', { class: 'proj-three' }, [['Low', facts.end_low, 4], ['Middle', facts.end_mid, 7], ['High', facts.end_high, 10]].map(([name, v, rate]) => h('span', { 'data-outcome': String(name).toLowerCase() }, h('small', { text: `${name}, ${rate}%` }), h('b', { text: dollars(Number(v)) })))),
  h('span', { class: 'proj-note', text: `Steady returns of 4%, 7% and 10% a year. An illustration, not a forecast. The dashed line is the ${dollars(facts.put_in)} put in.` }));
  return h('section', { class: 'proj-block' }, card);
}

/**
 * The projection's sheet.
 * @param {Result} result
 * @param {HTMLElement | null} [opener]
 */
export function openProjection(result, opener = null) {
  const choice = openingChoice(result), base = startYear(result), action = result.action[0];
  const pending = action && action.state !== 'done' ? Number(action.amount_usd) || 0 : 0;
  let at = /** @type {number | null} */ (null);   // the year chosen on the picture; null is the last year

  const label = h('p', { class: 'pr-label', 'data-proj-label': '' }), lead = h('p', { class: 'pr-lead', 'data-proj-mid': '' });
  const range = h('p', { class: 'pr-range', 'data-proj-range': '' });
  const drawing = s('svg', { class: 'chart projection', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img' });
  const hair = h('i', { class: 'pr-hair', 'aria-hidden': 'true' }), dot = h('i', { class: 'pr-dot', 'aria-hidden': 'true' });
  const plot = h('div', { class: 'pr-plot', 'data-proj-plot': '' }, drawing, hair, dot);
  const from = h('span'), to = h('span');
  const means = h('h3', { class: 'pr-means' }), facts = h('dl', { class: 'kv pr-facts', 'data-proj-facts': '' });
  const monthly = h('b', { 'data-proj-monthly': '' });

  /** @param {string} name @param {number[]} values @param {(v: number) => string} text @param {'years' | 'step' | 'rate'} key */
  const pick = (name, values, text, key) => h('div', { class: 'pick', role: 'group', 'aria-label': name }, values.map((v) => h('button', {
    type: 'button', [`data-proj-${key}`]: String(v), text: text(v), onclick: () => { choice[key] = v; if (key === 'years') at = null; draw(); },
  })));
  const years = pick('Years', YEARS, String, 'years'), raise = pick('Yearly raise of the monthly amount', RAISES, (v) => `${v}%`, 'step');
  const returns = pick('Middle return a year', RETURNS, (v) => `${v}%`, 'rate');
  const line = h('p', { class: 'sheet-line', 'data-proj-line': '' });
  const less = h('button', { type: 'button', 'aria-label': 'Less each month', 'data-proj-less': '', text: '−', onclick: () => { choice.monthly = stepMonthly(choice.monthly, -1); draw(); } });
  const more = h('button', { type: 'button', 'aria-label': 'More each month', 'data-proj-more': '', text: '+', onclick: () => { choice.monthly = stepMonthly(choice.monthly, 1); draw(); } });

  let title = /** @type {HTMLElement | null} */ (null);
  function draw() {
    const { rows, facts: f } = projectFor(result, choice), last = rows.length - 1, year = at == null ? last : Math.min(at, last), row = /** @type {ProjectionRow} */ (rows[year]);
    if (title) title.textContent = `${choice.years}-year projection`;
    label.textContent = year === last ? `Middle outcome in ${base + year}` : `Middle outcome after ${year} ${year === 1 ? 'year' : 'years'}, in ${base + year}`;
    lead.textContent = dollars(row.mid);
    range.textContent = `Low ${dollars(row.low)} · High ${dollars(row.high)} · Put in ${dollars(row.put_in)}`;
    const b = bandPaths(rows, { width: W, height: H, pad: PAD });
    drawing.setAttribute('aria-label', `The low, middle and high outcomes from ${base} to ${base + choice.years}, and the money put in. ${label.textContent}: ${lead.textContent}.`);
    fill(drawing, s('path', { class: 'chart-band', d: b.band }), s('path', { class: 'chart-put-in', d: b.putIn }), s('path', { class: 'chart-line', d: b.mid }));
    const p = /** @type {{ x: number, y: number }} */ (bandPoint(rows, year, { width: W, height: H, pad: PAD }));
    // the chosen year is marked by a line and a dot; the last year, where the headline already is, by neither
    hair.hidden = dot.hidden = year === last;
    hair.style.left = dot.style.left = `${(p.x / W) * 100}%`;
    dot.style.top = `${(p.y / H) * 100}%`;
    from.textContent = String(base); to.textContent = String(base + choice.years);
    monthly.textContent = dollars(choice.monthly);
    less.toggleAttribute('disabled', choice.monthly <= MONTHLY_MIN);
    more.toggleAttribute('disabled', choice.monthly >= MONTHLY_MAX);
    for (const btn of years.querySelectorAll('button')) btn.setAttribute('aria-pressed', String(Number(btn.dataset.projYears) === choice.years));
    for (const btn of raise.querySelectorAll('button')) btn.setAttribute('aria-pressed', String(Number(btn.dataset.projStep) === choice.step));
    for (const btn of returns.querySelectorAll('button')) btn.setAttribute('aria-pressed', String(Number(btn.dataset.projRate) === choice.rate));
    line.textContent = `An illustration, not a forecast. Steady yearly returns of ${returnsText(choice.rate)}.${pending > 0 ? ` It counts this month\u2019s ${dollars(pending)}, still to invest.` : ''}`;
    const end = base + f.years;
    means.textContent = `What it means by ${end}`;
    fill(facts, /** @type {Array<[string, string, string]>} */ ([
      ['Growth on money put in', `${dollars(f.growth)} (${Math.round(f.growth_share)}%)`, 'growth'],
      ['In today’s money, at 2.5% inflation', dollars(f.real), 'real'],
      ['Income, taking 4% a year', `${dollars(f.income)} a month`, 'income'],
      ['Passes $100K', passes(f.m100k, base, f.years), 'm100k'],
      ['Passes $250K', passes(f.m250k, base, f.years), 'm250k'],
      ['Passes $500K', passes(f.m500k, base, f.years), 'm500k'],
      ['Passes $1M', passes(f.m1m, base, f.years), 'm1m'],
      [`A 35% fall in ${base + f.crash_year}`, `${dollars(f.crash_before)} to ${dollars(f.crash_after)}`, 'crash'],
      ['Lost if fees were 1.85% a year', dollars(f.fee_saved), 'fees'],
      ['Each extra $100 a month adds', dollars(f.extra100), 'extra'],
    ]).map(([name, value, key]) => h('div', { class: 'fact', 'data-proj-fact': key }, h('dt', { text: name }), h('dd', { text: value }))));
  }

  // A tap or a drag on the picture chooses a year; the year stays when the finger lifts.
  readByTouch(plot, (x, width) => { const y = yearAt(x, width, choice.years); if (y !== at) { at = y; draw(); } }, () => {});

  const content = h('div', { class: 'proj-sheet', 'data-proj-sheet': '' },
    line,
    label, lead, range, plot,
    h('p', { class: 'pr-caption' }, from, h('span', { text: 'Dashed: money put in. Drag for a year.' }), to),
    h('div', { class: 'pr-controls' },
      h('div', { class: 'pr-row' }, h('span', { text: 'Years' }), years),
      h('div', { class: 'pr-row' }, h('span', { text: 'Middle return a year' }), returns),
      h('div', { class: 'pr-row' }, h('span', { text: 'Each month' }), h('div', { class: 'stepper', role: 'group', 'aria-label': 'Each month' }, less, monthly, more)),
      h('div', { class: 'pr-row' }, h('span', { text: 'Raise it each year' }), raise)),
    means, facts,
    h('p', { class: 'behind-rule', text: RULES.projection.text }), ruleLink('projection'));
  draw();
  const sheet = openSheet({ title: `${choice.years}-year projection`, content, opener, id: 'projection' });
  title = sheet.el.querySelector('.sheet-head h2');
  return sheet;
}
