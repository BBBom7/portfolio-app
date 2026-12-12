/**
 * Fund badges: an original glyph in white on a colored tile. A badge identifies a fund and means nothing else.
 * This library is generic. Which fund gets which glyph and color is a data file (data/badges.json), because a
 * fund list is personal.
 *
 * @module app/views/badge
 */
import { h, s } from '../dom.js';
import { logoFor } from '../logos.js';

/**
 * The glyphs: 24-unit line drawings, round ends. Each entry is a list of shapes; a shape with `fill` is solid.
 * @type {Record<string, Array<[string, Record<string, string | number | boolean>]>>}
 */
export const GLYPHS = {
  globe: [['circle', { cx: 12, cy: 12, r: 8.25 }], ['path', { d: 'M3.75 12h16.5' }], ['path', { d: 'M12 3.75c2.6 2.3 3.9 5 3.9 8.25s-1.3 5.95-3.9 8.25c-2.6-2.3-3.9-5-3.9-8.25s1.3-5.95 3.9-8.25z' }]],
  home: [['path', { d: 'M4.5 11.3L12 4.5l7.5 6.8' }], ['path', { d: 'M6.5 9.9v9.6h11V9.9' }], ['path', { d: 'M10.2 19.5v-4.8h3.6v4.8' }]],
  code: [['path', { d: 'M8.5 8.5l-4 3.5 4 3.5M15.5 8.5l4 3.5-4 3.5M13.4 6.5l-2.8 11' }]],
  sprout: [['path', { d: 'M12 20v-8' }], ['path', { d: 'M12 12c0-3.2-2.2-5.2-6-5.4 0 3.6 2.2 5.6 6 5.4z' }], ['path', { d: 'M12 14.4c.2-2.8 2.2-4.4 5.6-4.4 0 3-2 4.6-5.6 4.4z' }]],
  chip: [['rect', { x: 7, y: 7, width: 10, height: 10, rx: 2 }], ['path', { d: 'M10 4v3M14 4v3M10 17v3M14 17v3M4 10h3M4 14h3M17 10h3M17 14h3' }]],
  shield: [['path', { d: 'M12 3.8l6.5 2.4v5.3c0 4-2.6 7-6.5 8.7-3.9-1.7-6.5-4.7-6.5-8.7V6.2z' }], ['path', { d: 'M9.3 12.1l2 2 3.6-3.9' }]],
  helix: [['path', { d: 'M8 4c0 4 8 4 8 8s-8 4-8 8' }], ['path', { d: 'M16 4c0 4-8 4-8 8s8 4 8 8' }], ['path', { d: 'M9.7 7h4.6M9.7 17h4.6' }]],
  bolt: [['path', { d: 'M13 3.8L6.5 13h4.7l-.9 7.2 6.7-9.4h-4.8z' }]],
  target: [['circle', { cx: 12, cy: 12, r: 8.25 }], ['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M12 12l5.8-5.8' }]],
  atom: [['circle', { cx: 12, cy: 12, r: 1.4, fill: true }], ['ellipse', { cx: 12, cy: 12, rx: 8.4, ry: 3.4 }], ['ellipse', { cx: 12, cy: 12, rx: 8.4, ry: 3.4, transform: 'rotate(60 12 12)' }], ['ellipse', { cx: 12, cy: 12, rx: 8.4, ry: 3.4, transform: 'rotate(120 12 12)' }]],
  gem: [['path', { d: 'M12 3.8l5.5 5.2-5.5 11.2L6.5 9z' }], ['path', { d: 'M6.5 9h11' }], ['path', { d: 'M12 3.8L10 9l2 11.2L14 9z' }]],
  wave: [['circle', { cx: 12, cy: 12, r: 8.25 }], ['path', { d: 'M5.2 12c1.5-3.6 3-3.6 4.5 0s3 3.6 4.6 0 3-3.6 4.5 0' }]],
  drop: [['path', { d: 'M12 3.8c3.3 3.8 5.6 6.7 5.6 9.8a5.6 5.6 0 0 1-11.2 0c0-3.1 2.3-6 5.6-9.8z' }]],
  tree: [['path', { d: 'M12 3.8l4.4 5.9h-2.5l3.7 5.3H6.4l3.7-5.3H7.6z' }], ['path', { d: 'M12 15v5.2' }]],
  gear: [['circle', { cx: 12, cy: 12, r: 5.4 }], ['circle', { cx: 12, cy: 12, r: 1.9 }], ['path', { d: 'M12 3.6v3M12 17.4v3M3.6 12h3M17.4 12h3M6.06 6.06l2.12 2.12M15.82 15.82l2.12 2.12M6.06 17.94l2.12-2.12M15.82 8.18l2.12-2.12' }]],
  flask: [['path', { d: 'M9.4 3.8h5.2' }], ['path', { d: 'M10.4 3.8v5.5L5.7 18a1.5 1.5 0 0 0 1.3 2.2h10a1.5 1.5 0 0 0 1.3-2.2l-4.7-8.7V3.8' }], ['path', { d: 'M8 14.6h8' }]],
  sun: [['circle', { cx: 12, cy: 12, r: 3.6 }], ['path', { d: 'M12 3.6v2M12 18.4v2M3.6 12h2M18.4 12h2M6.1 6.1l1.4 1.4M16.5 16.5l1.4 1.4M6.1 17.9l1.4-1.4M16.5 7.5l1.4-1.4' }]],
  stack: [['ellipse', { cx: 12, cy: 7.4, rx: 7, ry: 3 }], ['path', { d: 'M5 7.4v4.6c0 1.66 3.13 3 7 3s7-1.34 7-3V7.4' }], ['path', { d: 'M5 12v4.6c0 1.66 3.13 3 7 3s7-1.34 7-3V12' }]],
  mountain: [['path', { d: 'M3.5 19.5l6.1-10.6 3.6 6.1 2.2-3.4 5.1 7.9z' }]],
  anchor: [['circle', { cx: 12, cy: 6, r: 2.2 }], ['path', { d: 'M12 8.2v12M8 11.6h8' }], ['path', { d: 'M5 14.4c.6 3.4 3.4 5.8 7 5.8s6.4-2.4 7-5.8' }]],
};

