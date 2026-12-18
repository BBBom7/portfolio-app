#!/usr/bin/env node
// Measures contrast over the design tokens. WCAG AA: 4.5:1 for text, 3:1 for large text and chart marks.
//
// Every pair below is a color as it is used: what is drawn, and what it is drawn on. A see-through color is
// measured as it lands on what is behind it. Each fund color is measured with the white mark its tile holds.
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
  return { dark: block(':root'), light: block(':root[data-scheme="light"]'), ink: block(':root[data-scheme="light"] .ink-card, :root[data-scheme="light"] .over-ink') };
}

/**
 * Text and chart pairs. `bg` may be a stack, drawn from the back: the last is the surface right under the mark.
 * @type {Array<{ fg: string, bg: string | string[], bar: 4.5 | 3, what: string }>}
 */
export const PAIRS = [
  { fg: '--text', bg: '--bg', bar: 4.5, what: 'text on the page' },
  { fg: '--text', bg: '--surface', bar: 4.5, what: 'text on a card or a sheet' },
  { fg: '--text', bg: '--raised', bar: 4.5, what: 'text on an order ticket, a chip in use, the choice in use of a switch' },
  { fg: '--text-2', bg: '--bg', bar: 4.5, what: 'quiet text, a range chip and a fund\'s name on the page' },
  { fg: '--text-2', bg: '--surface', bar: 4.5, what: 'quiet text on a card or a sheet, the choice not in use of a switch, a past day\'s letter' },
  { fg: '--text-2', bg: '--raised', bar: 4.5, what: 'quiet text on an order ticket, a copy mark, the number of a session gone by' },
  // the tab bar (B, 18 Dec 2026): frosted glass over whatever passes under it, the tab in use on its lens, the
  // others lettered at 72% of the text color. The ink card of the light scheme passes under it too.
  { fg: '--tab-text', bg: ['--bg', '--glass'], bar: 4.5, what: 'a tab\'s label and icon on the glass bar, over the page' },
  { fg: '--tab-text', bg: ['--surface', '--glass'], bar: 4.5, what: 'a tab\'s label and icon on the glass bar, over a card passing under it' },
  { fg: '--tab-text', bg: ['--hero-bg', '--glass'], bar: 4.5, what: 'a tab\'s label and icon on the glass bar, over the ink card passing under it' },
  { fg: '--text', bg: ['--bg', '--glass', '--lens'], bar: 4.5, what: 'the tab in use, on its lens, over the page' },
  { fg: '--text', bg: ['--surface', '--glass', '--lens'], bar: 4.5, what: 'the tab in use, on its lens, over a card passing under it' },
  { fg: '--text', bg: ['--hero-bg', '--glass', '--lens'], bar: 4.5, what: 'the tab in use, on its lens, over the ink card passing under it' },
  { fg: '--tab-text', bg: '--glass-solid', bar: 4.5, what: 'a tab\'s label where the bar cannot blur' },
  { fg: '--text', bg: ['--glass-solid', '--lens'], bar: 4.5, what: 'the tab in use where the bar cannot blur' },
  { fg: '--text', bg: ['--bg', '--glass'], bar: 3, what: 'the dot on the Dips tab' },
  // the top bar's glass parts (B, 18 Dec 2026, draft H), over the page and over a card passing under them. In the
  // light scheme they take the ink card's colors while that card is behind them: those pairs are with the ink card's.
  { fg: '--text', bg: ['--bg', '--glass'], bar: 4.5, what: 'the buying notice, "Add Purchase", Back and a pinned fund\'s ticker on glass, over the page' },
  { fg: '--text', bg: ['--surface', '--glass'], bar: 4.5, what: 'the same lettering on glass, over a card passing under it' },
  { fg: '--text', bg: ['--bg', '--glass', '--lens'], bar: 3, what: 'the notice\'s chevron on its lens' },
  { fg: '--text-2', bg: ['--bg', '--glass'], bar: 4.5, what: '"Overall" and a pinned fund\'s price on glass, over the page' },
  { fg: '--text-2', bg: ['--surface', '--glass'], bar: 4.5, what: '"Overall" and a pinned fund\'s price on glass, over a card passing under it' },
  { fg: '--gain', bg: ['--bg', '--glass'], bar: 4.5, what: 'the pinned overall gain on glass, with its sign, over the page' },
  { fg: '--gain', bg: ['--surface', '--glass'], bar: 4.5, what: 'the pinned overall gain on glass, over a card passing under it' },
  { fg: '--loss', bg: ['--bg', '--glass'], bar: 4.5, what: 'the pinned overall loss on glass, with its sign, over the page' },
  { fg: '--loss', bg: ['--surface', '--glass'], bar: 4.5, what: 'the pinned overall loss on glass, over a card passing under it' },
  { fg: '--text', bg: '--glass-solid', bar: 4.5, what: 'the top bar\'s lettering where it cannot blur' },
  { fg: '--text-2', bg: '--glass-solid', bar: 4.5, what: '"Overall" and a pinned fund\'s price where the bar cannot blur' },
  { fg: '--gain', bg: '--glass-solid', bar: 4.5, what: 'the pinned overall gain where the bar cannot blur' },
  { fg: '--loss', bg: '--glass-solid', bar: 4.5, what: 'the pinned overall loss where the bar cannot blur' },
  // a fund's own page
  { fg: '--gain', bg: '--surface', bar: 4.5, what: 'a gain on a card, with its sign and arrow: a fund\'s position' },
  { fg: '--loss', bg: '--surface', bar: 4.5, what: 'a loss on a card, with its sign and arrow: a fund\'s position' },
  { fg: '--text', bg: '--span-track', bar: 3, what: 'the mark of the last close on a range\'s track' },
  { fg: '--text', bg: ['--surface', '--raised'], bar: 3, what: 'the target\'s mark on a fund\'s share bar, on its card' },
  { fg: '--on-accent', bg: '--accent', bar: 4.5, what: 'lettering on the brass button' },
  { fg: '--on-mark', bg: '--mark-fill', bar: 4.5, what: 'the number on the buying day' },
  { fg: '--gain', bg: '--bg', bar: 4.5, what: 'a gain on the page, with its sign: the headline, a column\'s amount, the gain line' },
  { fg: '--loss', bg: '--bg', bar: 4.5, what: 'a loss on the page, with its sign: the headline, a column\'s amount, the gain line' },
  { fg: '--gain', bg: '--raised', bar: 3, what: 'the check of a filled order on its ticket, and of a field just copied' },
  { fg: '--on-card-action', bg: '--card-action', bar: 4.5, what: 'lettering on "I Bought Some", on a dip\'s card' },
  { fg: '--on-step-on', bg: ['--surface', '--step-on'], bar: 4.5, what: 'a reached dip level: its name, where it starts, and its check' },
  { fg: '--on-step-current', bg: ['--surface', '--step-current'], bar: 4.5, what: 'the current dip level: its name, where it starts, and its check' },
  { fg: '--step-off-text', bg: ['--surface', '--step-off-bg'], bar: 4.5, what: 'a dip level not reached: its name, on the step' },
  { fg: '--text-2', bg: ['--surface', '--step-off-bg'], bar: 4.5, what: 'a dip level not reached: where it starts' },
  { fg: '--text', bg: ['--surface', '--panel'], bar: 4.5, what: 'a dip\'s suggested extra and its shares, in their panel' },
  { fg: '--text-2', bg: ['--surface', '--panel'], bar: 4.5, what: 'the words "Suggested extra" in their panel' },
  { fg: '--text', bg: ['--raised', '--surface'], bar: 4.5, what: 'the quantity and the limit price in their fields on an order ticket, "Mark Filled", "Undo"' },
  { fg: '--text-2', bg: ['--raised', '--surface'], bar: 4.5, what: 'the label of a field on an order ticket' },
  { fg: '--step-ring', bg: '--surface', bar: 3, what: 'the ring around the current dip level, against its card' },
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
  { fg: '--family-mark', bg: '--on-family', bar: 4.5, what: 'a family\'s gap under its target: ink in a white chip on the band' },
  { fg: '--text-2', bg: ['--surface', '--chip'], bar: 4.5, what: 'a fund\'s gap over or on its target, in its quiet chip' },
];

