/**
 * Target bars: a weight drawn against its target, with the gap said in dollars.
 *
 * @module app/views/bars
 */
import { usd } from '../format.js';

/**
 * The gap between a holding and its target, in words. Positive means under the target.
 * @param {number | null | undefined} gapUsd
 */
export function gapText(gapUsd) {
  if (typeof gapUsd !== 'number' || !Number.isFinite(gapUsd)) return '';
  if (Math.abs(gapUsd) < 0.5) return 'On target';
  return `${usd(Math.abs(gapUsd), 0)} ${gapUsd > 0 ? 'under' : 'over'} target`;
}

/**
 * Which side of its target a holding is on, as its gap's tag is drawn: under the target, the side the monthly
 * money goes to, stands out; over and on target are quiet.
 * @param {number | null | undefined} gapUsd
 * @returns {'under' | 'over' | 'on' | null}
 */
export function gapSide(gapUsd) {
  if (typeof gapUsd !== 'number' || !Number.isFinite(gapUsd)) return null;
  if (Math.abs(gapUsd) < 0.5) return 'on';
  return gapUsd > 0 ? 'under' : 'over';
}

/**
 * The weight a full bar stands for: a little more than the largest weight or target in the list.
 * @param {Array<{ weight: number, target: number }>} rows
 */
export const barScale = (rows) => Math.max(0, ...rows.flatMap((r) => [r.weight, r.target])) * 1.1;
