/**
 * Your mix by group: targets and what you have, added up by sleeve.
 *
 * @module engine/sleeves
 * @import { Position, Sleeve, SleeveLabel } from './types.js'
 */

/**
 * The three sleeves, in display order. The display labels are the keys themselves unless the caller passes
 * its own, because a label is the owner's wording, not a rule.
 * @type {SleeveLabel[]}
 */
export const SLEEVES = [
  { key: 'Core', label: 'Core' },
  { key: 'Growth', label: 'Growth' },
  { key: 'Theme', label: 'Theme' },
];

/**
 * @param {Position[]} positions
 * @param {SleeveLabel[] | null} [labels]
 * @returns {Sleeve[]}
 */
export function sleeves(positions, labels) {
  return (labels || SLEEVES).map(({ key, label }) => {
    const rows = positions.filter((r) => r.sleeve === key);
    return {
      sleeve: label,
      target: rows.reduce((s, r) => s + r.target, 0),
      weight: rows.reduce((s, r) => s + r.weight, 0),
      value: rows.reduce((s, r) => s + r.value, 0),
    };
  });
}