/**
 * Inside the light scheme's ink card (Today's overall gain and its line, Portfolio's value, the dip in view), on the card's own ink.
 * @type {Array<{ fg: string, bg: string | string[], bar: 4.5 | 3 | null, what: string }>}
 */
export const INK_PAIRS = [
  { fg: '--text', bg: '--hero-bg', bar: 4.5, what: 'the portfolio value on the ink card' },
  { fg: '--text-2', bg: '--hero-bg', bar: 4.5, what: 'the labels, the money put in, a range chip and "Put in" on the ink card' },
  { fg: '--text', bg: ['--hero-bg', '--raised'], bar: 4.5, what: 'the range chip in use on the ink card' },
  { fg: '--text-2', bg: ['--hero-bg', '--surface'], bar: 4.5, what: '"High", "Low" and "Average cost" on their plates, on the ink card' },
  // the top bar while the ink card is behind it: the dark scheme's glass, lettered in the ink card's colors
  { fg: '--text', bg: ['--hero-bg', '--glass'], bar: 4.5, what: 'the top bar\'s lettering on glass, over the ink card' },
  { fg: '--text', bg: ['--hero-bg', '--glass', '--lens'], bar: 3, what: 'the notice\'s chevron on its lens, over the ink card' },
  { fg: '--text-2', bg: ['--hero-bg', '--glass'], bar: 4.5, what: '"Overall" and a pinned fund\'s price on glass, over the ink card' },
  { fg: '--gain', bg: ['--hero-bg', '--glass'], bar: 4.5, what: 'the pinned overall gain on glass, over the ink card' },
  { fg: '--loss', bg: ['--hero-bg', '--glass'], bar: 4.5, what: 'the pinned overall loss on glass, over the ink card' },
  { fg: '--text', bg: '--span-track', bar: 3, what: 'the mark of the last close on a range\'s track, were one drawn on the ink card' },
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
  { fg: '--surface', bg: '--hero-bg', bar: null, what: 'a card\'s own fill against the ink card: nothing is drawn in it there today' },
  { fg: '--outline', bg: '--hero-bg', bar: null, what: 'the edge of an outlined control on the ink card' },
];

