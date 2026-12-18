/**
 * The marks a fund's tile can wear (B, 18 Dec 2026): a set of generic drawings, 24 units square, white on the
 * fund's own color. They are designed for this app and are no issuer's logo. Which fund wears which is the owner's
 * own data, kept with the phone's other settings and never in this repository; the demo's made-up funds wear the
 * first six. A fund with no mark chosen wears its group's, so no tile is ever blank.
 *
 * Each mark is a list of shapes. A shape with `line` is drawn as a 2.3-unit line with round ends; any other is
 * filled, and `evenodd` cuts its inner outlines out of it.
 *
 * @module app/marks
 */

/** @typedef {[tag: string, attrs: Record<string, string | number>, how?: 'line' | 'evenodd']} MarkShape */

/** @type {Record<string, { label: string, shapes: MarkShape[] }>} */
export const MARKS = {
  globe: { label: 'Globe', shapes: [['circle', { cx: 12, cy: 12, r: 8.6 }, 'line'], ['ellipse', { cx: 12, cy: 12, rx: 3.7, ry: 8.6 }, 'line'], ['path', { d: 'M3.6 12h16.8' }, 'line']] },
  house: { label: 'House', shapes: [['path', { d: 'M12 2.9l9.2 7.8v9.8a.6.6 0 0 1-.6.6H3.4a.6.6 0 0 1-.6-.6v-9.8zM9.9 21.1v-5.9h4.2v5.9z' }, 'evenodd']] },
  code: { label: 'Code', shapes: [['path', { d: 'M8.2 7.2L3.4 12l4.8 4.8M15.8 7.2l4.8 4.8-4.8 4.8M13.6 5l-3.2 14' }, 'line']] },
  drop: { label: 'Drop', shapes: [['path', { d: 'M12 2.6c4 4.7 6.6 8.2 6.6 11.4a6.6 6.6 0 0 1-13.2 0c0-3.2 2.6-6.7 6.6-11.4z' }]] },
  tree: { label: 'Tree', shapes: [['path', { d: 'M12 2.2l5.7 7.3h-2.9l4.8 6.3h-6V21.8h-3.2v-6H4.4l4.8-6.3H6.3z' }]] },
  robot: { label: 'Robot', shapes: [
    ['path', { d: 'M7.8 8.6h8.4a3 3 0 0 1 3 3v5.2a3 3 0 0 1-3 3H7.8a3 3 0 0 1-3-3v-5.2a3 3 0 0 1 3-3zM9.4 12.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM14.6 12.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2z' }, 'evenodd'],
    ['path', { d: 'M11.2 5.6h1.6v3h-1.6z' }], ['circle', { cx: 12, cy: 4.3, r: 1.8 }],
  ] },
  chip: { label: 'Chip', shapes: [
    ['path', { d: 'M7.8 5.6h8.4a2.2 2.2 0 0 1 2.2 2.2v8.4a2.2 2.2 0 0 1-2.2 2.2H7.8a2.2 2.2 0 0 1-2.2-2.2V7.8a2.2 2.2 0 0 1 2.2-2.2zM9.7 9.7v4.6h4.6V9.7z' }, 'evenodd'],
    ['path', { d: 'M8.7 2.5h1.7v2.3H8.7zM13.6 2.5h1.7v2.3h-1.7zM8.7 19.2h1.7v2.3H8.7zM13.6 19.2h1.7v2.3h-1.7zM2.5 8.7h2.3v1.7H2.5zM2.5 13.6h2.3v1.7H2.5zM19.2 8.7h2.3v1.7h-2.3zM19.2 13.6h2.3v1.7h-2.3z' }],
  ] },
  bolt: { label: 'Bolt', shapes: [['path', { d: 'M13.4 2.2L4.8 13.4h5.6l-1.2 8.4 8.9-11.6h-5.8z' }]] },
  shield: { label: 'Shield', shapes: [['path', { d: 'M12 2.4l7.6 2.9v5.9c0 4.7-3 8.6-7.6 10.4-4.6-1.8-7.6-5.7-7.6-10.4V5.3z' }]] },
  coins: { label: 'Coins', shapes: [['ellipse', { cx: 12, cy: 6.8, rx: 7.2, ry: 3.1 }, 'line'], ['path', { d: 'M4.8 6.8v5.1c0 1.7 3.2 3.1 7.2 3.1s7.2-1.4 7.2-3.1V6.8M4.8 11.9V17c0 1.7 3.2 3.1 7.2 3.1s7.2-1.4 7.2-3.1v-5.1' }, 'line']] },
  leaf: { label: 'Leaf', shapes: [['path', { d: 'M20.4 3.6c.5 8.6-2.6 14.4-9.3 15.6-1.6.3-3.1 0-4.4-.7l-1.8 2.1-1.3-1.3 1.9-2C4 14.6 4.3 11 7 8.2c3-3.1 7.6-4.4 13.4-4.6z' }]] },
  factory: { label: 'Factory', shapes: [['path', { d: 'M3 21V10.2l5.4 3.4v-3.4l5.4 3.4V4.4h4.4L19 13h2v8zM6.3 15.7h2.5v2.5H6.3zM10.75 15.7h2.5v2.5h-2.5zM15.2 15.7h2.5v2.5h-2.5z' }, 'evenodd']] },
  bank: { label: 'Bank', shapes: [['path', { d: 'M12 2.6l9.4 5v2.2H2.6V7.6zM5 11.6h2.6v6H5zM10.7 11.6h2.6v6h-2.6zM16.4 11.6H19v6h-2.6zM3.2 19.2h17.6v2.2H3.2z' }]] },
  cart: { label: 'Cart', shapes: [['path', { d: 'M2.8 4h2.6l2.5 10.4h9.7L19.8 7.2H6.3' }, 'line'], ['circle', { cx: 9.1, cy: 18.9, r: 1.7 }], ['circle', { cx: 16.5, cy: 18.9, r: 1.7 }]] },
  ship: { label: 'Ship', shapes: [['path', { d: 'M2.8 13.6h18.4l-2.6 6.4H5.4zM7.2 8.6h9.6v3.4H7.2zM10.7 4.2h2.6v2.9h-2.6z' }]] },
  sun: { label: 'Sun', shapes: [['circle', { cx: 12, cy: 12, r: 4.3 }], ['path', { d: 'M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.35 5.35L7 7M17 17l1.65 1.65M5.35 18.65L7 17M17 7l1.65-1.65' }, 'line']] },
  mountain: { label: 'Mountain', shapes: [['path', { d: 'M2.2 19.8L9.2 7l3.6 6.2 2.5-3.8 6.5 10.4z' }]] },
  layers: { label: 'Layers', shapes: [['path', { d: 'M12 3l8.8 4.4-8.8 4.4-8.8-4.4z' }], ['path', { d: 'M3.6 12.3l8.4 4.2 8.4-4.2M3.6 16.7l8.4 4.2 8.4-4.2' }, 'line']] },
  heart: { label: 'Heart', shapes: [['path', { d: 'M12 20.8l-1.3-1.2C5.6 15 2.6 12.3 2.6 8.9c0-2.8 2.2-4.9 4.9-4.9 1.7 0 3.4.8 4.5 2.1 1.1-1.3 2.8-2.1 4.5-2.1 2.7 0 4.9 2.1 4.9 4.9 0 3.4-3 6.1-8.1 10.7z' }]] },
  bars: { label: 'Bars', shapes: [['path', { d: 'M3.8 13.2h4.2v7.6H3.8zM9.9 8.4h4.2v12.4H9.9zM16 3.4h4.2v17.4H16z' }]] },
};

/** The marks by name, in the order the picker shows them. */
export const MARK_NAMES = Object.keys(MARKS);

/** The mark a fund wears when none is chosen, by its group's key; the last is for a fund in none of the three. */
export const GROUP_MARK = /** @type {Record<string, string>} */ ({ Core: 'globe', Growth: 'bars', Theme: 'layers' });
export const PLAIN_MARK = 'coins';

/**
 * The mark a fund wears: the one chosen for it when the app can draw that one, else its group's.
 *
 * @param {string} ticker
 * @param {Record<string, { mark?: unknown }> | null | undefined} details  the fund details by ticker
 * @param {string | null | undefined} [group]  the fund's group key: Core, Growth or Theme
 * @returns {string} a name in MARKS
 */
export function markFor(ticker, details, group) {
  const chosen = details && Object.hasOwn(details, ticker) ? details[ticker]?.mark : null;
  if (typeof chosen === 'string' && Object.hasOwn(MARKS, chosen)) return chosen;
  return group != null && Object.hasOwn(GROUP_MARK, group) ? GROUP_MARK[group] : PLAIN_MARK;
}
