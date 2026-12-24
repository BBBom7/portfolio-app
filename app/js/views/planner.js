/**
 * The investment planner (B, 24 Dec 2026: "a systematic investment planner in the app so i can calculate"). One of
 * three questions at a time: the value steady investing leads to, the monthly amount a goal needs, or the time a goal
 * takes. The answer is the headline; under it the same answer at 3 points less and 3 points more a year, the money put
 * in, and the picture, read by touch; then what goes into it, each figure turned on a ruler or typed; then what it
 * means. Every figure is the engine's own `planner`.
 *
 * It opens on the owner's own figures: the portfolio's value now, the plan's monthly amount, 20 years, 7% and no raise.
 * What is changed is kept while the app is open and dropped when it locks. Nothing is stored.
 *
 * @module app/views/planner
 */
import { h, s, fill } from '../dom.js';
import { usd } from '../format.js';
import { bandPaths, bandPoint, yearAt } from '../chart.js';
import { readByTouch } from './charts.js';
import { RULES, ruleLink } from './figure.js';
import { icon } from './icons.js';
import { planner } from '../../../engine/index.js';

/** @import { Result, Plan, PlanInput } from '../../../engine/types.js' */

/** @typedef {'monthly' | 'goal' | 'years' | 'rate' | 'step' | 'start'} FieldKey */
/**
 * What is chosen. An amount left as null follows the portfolio: its value now, the plan's monthly amount, and the
 * first round goal past what the plan reaches in 20 years.
 * @typedef {{ find: PlanInput['find'], monthly: number | null, start: number | null, goal: number | null, years: number, rate: number, step: number, field: FieldKey }} PlannerChoice
 */
/** What the portfolio gives the planner to open on. @typedef {{ start: number, put: number, monthly: number, goal: number, pending: number, today: string }} Opening */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const GOALS = [100000, 250000, 500000, 1000000, 2000000, 5000000, 10000000];

/** @returns {PlannerChoice} */
export const openingChoice = () => ({ find: 'value', monthly: null, start: null, goal: null, years: 20, rate: 7, step: 0, field: 'monthly' });

/** Whether anything was changed from the owner's own figures. @param {PlannerChoice} c */
export const isChanged = (c) => c.monthly !== null || c.start !== null || c.goal !== null || c.years !== 20 || c.rate !== 7 || c.step !== 0;

/**
 * The owner's own figures, as the projection on Portfolio starts from them.
 * @param {Result} result
 * @returns {Opening}
 */
export function openingFrom(result) {
  const a = result.action[0], first = result.projection[0], end = result.proj_facts[0]?.end_mid ?? 0;
  return {
    start: first?.mid ?? 0, put: first?.put_in ?? 0, monthly: a?.monthly_usd ?? 0,
    goal: GOALS.find((g) => g > end) ?? /** @type {number} */ (GOALS.at(-1)),
    pending: a && a.state !== 'done' ? Number(a.amount_usd) || 0 : 0, today: String(a?.today_iso ?? ''),
  };
}

/** The figures in use: what was chosen, or the owner's own. @param {PlannerChoice} c @param {Opening} o @returns {PlanInput} */
export const inputOf = (c, o) => ({
  find: c.find, start: c.start ?? o.start, put: c.start ?? o.put, monthly: c.monthly ?? o.monthly, goal: c.goal ?? o.goal, years: c.years, rate: c.rate, step: c.step,
});

// ---------- the figures that go in ----------

/** Evenly spaced values, stretch by stretch. @param {Array<[number, number, number]>} parts  from, to, by */
const ladder = (parts) => [...new Set(parts.flatMap(([from, to, by]) => Array.from({ length: Math.round((to - from) / by) + 1 }, (_, i) => Math.round((from + i * by) * 100) / 100)))];