/**
 * Edges and marks that carry no meaning alone: measured and shown, held to no bar. The logo's brass is here too:
 * WCAG holds a logotype to no contrast bar, and the dots only sit beside words that say the same.
 *
 * Two of the buying window's marks came here on 18 Dec 2026 with draft G, from a 3:1 bar they met while the light
 * scheme drew them in ink: the brass fill of the buying day and the brass ring of a session to come, both now on the
 * white sheet in the light scheme. The day's ink number (10.2:1 on the fill) carries the first; a session to come is
 * every day after the filled one that is not struck out, so its ring says nothing its place does not.
 */
export const EDGES = [
  { fg: '--brand', bg: '--bg', what: '"OS" in the name: a logotype' },
  { fg: '--brand-dot', bg: '--surface', what: 'the dot before "Buying window open" and before "Open now": the words say it' },
  { fg: '--accent', bg: '--surface', what: 'the brass button against its sheet: its ink lettering carries it' },
  { fg: '--mark-fill', bg: '--surface', what: 'the buying day\'s brass fill against its sheet: its ink number carries it' },
  { fg: '--mark-edge', bg: '--surface', what: 'the brass ring of a session to come, on its sheet: its number and its place carry it' },
  { fg: '--hero-bg', bg: '--bg', what: 'the ink card against the page; in the dark scheme a card\'s fill, like any other card\'s' },
  { fg: '--col-gain-top', bg: '--bg', what: 'the lit free end of a gain\'s column: its amount is written over it' },
  { fg: '--col-gain-foot', bg: '--bg', what: 'the foot of a gain\'s column: the column falls to it from the gain color, which carries it' },
  { fg: '--col-loss-top', bg: '--bg', what: 'the lit free end of a loss\'s column: its amount is written under it' },
  { fg: '--col-loss-foot', bg: '--bg', what: 'the foot of a loss\'s column: the column falls to it from the loss color, which carries it' },
  { fg: '--aura-gain', bg: '--bg', what: 'the soft light behind a gain\'s headline: the headline says it' },
  { fg: '--aura-loss', bg: '--bg', what: 'the soft light behind a loss\'s headline: the headline says it' },
  { fg: '--span-track', bg: '--bg', what: 'a range\'s track against the page: its two ends are written over it' },
  { fg: '--tile-lit', bg: '--fund-plain', what: 'the light on a tile\'s top corner, where no mark is drawn' },
  { fg: '--tile-clear', bg: '--fund-plain', what: 'the middle of a tile: its own color, where the mark sits' },
  { fg: '--tile-shade', bg: '--fund-plain', what: 'the shade at a tile\'s foot' },
  { fg: '--lens', bg: '--glass-solid', what: 'the lens behind the tab in use, against its bar' },
  { fg: '--raised', bg: '--surface', what: 'a ticket, a chip in use or a session gone by against its sheet or card' },
  { fg: '--glass-solid', bg: '--bg', what: 'the tab bar against the page where it cannot blur: its edge and shadow set it off' },
  { fg: '--hairline', bg: '--bg', what: 'a hairline between rows' },
  { fg: '--outline', bg: '--surface', what: 'the outline of a row\'s gap over or on its target: its lettering carries it' },
  { fg: '--outline', bg: '--bg', what: 'the edge of an outlined control' },
  { fg: '--closed', bg: '--bg', what: 'the dashed edge of a closed day (the day is also struck out)' },
  { fg: '--track', bg: '--surface', what: 'the empty part of a bar' },
  { fg: '--step-on', bg: '--surface', what: 'a reached dip level\'s fill against its card: in the dark scheme its check, its lettering and the ring say it' },
  { fg: '--step-off-edge', bg: '--surface', what: 'the outline of a dip level not reached' },
  { fg: '--step-current-edge', bg: '--surface', what: 'the edge of the current dip level: its fill and lettering carry it' },
  { fg: '--panel', bg: '--surface', what: 'the panel of a dip\'s suggested extra against its card' },
  { fg: '--surface', bg: '--raised', what: '"Mark Filled" and a field against their ticket: their lettering carries them' },
  { fg: '--scrim', bg: '--bg', what: 'the dimming behind a sheet' },
];

