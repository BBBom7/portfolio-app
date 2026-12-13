#!/usr/bin/env node
// Measures contrast over the design tokens. WCAG AA: 4.5:1 for text, 3:1 for large text and chart marks.
//
// Every pair below is a color as it is used: what is drawn, and what it is drawn on. A see-through color is
// measured as it lands on what is behind it. Each ticker pill is measured at both ends with its white ticker.
// Edges that carry no meaning alone (a hairline, a control's outline, an empty track) are measured and shown,
// and are held to no bar.
//
// Usage: node scripts/contrast-check.mjs     (prints the report; exits 1 if a pair is under its bar)

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO } from './site-files.mjs';

/** @param {string} hex #RRGGBB @returns {number[]} */
const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** @param {string} hex */
const luminance = (hex) => {
  const [r, g, b] = channels(hex).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * @param {string} a #RRGGBB
 * @param {string} b #RRGGBB
 * @returns {number} from 1 to 21
 */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * A color as it lands on what is behind it.
 * @param {string} color   #RRGGBB, or rgb(r g b / a%)
 * @param {string} behind  #RRGGBB
 * @returns {string} #RRGGBB
 */
export function over(color, behind) {
  const m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)%\)$/.exec(color);
  if (!m) { if (!/^#[0-9A-Fa-f]{6}$/.test(color)) throw new Error(`not a color this check reads: ${color}`); return color.toUpperCase(); }
  const a = Number(m[4]) / 100, back = channels(behind);
  return '#' + [1, 2, 3].map((i) => Math.round(Number(m[i]) * a + back[i - 1] * (1 - a)).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** @returns {{ dark: Record<string, string>, light: Record<string, string>, ink: Record<string, string> }} the tokens of each color scheme, light falling back to dark, and what the light scheme's ink card sets inside it */
export function readTokens() {
  const css = readFileSync(join(REPO, 'app/css/tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  /** @param {string} selector */
  const block = (selector) => {
    const at = css.indexOf(`${selector} {`);
    if (at < 0) throw new Error(`no ${selector} rule in tokens.css`);
    return Object.fromEntries([...css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at)).matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  };
  return { dark: block(':root'), light: block(':root[data-scheme="light"]'), ink: block(':root[data-scheme="light"] .ink-card') };
}

/**
 * Text and chart pairs. `bg` may be a stack, drawn from the back: the last is the surface right under the mark.
 * @type {Array<{ fg: string, bg: string | string[], bar: 4.5 | 3, what: string }>}
 */
export const PAIRS = [
  { fg: '--text', bg: '--bg', bar: 4.5, what: 'text on the page' },
  { fg: '--text', bg: '--surface', bar: 4.5, what: 'text on a card or a sheet' },
  { fg: '--text', bg: '--raised', bar: 4.5, what: 'text on an order ticket' },
  { fg: '--text-2', bg: '--bg', bar: 4.5, what: 'quiet text and tab labels on the page' },
  { fg: '--text-2', bg: '--surface', bar: 4.5, what: 'quiet text on a card or a sheet' },
  { fg: '--text-2', bg: '--raised', bar: 4.5, what: 'quiet text on an order ticket' },
  { fg: '--tab-current', bg: '--bg', bar: 4.5, what: 'the current tab\'s label and icon' },
  { fg: '--on-accent', bg: '--accent', bar: 4.5, what: 'lettering on the brass button' },
  { fg: '--on-mark', bg: '--mark-fill', bar: 4.5, what: 'the number on the filled day-mark' },
  { fg: '--hero-text', bg: '--hero-bg', bar: 4.5, what: 'text on the decision card' },
  { fg: '--hero-text-2', bg: '--hero-bg', bar: 4.5, what: 'quiet text on the decision card' },
  { fg: '--gain', bg: '--bg', bar: 4.5, what: 'a gain, with its sign and arrow' },
  { fg: '--loss', bg: '--bg', bar: 4.5, what: 'a loss, with its sign and arrow' },
  { fg: '--on-fill-2', bg: '--fill-2', bar: 4.5, what: 'lettering on "Mark Filled"' },
  { fg: '--on-card-action', bg: '--card-action', bar: 4.5, what: 'lettering on "I Bought Some", on a dip\'s card' },
  { fg: '--on-step-on', bg: ['--surface', '--step-on'], bar: 4.5, what: 'a reached dip level: its name, where it starts, and its check' },
  { fg: '--on-step-current', bg: ['--surface', '--step-current'], bar: 4.5, what: 'the current dip level: its name, where it starts, and its check' },
  { fg: '--step-off-text', bg: ['--surface', '--step-off-bg'], bar: 4.5, what: 'a dip level not reached: its name, on the step' },
  { fg: '--text-2', bg: ['--surface', '--step-off-bg'], bar: 4.5, what: 'a dip level not reached: where it starts' },
  { fg: '--text', bg: ['--surface', '--panel'], bar: 4.5, what: 'a dip\'s suggested extra and its shares, in their panel' },
  { fg: '--text-2', bg: ['--surface', '--panel'], bar: 4.5, what: 'the words "Suggested extra" in their panel' },
  { fg: '--text', bg: ['--raised', '--bg'], bar: 4.5, what: 'the quantity and the limit price on an order ticket' },
  { fg: '--text-2', bg: ['--raised', '--bg'], bar: 4.5, what: 'the label of a field on an order ticket' },
  { fg: '--step-ring', bg: '--surface', bar: 3, what: 'the ring around the current dip level, against its card' },
  { fg: '--on-gain', bg: '--gain', bar: 3, what: 'the check on the green dot of a filled order' },
  { fg: '--mark-edge', bg: '--bg', bar: 3, what: 'the outline of an open day-mark' },
  { fg: '--mark-fill', bg: '--bg', bar: 3, what: 'the filled day-mark against the page' },
  { fg: '--chart-line', bg: '--bg', bar: 3, what: 'a chart line' },
  { fg: '--chart-line', bg: ['--bg', '--chart-fill'], bar: 3, what: 'a chart line over its own fill' },
  { fg: '--bar-fill', bg: '--track', bar: 3, what: 'a bar fill on its track' },
  { fg: '--text', bg: '--track', bar: 3, what: 'a target line across a bar\'s track' },
  { fg: '--text', bg: '--bg', bar: 3, what: 'a target mark, a chart\'s end dot and a purchase mark' },
  { fg: '--text-2', bg: '--bg', bar: 3, what: 'the dashed "put in" line of the projection' },
  // Families (B, 13 Dec 2026): a family's band is its deep shade with white lettering; a fund's bar is the family's
  // color on the family's tint; a gap under its target is lettered in the family's ink on that tint
  ...['core', 'growth', 'theme', 'other'].flatMap((f) => [
    { fg: '--on-family', bg: `--family-${f}-deep`, bar: /** @type {const} */ (4.5), what: `a family's name and weight on its band (${f})` },
    { fg: '--on-family-2', bg: `--family-${f}-deep`, bar: /** @type {const} */ (4.5), what: `a family's target on its band (${f})` },
    { fg: '--on-family', bg: [`--family-${f}-deep`, '--family-chip'], bar: /** @type {const} */ (4.5), what: `a family's gap over its target, in its chip on the band (${f})` },
    { fg: '--on-family', bg: [`--family-${f}-deep`, '--family-track'], bar: /** @type {const} */ (3), what: `a family's weight as a white bar on its track (${f})` },
    { fg: `--family-${f}`, bg: ['--surface', `--family-${f}-tint`], bar: /** @type {const} */ (3), what: `a fund's bar on its family's tinted track (${f})` },
    { fg: `--family-${f}-ink`, bg: ['--surface', `--family-${f}-tint`], bar: /** @type {const} */ (4.5), what: `a fund's gap under its target, in its family's chip (${f})` },
  ]),
  // Today's mix (B, 13 Dec 2026): each family a tile on its tint, its parts of the two bars in its color on the card
  ...['core', 'growth', 'theme'].flatMap((f) => [
    { fg: '--text', bg: ['--surface', `--family-${f}-tint`], bar: /** @type {const} */ (4.5), what: `a family's name and weight on its tile (${f})` },
    { fg: '--text-2', bg: ['--surface', `--family-${f}-tint`], bar: /** @type {const} */ (4.5), what: `a family's target, and a gap over its target, on its tile (${f})` },
    { fg: `--family-${f}`, bg: ['--surface', `--family-${f}-tint`], bar: /** @type {const} */ (3), what: `a family's swatch on its tile (${f})` },
    { fg: `--family-${f}`, bg: '--surface', bar: /** @type {const} */ (3), what: `a family's part of the mix bars (${f})` },
    { fg: '--on-family', bg: `--family-${f}`, bar: /** @type {const} */ (4.5), what: `a gap under its target, in its chip on the dark scheme's tile (${f})` },
  ]),
  { fg: '--family-other', bg: '--surface', bar: 3, what: 'the funds in no family, as a part of the mix bars' },
  { fg: '--family-mark', bg: '--on-family', bar: 4.5, what: 'a family\'s gap under its target: ink in a white chip on the band' },
  { fg: '--text-2', bg: ['--surface', '--chip'], bar: 4.5, what: 'a fund\'s gap over or on its target, in its quiet chip' },
];

/**
 * Inside the light scheme's ink card (Today's decision header on a day with no buy due, Portfolio's value, the dip in view), on the card's own ink.
 * @type {Array<{ fg: string, bg: string | string[], bar: 4.5 | 3 | null, what: string }>}
 */
export const INK_PAIRS = [
  { fg: '--text', bg: '--hero-bg', bar: 4.5, what: 'the decision and the next buying day on the ink card' },
  { fg: '--text-2', bg: '--hero-bg', bar: 4.5, what: 'the date, the prices\' date and the window\'s caption on the ink card' },
  { fg: '--on-mark', bg: '--mark-fill', bar: 4.5, what: 'the number on the next buying day, on the ink card' },
  { fg: '--mark-fill', bg: '--hero-bg', bar: 3, what: 'the next buying day against the ink card' },
  { fg: '--mark-edge', bg: '--hero-bg', bar: 3, what: 'the outline of a session to come, on the ink card' },
  { fg: '--gain', bg: '--hero-bg', bar: 4.5, what: 'a gain on the ink card, with its sign and arrow' },
  { fg: '--loss', bg: '--hero-bg', bar: 4.5, what: 'a loss on the ink card, with its sign and arrow' },
  { fg: '--chart-line', bg: ['--hero-bg', '--chart-fill'], bar: 3, what: 'the value line on the ink card, over its fill' },
  { fg: '--text-2', bg: '--hero-bg', bar: 3, what: 'the dashed "put in" line on the ink card' },
  { fg: '--on-step-on', bg: ['--hero-bg', '--step-on'], bar: 4.5, what: 'a reached dip level on the ink card' },
  { fg: '--on-step-current', bg: ['--hero-bg', '--step-current'], bar: 4.5, what: 'the current dip level on the ink card' },
  { fg: '--step-ring', bg: '--hero-bg', bar: 3, what: 'the ring around the current dip level on the ink card' },
  { fg: '--step-off-text', bg: ['--hero-bg', '--step-off-bg'], bar: 4.5, what: 'a dip level not reached on the ink card' },
  { fg: '--text', bg: ['--hero-bg', '--panel'], bar: 4.5, what: 'a dip\'s suggested extra in its panel on the ink card' },
  { fg: '--text-2', bg: ['--hero-bg', '--panel'], bar: 4.5, what: 'the words "Suggested extra" in their panel on the ink card' },
  { fg: '--on-card-action', bg: '--card-action', bar: 4.5, what: 'lettering on "I Bought Some" on the ink card' },
  { fg: '--card-action', bg: '--hero-bg', bar: 3, what: '"I Bought Some" against the ink card' },
  { fg: '--outline', bg: '--hero-bg', bar: null, what: 'the edge of a session gone by, on the ink card' },
  { fg: '--closed', bg: '--hero-bg', bar: null, what: 'the dashed edge of a closed day on the ink card (the day is also struck out)' },
];

/**
 * Edges and marks that carry no meaning alone: measured and shown, held to no bar. The logo's brass is here too:
 * WCAG holds a logotype to no contrast bar, and the dots only sit beside words that say the same.
 */
export const EDGES = [
  { fg: '--brand', bg: '--bg', what: '"OS" in the name: a logotype' },
  { fg: '--brand-dot', bg: '--bg', what: 'the dot before the current tab\'s label, and before "Open now"' },
  { fg: '--accent', bg: '--bg', what: 'the brass button against the page: its ink lettering carries it' },
  { fg: '--hero-line', bg: '--hero-bg', what: 'a row line on the decision card' },
  { fg: '--hero-bg', bg: '--bg', what: 'the decision card against the page: a card\'s fill, like any other card\'s' },
  { fg: '--hairline', bg: '--bg', what: 'a hairline between rows' },
  { fg: '--outline', bg: '--surface', what: 'the outline of a row\'s gap over or on its target: its lettering carries it' },
  { fg: '--outline', bg: '--bg', what: 'the edge of an outlined control' },
  { fg: '--closed', bg: '--bg', what: 'the dashed edge of a closed day (the day is also struck out)' },
  { fg: '--track', bg: '--surface', what: 'the empty part of a bar' },
  { fg: '--step-on', bg: '--surface', what: 'a reached dip level\'s fill against its card: in the dark scheme its check, its lettering and the ring say it' },
  { fg: '--step-off-edge', bg: '--surface', what: 'the outline of a dip level not reached' },
  { fg: '--step-current-edge', bg: '--surface', what: 'the edge of the current dip level: its fill and lettering carry it' },
  { fg: '--panel', bg: '--surface', what: 'the panel of a dip\'s suggested extra against its card' },
  { fg: '--fill-2', bg: '--raised', what: '"Mark Filled" against its ticket: its lettering carries it' },
  { fg: '--scrim', bg: '--bg', what: 'the dimming behind a sheet' },
  { fg: '--pill-shine', bg: '--surface', what: 'the line of light inside a pill' },
  { fg: '--pill-rim', bg: '--surface', what: 'the rim inside a pill' },
];

/**
 * @typedef {{ kind: 'pair' | 'pill' | 'edge', scheme: 'dark' | 'light' | 'ink' | 'both', fg: string, bg: string, what: string, ratio: number, bar: number | null, pass: boolean }} Row
 * @returns {Row[]}
 */
export function check() {
  const tokens = readTokens();
  /** @type {Row[]} */
  const rows = [];
  for (const scheme of /** @type {const} */ (['dark', 'light'])) {
    const t = { ...tokens.dark, ...(scheme === 'light' ? tokens.light : {}) };
    /** @param {string | string[]} names @returns {string} */
    const flat = (names) => (Array.isArray(names) ? names : [names]).reduce((behind, n) => over(t[n], behind), '#000000');
    for (const p of PAIRS) {
      const behind = flat(p.bg), ratio = contrast(over(t[p.fg], behind), behind);
      rows.push({ kind: 'pair', scheme, fg: p.fg, bg: Array.isArray(p.bg) ? p.bg.join(' under ') : p.bg, what: p.what, ratio, bar: p.bar, pass: ratio >= p.bar });
    }
    for (const e of EDGES) {
      const behind = flat(e.bg);
      rows.push({ kind: 'edge', scheme, fg: e.fg, bg: e.bg, what: e.what, ratio: contrast(over(t[e.fg], behind), behind), bar: null, pass: true });
    }
  }
  {
    const t = { ...tokens.dark, ...tokens.light, ...tokens.ink };
    /** @param {string | string[]} names @returns {string} */
    const flat = (names) => (Array.isArray(names) ? names : [names]).reduce((behind, n) => over(t[n], behind), '#000000');
    for (const p of INK_PAIRS) {
      const behind = flat(p.bg), ratio = contrast(over(t[p.fg], behind), behind);
      rows.push({ kind: p.bar ? 'pair' : 'edge', scheme: 'ink', fg: p.fg, bg: Array.isArray(p.bg) ? p.bg.join(' under ') : p.bg, what: p.what, ratio, bar: p.bar, pass: p.bar ? ratio >= p.bar : true });
    }
  }
  const ticker = over(tokens.dark['--on-pill'], '#000000');
  for (const [name, value] of Object.entries(tokens.dark)) {
    const m = /^linear-gradient\(180deg, (#[0-9A-Fa-f]{6}), (#[0-9A-Fa-f]{6})\)$/.exec(value);
    if (!name.startsWith('--pill-') || !m) continue;
    for (const [end, stop] of [['base', m[1]], ['deep shade', m[2]]]) {
      const ratio = contrast(ticker, stop);
      rows.push({ kind: 'pill', scheme: 'both', fg: '--on-pill', bg: `${name}, ${end} ${stop}`, what: 'a white ticker on a pill', ratio, bar: 4.5, pass: ratio >= 4.5 });
    }
  }
  return rows;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const rows = check();
  const line = (/** @type {Row} */ r) => `${r.pass ? (r.bar ? 'pass' : '    ') : 'FAIL'}  ${r.ratio.toFixed(2).padStart(5)}:1  ${r.bar ? `needs ${String(r.bar).padEnd(3)}` : 'no bar   '}  ${r.scheme.padEnd(5)}  ${r.fg} on ${r.bg}  (${r.what})`;
  console.log('Text and chart pairs');
  for (const r of rows.filter((x) => x.kind === 'pair')) console.log(line(r));
  console.log('\nTicker pills with their white ticker');
  for (const r of rows.filter((x) => x.kind === 'pill')) console.log(line(r));
  console.log('\nEdges that carry no meaning alone (shown, held to no bar)');
  for (const r of rows.filter((x) => x.kind === 'edge')) console.log(line(r));
  const failed = rows.filter((r) => !r.pass);
  console.log(`\ncontrast-check: ${rows.filter((r) => r.bar).length} checked, ${failed.length} under the bar`);
  process.exitCode = failed.length ? 1 : 0;
}
