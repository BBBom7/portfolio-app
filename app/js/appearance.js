/**
 * Appearance: dark by default, light, or whatever the iPhone is set to. The choice is kept in data/prefs.json
 * with the phone's other settings. A copy of the choice alone, which says nothing about the portfolio, is kept
 * outside the encrypted store so that the unlock screen opens in the chosen colors.
 *
 * @module app/appearance
 */

/** @typedef {'dark' | 'light' | 'auto'} Appearance */

/** @type {Array<{ value: Appearance, label: string }>} */
export const APPEARANCES = [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'auto', label: 'Match iPhone' }];

const KEY = 'capitalos-appearance';

/**
 * @param {unknown} choice        what is stored: dark, light or auto
 * @param {boolean} systemLight   whether the phone itself is set to light
 * @returns {'dark' | 'light'} the color scheme to draw: dark unless light is chosen, or the phone's own for "Match iPhone"
 */
export const schemeFor = (choice, systemLight) => (choice === 'light' || (choice === 'auto' && systemLight) ? 'light' : 'dark');

/** @param {unknown} choice @returns {Appearance} */
export const asAppearance = (choice) => (choice === 'light' || choice === 'auto' ? choice : 'dark');

/** @returns {Appearance} the choice remembered on this phone, before anything is unlocked */
export function rememberedAppearance() {
  try { return asAppearance(localStorage.getItem(KEY)); } catch { return 'dark'; }
}

/**
 * Draws the page in the chosen colors and remembers the choice for the next start. The status bar's color and
 * the browser's own controls follow.
 * @param {Appearance} choice
 */
export function applyAppearance(choice) {
  try { localStorage.setItem(KEY, choice); } catch { /* private mode: the choice lasts until the page closes */ }
  const root = document.documentElement;
  const scheme = schemeFor(choice, matchMedia('(prefers-color-scheme: light)').matches);
  if (scheme === 'light') root.setAttribute('data-scheme', 'light'); else root.removeAttribute('data-scheme');
  root.dataset.appearance = choice;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', scheme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
}

/**
 * Keeps "Match iPhone" in step when the phone changes between light and dark.
 * @param {() => Appearance} current
 */
export function followSystem(current) {
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (current() === 'auto') applyAppearance('auto'); });
}