/**
 * @typedef {{ kind: 'pair' | 'tile' | 'edge', scheme: 'dark' | 'light' | 'ink' | 'both', fg: string, bg: string, what: string, ratio: number, bar: number | null, pass: boolean }} Row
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
  // A fund's tile: its white mark on the fund's own color, which is what is under the mark; and, shown with no bar,
  // the same white against the tile's lit top corner, where no mark is drawn.
  const mark = over(tokens.dark['--on-tile'], '#000000');
  for (const [name, value] of Object.entries(tokens.dark)) {
    if (!/^--fund-[a-z]+$/.test(name) || !/^#[0-9A-Fa-f]{6}$/.test(value)) continue;
    const ratio = contrast(mark, value);
    rows.push({ kind: 'tile', scheme: 'both', fg: '--on-tile', bg: `${name}, ${value}`, what: 'a white mark on a fund\'s tile', ratio, bar: 4.5, pass: ratio >= 4.5 });
    rows.push({ kind: 'edge', scheme: 'both', fg: '--on-tile', bg: `${name} under --tile-lit`, what: 'white against a tile\'s lit top corner: the mark is drawn in the middle', ratio: contrast(mark, over(tokens.dark['--tile-lit'], value)), bar: null, pass: true });
  }
  return rows;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const rows = check();
  const line = (/** @type {Row} */ r) => `${r.pass ? (r.bar ? 'pass' : '    ') : 'FAIL'}  ${r.ratio.toFixed(2).padStart(5)}:1  ${r.bar ? `needs ${String(r.bar).padEnd(3)}` : 'no bar   '}  ${r.scheme.padEnd(5)}  ${r.fg} on ${r.bg}  (${r.what})`;
  console.log('Text and chart pairs');
  for (const r of rows.filter((x) => x.kind === 'pair')) console.log(line(r));
  console.log('\nFund tiles with their white mark');
  for (const r of rows.filter((x) => x.kind === 'tile')) console.log(line(r));
  console.log('\nEdges that carry no meaning alone (shown, held to no bar)');
  for (const r of rows.filter((x) => x.kind === 'edge')) console.log(line(r));
  const failed = rows.filter((r) => !r.pass);
  console.log(`\ncontrast-check: ${rows.filter((r) => r.bar).length} checked, ${failed.length} under the bar`);
  process.exitCode = failed.length ? 1 : 0;
}
