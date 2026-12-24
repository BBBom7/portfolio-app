/**
 * The app's one icon family: 24-unit drawings in a 1.75 line with round ends, in the color of the text around
 * them. Each is decoration beside a word, so a screen reader skips it.
 *
 * @module app/views/icons
 */
import { s } from '../dom.js';

/** Line drawings: each entry is a list of shapes. A shape with `fill` is solid. */
const LINES = /** @type {const} */ ({
  today: [['circle', { cx: 12, cy: 12, r: 8.25 }], ['circle', { cx: 12, cy: 12, r: 2.4, fill: true }]],
  portfolio: [['path', { d: 'M11 4.2a8.25 8.25 0 1 0 8.8 8.8H11z' }], ['path', { d: 'M14.5 3.9a8.3 8.3 0 0 1 5.6 5.6h-5.6z' }]],
  dips: [['path', { d: 'M3.5 7.5l5.5 5.5 3.5-3.5 7 7' }], ['path', { d: 'M20 11.5v5.5h-5.5' }]],
  activity: [['path', { d: 'M9 7h10.5M9 12h10.5M9 17h10.5' }], ['path', { d: 'M4.75 7h.01M4.75 12h.01M4.75 17h.01' }]],
  info: [['circle', { cx: 12, cy: 12, r: 8.25 }], ['path', { d: 'M12 11v5.25M12 7.9h.01' }]],
  close: [['path', { d: 'M6.5 6.5l11 11M17.5 6.5l-11 11' }]],
  copy: [['rect', { x: 8.5, y: 8.5, width: 11, height: 11, rx: 2.5 }], ['path', { d: 'M15.5 5.5v-.5a1.5 1.5 0 0 0-1.5-1.5H6A2.5 2.5 0 0 0 3.5 6v8A1.5 1.5 0 0 0 5 15.5h.5' }]],
  check: [['path', { d: 'M5 12.5l4.5 4.5L19 7.5' }]],
  chevron: [['path', { d: 'M9.5 6l6 6-6 6' }]],
  back: [['path', { d: 'M14.5 6l-6 6 6 6' }]],
  // A notice that needs reading: stale prices, a job that ran other rules. Never in brass.
  notice: [['path', { d: 'M12 4.2l8.3 14.3H3.7z' }], ['path', { d: 'M12 10.2v3.8M12 16.6h.01' }]],
  clock: [['circle', { cx: 12, cy: 12, r: 8.25 }], ['path', { d: 'M12 7.5V12l3 2' }]],
  plus: [['path', { d: 'M12 5.5v13M5.5 12h13' }]],
  // the chosen figure on the planner: a tap types it
  pencil: [['path', { d: 'M5 19l.9-3.9L15.6 5.4a1.6 1.6 0 0 1 2.3 0l.7.7a1.6 1.6 0 0 1 0 2.3L8.9 18.1z' }]],
  // the planner: a line that climbs to a mark
  planner: [['path', { d: 'M4 18.5c5.5 0 9.5-3 12.4-9.2' }], ['circle', { cx: 17.8, cy: 6.4, r: 2.4 }]],
});

/** @typedef {keyof typeof LINES} IconName */

/**
 * @param {IconName} name
 * @param {number} [size]  in pixels
 * @returns {SVGElement}
 */
export function icon(name, size = 24) {
  return s('svg', { class: 'icon', width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' },
    LINES[name].map(([tag, attrs]) => s(tag, 'fill' in attrs ? { ...attrs, fill: 'currentColor', stroke: 'none' } : attrs)));
}

/**
 * The small solid arrow beside a gain or a loss, so the direction never rests on color alone.
 * @param {'up' | 'down'} way
 * @returns {SVGElement}
 */
export function arrow(way) {
  return s('svg', { class: 'arrow', width: 10, height: 10, viewBox: '0 0 10 10', 'aria-hidden': 'true', focusable: 'false' },
    s('path', { d: way === 'up' ? 'M5 1.5l4 7H1z' : 'M5 8.5l4-7H1z' }));
}