/** An amount as a ruler's mark: $750, $20K, $1.5M. @param {number} v */
const short = (v) => (v >= 1e6 ? `$${v / 1e6}M` : v >= 1e4 ? `$${v / 1e3}K` : usd(v, 0));
/** An amount in a narrow column: whole dollars, and from ten million in millions or billions. @param {number} v */
const narrow = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(1)}B` : v >= 1e7 ? `$${(v / 1e6).toFixed(1)}M` : usd(v, 0));
const dollars = (/** @type {number} */ v) => usd(v, 0), percentOf = (/** @type {number} */ v) => `${v}%`, count = (/** @type {number} */ v) => String(v);
const fifth = (/** @type {number} */ _v, /** @type {number} */ i) => i % 5 === 0;

/**
 * The figures that go in: the name, the values a ruler or a button steps through, how far apart the ruler's marks are,
 * which of them are lettered, how a value reads, and the least and most that can be typed.
 * @type {Record<FieldKey, { name: string, values: number[], gap: number, major: (v: number, i: number) => boolean, mark: (v: number) => string, text: (v: number) => string, min: number, max: number, digits: number }>}
 */
export const FIELDS = {
  monthly: { name: 'Each month', values: ladder([[0, 1000, 50], [1000, 5000, 100], [5000, 20000, 500]]), gap: 12, major: fifth, mark: short, text: dollars, min: 0, max: 100000, digits: 0 },
  goal: { name: 'Goal', values: ladder([[1000, 1000, 1], [5000, 100000, 5000], [100000, 500000, 20000], [500000, 1e6, 50000], [1e6, 3e6, 1e5], [3e6, 1e7, 2e5]]), gap: 12, major: fifth, mark: short, text: dollars, min: 1000, max: 1e8, digits: 0 },
  years: { name: 'Years', values: ladder([[1, 50, 1]]), gap: 14, major: (v) => v % 5 === 0, mark: count, text: count, min: 1, max: 50, digits: 0 },
  rate: { name: 'Yearly return', values: ladder([[0, 15, 0.5]]), gap: 20, major: (v) => Number.isInteger(v), mark: percentOf, text: percentOf, min: 0, max: 15, digits: 1 },
  step: { name: 'Yearly raise', values: ladder([[0, 15, 1]]), gap: 30, major: () => true, mark: percentOf, text: percentOf, min: 0, max: 25, digits: 1 },
  start: { name: 'Start', values: ladder([[0, 10000, 500], [10000, 100000, 2000], [100000, 1e6, 20000]]), gap: 12, major: fifth, mark: short, text: narrow, min: 0, max: 1e8, digits: 0 },
};

/**
 * What a chosen figure needs said, under the ruler; nothing for the others. The returns are the evidence rule 8 records.
 * @param {FieldKey} key @param {PlannerChoice} c @param {Opening} o
 */
export function fieldNote(key, c, o) {
  if (key === 'rate') return 'S&P 500, 1928 to 2025: about 10% a year. J.P. Morgan’s 2026 outlook for large US shares: 6.7%.';
  if (key === 'step') return 'Lifts the monthly amount once a year. Not a return.';
  if (key === 'start' && c.start === null) return `The portfolio’s value now${o.pending > 0 ? ` and this month’s ${usd(o.pending, 0)}, still to invest` : ''}.`;
  return '';
}

/** What goes into each question: the two that matter most, then the rest. @type {Record<PlanInput['find'], FieldKey[]>} */
export const ASKS = { value: ['monthly', 'years', 'rate', 'step', 'start'], monthly: ['goal', 'years', 'rate', 'step', 'start'], years: ['goal', 'monthly', 'rate', 'step', 'start'] };
const QUESTIONS = /** @type {Array<[PlanInput['find'], string]>} */ ([['value', 'Value'], ['monthly', 'Monthly Amount'], ['years', 'Time']]);

/** The place of the value nearest to one, on a field's list. @param {number[]} values @param {number} v */
export const nearest = (values, v) => values.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(values[best] - v) ? i : best), 0);

/**
 * A typed figure: "$1,250", "7.5%" or "1250". Held inside the field's limits; null when it is not a number.
 * @param {FieldKey} key @param {string} text
 * @returns {number | null}
 */
export function typedValue(key, text) {
  const f = FIELDS[key], bare = text.replace(/[$,%\s]/g, '');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(bare)) return null;
  return Math.min(f.max, Math.max(f.min, Number(Number(bare).toFixed(f.digits))));
}

// ---------- the answer in words ----------

/** A number of months as years and months, each figure with its word. @param {number} months @returns {Array<[string, string]>} */
export function timeParts(months) {
  const y = Math.floor(months / 12), m = months % 12;
  return [y > 0 && [String(y), y === 1 ? 'year' : 'years'], (m > 0 || y === 0) && [String(m), m === 1 ? 'month' : 'months']].filter((x) => x !== false).map((x) => /** @type {[string, string]} */ (x));
}
/** The same in a narrow column. @param {number | null} months */
const timeShort = (months) => (months === null ? '50+ yr' : months === 0 ? 'Now' : [Math.floor(months / 12) > 0 && `${Math.floor(months / 12)} yr`, months % 12 > 0 && `${months % 12} mo`].filter(Boolean).join(' '));

/** The month a number of months from a day: "Apr 2053". @param {string} iso @param {number} months */
export function monthAfter(iso, months) {
  const at = Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7)) - 1 + months;
  return `${MONTHS[at % 12]} ${Math.floor(at / 12)}`;
}

/** A small figure's name: the return it is at. @param {number} r */
const atReturn = (r) => `At ${r}% a year`;

/**
 * The answer's words: its name, the figure, one line that sets it against the plan, and the three small figures.
 * @param {Plan} p @param {PlanInput} i @param {Opening} o
 * @returns {{ label: string, lead: Array<[string, string]>, line: string, three: Array<[string, string]> }}
 */
export function answerWords(p, i, o) {
  const by = Number(o.today.slice(0, 4)) + i.years, at = atReturn;
  /** @type {[string, string]} */
  const putIn = ['Put in', narrow(p.put_in)];
  if (p.find === 'monthly') {
    const m = Number(p.answer), more = m - o.monthly, raised = i.step > 0 && m > 0;
    return {
      label: raised ? `Each month in year 1, for ${dollars(i.goal)}` : `Each month, for ${dollars(i.goal)} by ${by}`, lead: [[dollars(m), '']],
      line: m === 0 ? 'The start reaches the goal by itself' : Math.abs(more) < 1 ? 'The plan’s monthly amount' : `${dollars(Math.abs(more))} ${more > 0 ? 'more' : 'less'} than the plan’s ${dollars(o.monthly)}`,
      three: [[at(p.low_rate), narrow(Number(p.low))], [at(p.high_rate), narrow(Number(p.high))], putIn],
    };
  }
  if (p.find === 'years') {
    return {
      label: `Time to ${dollars(i.goal)}`, lead: p.answer === null ? [['50+', 'years']] : p.answer === 0 ? [['Reached', '']] : timeParts(p.answer),
      line: p.answer === null ? `Not reached in 50 years at ${i.rate}% a year` : p.answer === 0 ? 'The start is already past the goal' : `Reached in ${monthAfter(o.today, p.answer)}`,
      three: [[at(p.low_rate), timeShort(p.low)], [at(p.high_rate), timeShort(p.high)], putIn],
    };
  }
  // the same years and return with the plan's own amounts, so the difference is what the changed amounts do: named by
  // the monthly amount when that alone was changed
  const own = Number(planner({ ...i, start: o.start, put: o.put, monthly: o.monthly, step: 0 }).answer), more = Math.round(Number(p.answer)) - Math.round(own), alone = i.step === 0 && i.start === o.start;
  return {
    label: `Value in ${by}`, lead: [[dollars(Number(p.answer)), '']],
    line: Math.abs(more) < 1 ? `At the plan’s ${dollars(o.monthly)} a month` : `${dollars(Math.abs(more))} ${more > 0 ? 'more' : 'less'} than ${alone ? `at the plan’s ${dollars(o.monthly)} a month` : 'with the plan’s own amounts'}`,
    three: [[at(p.low_rate), narrow(Number(p.low))], [at(p.high_rate), narrow(Number(p.high))], putIn],
  };
}

/**
 * What the answer means, as rows.
 * @param {Plan} p @param {Opening} o
 * @returns {Array<[string, string, string]>} label, value, and a name for the tests
 */
export function meaning(p, o) {
  const f = p.facts, base = Number(o.today.slice(0, 4));
  if (!f || p.months === 0) return [];
  const rows = /** @type {Array<[string, string, string] | false>} */ ([
    [`Growth, ${Math.round(f.growth_share)}% of the value`, narrow(f.growth), 'growth'],
    ['In today’s money, at 2.5% inflation', narrow(f.real), 'real'],
    ['Income, taking 4% a year', `${narrow(f.income)} a month`, 'income'],
    p.find !== 'monthly' && ['Each extra $100 a month adds', dollars(f.extra100), 'extra'],
    f.delay !== null && ['A start one year later', p.find === 'monthly' ? `${dollars(f.delay)} more a month` : `${dollars(f.delay)} less`, 'delay'],
    f.crash_year > 0 && [`A 35% fall in ${base + f.crash_year}`, `${narrow(f.crash_before)} to ${narrow(f.crash_after)}`, 'crash'],
    ['Lost if fees were 1.85% a year', narrow(f.fee_lost), 'fees'],
  ]);
  return rows.filter((r) => r !== false);
}

// ---------- the parts ----------

const W = 353, H = 150, PAD = 8;

/**
 * The answer and its picture. A finger on the picture reads a year: the headline and the three figures are that
 * year's while it is held.
 * @param {(held: boolean) => void} onHold
 */
function answerBlock(onHold) {
  const label = h('p', { class: 'plan-label', 'data-plan-label': '' }), lead = h('p', { class: 'plan-lead', 'data-plan-answer': '' }), line = h('p', { class: 'plan-line', 'data-plan-line': '' });
  const three = h('dl', { class: 'plan-three', 'data-plan-three': '' });
  const drawing = s('svg', { class: 'chart projection plan-picture', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img' });
  const hair = h('i', { class: 'pr-hair', 'aria-hidden': 'true' }), dot = h('i', { class: 'pr-dot', 'aria-hidden': 'true' }), goal = h('span', { class: 'plan-goal', 'aria-hidden': 'true' }, h('b'));
  const plot = h('div', { class: 'pr-plot', 'data-plan-plot': '' }, drawing, goal, hair, dot), from = h('span'), to = h('span'), key = h('span');
  let now = /** @type {{ p: Plan, i: PlanInput, o: Opening } | null} */ (null), at = /** @type {number | null} */ (null);

  /** @param {{ label: string, lead: Array<[string, string]>, line: string, three: Array<[string, string]> }} w */
  function say(w) {
    label.textContent = w.label;
    fill(lead, w.lead.flatMap(([n, unit], k) => [k > 0 && ' ', h('b', { text: n }), unit && h('small', { text: ` ${unit}` })]).filter((x) => x !== ''));
    lead.style.setProperty('--chars', String(w.lead[0][0].length));   // a long figure is set smaller, so it stays on one line
    line.textContent = w.line;
    fill(three, w.three.map(([name, v]) => h('div', null, h('dt', { text: name }), h('dd', { text: v }))));
  }
  function draw() {
    if (!now) return;
    const { p, i, o } = now, rows = p.rows, last = rows.length - 1, base = Number(o.today.slice(0, 4)), box = { width: W, height: H, pad: PAD };
    const row = at === null ? null : rows[Math.min(at, last)];
    if (row) {
      say({
        label: row.year === 0 ? 'Value now' : `Value after ${row.year} ${row.year === 1 ? 'year' : 'years'}, in ${base + row.year}`, lead: [[dollars(row.mid), '']], line: `At ${dollars(p.monthly)} a month and ${i.rate}% a year`,
        three: [[atReturn(p.low_rate), narrow(row.low)], [atReturn(p.high_rate), narrow(row.high)], ['Put in', narrow(row.put_in)]],
      });
    } else say(answerWords(p, i, o));
    const b = bandPaths(rows, box), top = b.max > 0 ? b.max : 1;
    drawing.setAttribute('aria-label', `The value from ${base} to ${base + last} at ${p.low_rate}%, ${i.rate}% and ${p.high_rate}% a year, and the money put in.`);
    fill(drawing, s('path', { class: 'plan-band', d: b.band }), s('path', { class: 'chart-put-in', d: b.putIn }), s('path', { class: 'plan-mid', d: b.mid }));
    const high = H - PAD - (i.goal / top) * (H - 2 * PAD);
    goal.hidden = p.find === 'value' || high < PAD || i.goal <= i.start;   // off the top, or passed before the start
    if (!goal.hidden) { goal.style.top = `${(high / H) * 100}%`; /** @type {HTMLElement} */ (goal.firstElementChild).textContent = `Goal ${short(i.goal)}`; }
    const q = /** @type {{ x: number, y: number }} */ (bandPoint(rows, row ? row.year : last, box));
    hair.hidden = dot.hidden = !row;
    hair.style.left = dot.style.left = `${(q.x / W) * 100}%`;
    dot.style.top = `${(q.y / H) * 100}%`;
    from.textContent = String(base); to.textContent = String(base + last);
    key.textContent = `Shaded: ${p.low_rate}% to ${p.high_rate}% · Dashed: put in`;
  }
  readByTouch(plot, (x, width) => { const y = yearAt(x, width, (now?.p.rows.length ?? 1) - 1); if (y !== at) { at = y; onHold(true); draw(); } }, () => { at = null; onHold(false); draw(); });
  return {
    parts: [label, lead, line, three, plot, h('p', { class: 'pr-caption' }, from, key, to)],
    /** @param {Plan} p @param {PlanInput} i @param {Opening} o */
    show(p, i, o) { now = { p, i, o }; draw(); },
  };
}

/**
 * The choice of question.
 * @param {PlannerChoice} choice @param {() => void} changed
 */
function questionPick(choice, changed) {
  const el = h('div', { class: 'pick plan-pick', role: 'group', 'aria-label': 'What to work out' }, QUESTIONS.map(([find, name]) => h('button', {
    type: 'button', 'data-plan-find': find, text: name, onclick: () => { choice.find = find; if (!ASKS[find].includes(choice.field)) choice.field = ASKS[find][0]; changed(); },
  })));
  return { el, show: () => { for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.planFind === choice.find)); } };
}

/**
 * A figure being typed: it takes the place of the figure shown, and Done or leaving it keeps what was typed.
 * @param {FieldKey} key @param {() => number} value @param {(v: number) => void} keep @param {() => void} done
 */
function typeIn(key, value, keep, done) {
  const f = FIELDS[key];
  let open = true;
  const input = /** @type {HTMLInputElement} */ (h('input', { type: 'text', class: 'plan-type', inputmode: f.digits ? 'decimal' : 'numeric', enterkeyhint: 'done', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': f.name, 'data-plan-type': key }));
  input.value = String(Number(value().toFixed(f.digits)));
  const was = input.value;
  const finish = (/** @type {boolean} */ kept) => {
    if (!open) return;
    open = false;
    const v = typedValue(key, input.value);
    if (kept && v !== null && input.value !== was) keep(v);
    done();
  };
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finish(true); } if (e.key === 'Escape') { e.stopPropagation(); finish(false); } });
  return input;
}

/**
 * The ruler: a strip of marks that slides under a fixed needle, as a dial does. The value under the needle is the
 * figure. It is an ordinary scrolling strip, so it moves and settles as every list on the phone does.
 * @param {(v: number) => void} onTurn
 */
function ruler(onTurn) {
  const strip = h('div', { class: 'ruler-strip', role: 'slider', tabindex: '0', 'data-plan-ruler': '' }), el = h('div', { class: 'ruler' }, strip, h('i', { class: 'ruler-needle', 'aria-hidden': 'true' }));
  let key = /** @type {FieldKey | null} */ (null), at = 0;
  const place = () => { if (key) strip.scrollLeft = at * FIELDS[key].gap; };
  /** @param {number} i */
  const turn = (i) => { if (!key) return; const { values } = FIELDS[key], to = Math.min(values.length - 1, Math.max(0, i)); if (to !== at) { at = to; onTurn(values[to]); } };
  strip.addEventListener('scroll', () => { if (key) turn(Math.round(strip.scrollLeft / FIELDS[key].gap)); }, { passive: true });
  strip.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5, Home: -1e4, End: 1e4 }[e.key];
    if (by) { e.preventDefault(); turn(at + by); place(); }
  });
  // a mouse drags the strip, as a finger scrolls it
  let grab = /** @type {{ x: number, left: number } | null} */ (null);
  strip.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { grab = { x: e.clientX, left: strip.scrollLeft }; strip.setPointerCapture(e.pointerId); } });
  strip.addEventListener('pointermove', (e) => { if (grab) strip.scrollLeft = grab.left - (e.clientX - grab.x); });
  for (const name of ['pointerup', 'pointercancel']) strip.addEventListener(name, () => { grab = null; });
  new ResizeObserver(place).observe(strip);
  return {
    el,
    /** @param {FieldKey} next @param {number} v */
    show(next, v) {
      const f = FIELDS[next], i = nearest(f.values, v);
      if (next !== key) {
        key = next; at = i;
        el.style.setProperty('--gap', `${f.gap}px`);
        fill(strip, f.values.map((x, k) => (f.major(x, k) ? h('i', { class: 'major' }, h('span', { text: f.mark(x) })) : h('i'))));
        place();
      } else if (i !== at) { at = i; place(); }
      strip.setAttribute('aria-label', f.name);
      strip.setAttribute('aria-valuemin', String(f.values[0])); strip.setAttribute('aria-valuemax', String(Math.max(v, f.values[f.values.length - 1])));
      // a figure typed past the ruler's ends has no place on it, so the needle points at none
      el.toggleAttribute('data-past', v < f.values[0] || v > f.values[f.values.length - 1]);
      strip.setAttribute('aria-valuenow', String(v)); strip.setAttribute('aria-valuetext', f.text(v));
    },
  };
}

/** The figure a field has now. @param {FieldKey} key @param {PlanInput} i */
const valueOf = (key, i) => i[key];

/**
 * The figures as tiles with one ruler under them: a tap chooses the tile the ruler turns, a tap on the chosen one
 * types its figure.
 * @param {PlannerChoice} choice @param {() => PlanInput} input @param {() => void} changed @param {Opening} o
 */
function tiles(choice, input, changed, o) {
  const grid = h('div', { class: 'plan-tiles' }), note = h('p', { class: 'plan-note', 'data-plan-note': '' });
  const dial = ruler((v) => { choice[choice.field] = v; changed(); });
  let typing = /** @type {FieldKey | null} */ (null);
  function show() {
    if (typing) return;
    const i = input(), keys = ASKS[choice.find];
    // the tiles are kept while the question is: a tile being pressed is not drawn again under the finger
    if ([...grid.children].map((t) => t.getAttribute('data-plan-field')).join() !== keys.join()) {
      fill(grid, keys.map((key) => h('button', { type: 'button', class: 'plan-tile', 'data-plan-field': key, onclick: () => press(key) }, h('small', { text: FIELDS[key].name }), h('b'), icon('pencil', 14))));
    }
    for (const tile of /** @type {Iterable<HTMLElement>} */ (grid.children)) {
      const key = /** @type {FieldKey} */ (tile.dataset.planField), on = key === choice.field, text = FIELDS[key].text(Number(valueOf(key, i).toFixed(FIELDS[key].digits)));
      tile.setAttribute('aria-pressed', String(on));
      tile.setAttribute('aria-label', `${FIELDS[key].name}, ${text}. ${on ? 'Type it' : 'Turn it on the ruler'}`);
      /** @type {HTMLElement} */ (tile.querySelector('b')).textContent = text;
    }
    dial.show(choice.field, valueOf(choice.field, i));
    note.textContent = fieldNote(choice.field, choice, o);
  }
  /** @param {FieldKey} key */
  function press(key) {
    if (key !== choice.field) { choice.field = key; show(); return; }
    const tile = /** @type {HTMLElement} */ (grid.querySelector(`[data-plan-field="${key}"]`));
    typing = key;
    const field = h('div', { class: 'plan-tile typing', 'data-plan-field': key }, h('small', { text: FIELDS[key].name }),
      typeIn(key, () => valueOf(key, input()), (v) => { choice[key] = v; }, () => { typing = null; field.replaceWith(tile); changed(); }));
    tile.replaceWith(field);
    const box = /** @type {HTMLInputElement} */ (field.querySelector('input'));
    box.focus(); box.select();
  }
  return { el: h('div', { class: 'plan-dials' }, grid, dial.el, note), show };
}

/**
 * The planner's page. Every change works the answer out again.
 * @param {object} p
 * @param {Result | null} p.result
 * @param {PlannerChoice} p.choice                    changed in place, and kept by the app while it is open
 * @param {(changed: boolean) => void} [p.onChanged]  told after each drawing whether anything differs from the owner's own figures
 * @returns {HTMLElement}
 */
export function plannerView({ result, choice, onChanged = () => {} }) {
  if (!result) return h('section', { 'data-view': 'planner' }, h('p', { text: 'The data has not been loaded on this phone yet.' }));
  const o = openingFrom(result), input = () => inputOf(choice, o), base = Number(o.today.slice(0, 4));
  // a form, so that a sync that ends while a figure is being turned or typed leaves the page alone
  const view = h('form', { 'data-view': 'planner', 'aria-label': 'Investment planner', onsubmit: (/** @type {Event} */ e) => e.preventDefault() });
  const pick = questionPick(choice, draw), answer = answerBlock((held) => view.toggleAttribute('data-touch', held)), dials = tiles(choice, input, draw, o);
  const title = h('h3', { class: 'pr-means' }), facts = h('dl', { class: 'kv pr-facts', 'data-plan-facts': '' }), means = h('section', { class: 'plan-means' }, title, facts);
  function draw() {
    const i = input(), p = planner(i), rows = meaning(p, o);
    pick.show(); answer.show(p, i, o); dials.show();
    means.hidden = rows.length === 0;
    title.textContent = p.find === 'years' ? `What it means in ${monthAfter(o.today, p.months)}` : `What it means by ${base + i.years}`;
    fill(facts, rows.map(([name, value, key]) => h('div', { class: 'fact', 'data-plan-fact': key }, h('dt', { text: name }), h('dd', { text: value }))));
    onChanged(isChanged(choice));
  }
  view.append(h('section', { class: 'hero ink-card plan-hero', 'data-hero': '' }, pick.el, answer.parts), h('section', { class: 'plan-inputs' }, dials.el), means,
    h('section', { class: 'plan-about' }, h('p', { class: 'behind-rule', text: RULES.planner.text }), ruleLink('planner')));
  draw();
  return view;
}
