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
 * The weight a full bar stands for (B, 22 Dec 2026): twice the fund's target, or its weight when that is more. The
 * target's mark is then in the middle, so a bar short of it is under and one past it is over. The same on a fund's card and
 * on its own page: until then 3.0% filled 8% of one and 80% of the other.
 * @param {{ weight: number, target: number }} p
 */
export const shareScale = (p) => Math.max(p.target * 2, p.weight);