/** The tile colors, by name. Their values are tokens: css/tokens.css. */
export const HUES = ['blue', 'indigo', 'teal', 'green', 'cyan', 'purple', 'rose', 'amber', 'olive', 'emerald', 'red', 'magenta', 'violet'];

/**
 * What to draw for a fund. A fund the file does not name gets a plain tile with its ticker's first letters.
 *
 * @param {string} ticker
 * @param {{ funds?: Record<string, { glyph?: string, color?: string, text?: string }> } | null | undefined} file  data/badges.json
 * @returns {{ glyph: string, hue: string | null, text: string | null }}
 */
export function badgeFor(ticker, file) {
  const b = file?.funds && Object.hasOwn(file.funds, ticker) ? file.funds[ticker] : null;
  const hue = b?.color && HUES.includes(b.color) ? b.color : null;
  if (b?.glyph && Object.hasOwn(GLYPHS, b.glyph)) return { glyph: b.glyph, hue, text: null };
  return { glyph: 'text', hue, text: (b?.glyph === 'text' && b.text) || ticker.slice(0, 2) };
}

/**
 * A fund's badge. When official logos are on and the fund's issuer has one, the logo is asked for and, once
 * it has arrived, covers the badge. Until then, and if it never arrives, the badge shows.
 *
 * @param {string} ticker
 * @param {Parameters<typeof badgeFor>[1] & Parameters<typeof logoFor>[1]} file  data/badges.json
 * @param {object} [o]
 * @param {number} [o.size]  the tile's side in pixels: 32 in lists, 36 on tickets
 * @param {{ on: boolean, online: boolean } | null} [o.logos]  the Settings switch and the connection; null for badges only
 * @returns {HTMLElement} decoration beside the fund's name, which a screen reader reads instead
 */
export function badge(ticker, file, { size = 32, logos = null } = {}) {
  const b = badgeFor(ticker, file), address = logos ? logoFor(ticker, file, logos) : null;
  const drawing = b.glyph === 'text'
    ? [s('text', { class: 'badge-letters', x: 12, y: 15.4, text: b.text })]
    : GLYPHS[b.glyph].map(([tag, attrs]) => s(tag, 'fill' in attrs ? { ...attrs, fill: 'currentColor', stroke: 'none' } : attrs));
  const el = h('span', { class: 'badge', 'data-badge': ticker, 'data-glyph': b.glyph, 'data-hue': b.hue ?? 'plain', 'aria-hidden': 'true', vars: { '--badge-size': `${size}px`, '--tile': `var(--badge-${b.hue ?? 'plain'})` } },
    s('svg', { viewBox: '0 0 24 24', focusable: 'false' }, drawing));
  if (address) {
    // Asked with no referrer and no cookie, so the service learns the issuer's domain and nothing about the
    // page that asked. Hidden until it has arrived; taken away if it does not.
    const logo = h('img', { class: 'badge-logo', alt: '', hidden: true, referrerpolicy: 'no-referrer', crossorigin: 'anonymous', decoding: 'async',
      onload: () => { logo.hidden = false; el.dataset.logo = 'shown'; },
      onerror: () => { logo.remove(); el.dataset.logo = 'none'; } });
    el.dataset.logo = 'asked';
    el.append(logo);
    logo.setAttribute('src', address);
  }
  return el;
}
