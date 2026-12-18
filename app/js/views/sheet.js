/**
 * A bottom sheet: it rises over the screen, follows the finger when pulled down by its top, and closes when
 * let go far enough down, with a flick, by its Close button, by a tap outside, or by Escape.
 *
 * @module app/views/sheet
 */
import { h } from '../dom.js';
import { icon } from './icons.js';

/**
 * Whether a sheet let go of here closes or goes back up.
 * @param {object} o
 * @param {number} o.dy      how far down it was pulled, in pixels
 * @param {number} o.vy      how fast it was moving down when let go, in pixels a millisecond
 * @param {number} o.height  the sheet's height
 * @returns {'close' | 'stay'}
 */
export function settle({ dy, vy, height }) {
  if (dy > height * 0.3) return 'close';
  if (dy > 24 && vy > 0.5) return 'close';
  return 'stay';
}

let serial = 0;

/** Where sheets are put, and what they cover. The app sets both once; a sheet may name its own. */
export const sheets = { host: /** @type {Element | null} */ (null), behind: /** @type {Element | null} */ (null) };
/** The open sheets' own "close at once" functions. */
const open = new Set();
/** The open sheets, the lowest first: each one's layer and what it covers. A figure on a sheet opens a second sheet over it. */
const stack = /** @type {Array<{ layer: HTMLElement, behind: Element | null }>} */ ([]);

/** Takes a sheet off the stack: the sheet under it, and the page once nothing covers it, can be reached again. @param {HTMLElement} layer */
function uncover(layer) {
  const at = stack.findIndex((x) => x.layer === layer);
  if (at < 0) return;
  const [gone] = stack.splice(at, 1);
  stack.at(-1)?.layer.removeAttribute('inert');
  if (!stack.some((x) => x.behind === gone.behind)) gone.behind?.removeAttribute('inert');
}

/** Closes every open sheet at once, with no slide: used when the app locks, or leaves the screen under them. */
export function closeSheets() {
  for (const shut of [...open]) shut();
}

/**
 * Opens a sheet over the page.
 *
 * @param {object} o
 * @param {string} o.title
 * @param {Node | Node[]} o.content
 * @param {Element | null} [o.behind]   what the sheet covers; it cannot be reached while the sheet is open
 * @param {Element | null} [o.host]     where the sheet is put: the app's own root, so that it is covered and
 *   cleared with everything else
 * @param {HTMLElement | null} [o.opener]  what opened the sheet; the focus goes back to it. Safari does not focus
 *   a button when it is tapped, so the button is named here and not read from where the focus was
 * @param {() => void} [o.onClose]
 * @param {string} [o.id]               a name the tests can find the sheet by
 * @returns {{ el: HTMLElement, body: HTMLElement, close: () => void }}
 */
export function openSheet({ title, content, behind = sheets.behind, host = sheets.host, opener = null, onClose, id }) {
  const titleId = `sheet-title-${++serial}`;
  opener ??= document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  const body = h('div', { class: 'sheet-body' }, content);
  const top = h('div', { class: 'sheet-top' },
    h('span', { class: 'sheet-grip', 'aria-hidden': 'true' }),
    h('div', { class: 'sheet-head' }, h('h2', { id: titleId, text: title }), h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Close', onclick: () => close() }, icon('close', 22))));
  const sheet = h('section', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' }, top, body);
  const layer = h('div', { class: 'sheet-layer', 'data-sheet': id ?? '' }, h('div', { class: 'sheet-scrim', onclick: () => close() }), sheet);
  let closed = false;

  let gone = false;
  const done = () => { if (gone) return; gone = true; open.delete(shut); layer.remove(); if (opener?.isConnected) opener.focus(); onClose?.(); };
  /** At once, with no slide. */
  const shut = () => { closed = true; document.removeEventListener('keydown', onKey); uncover(layer); done(); };

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    uncover(layer);
    layer.classList.add('closing');
    // With motion switched off there is no slide to wait for.
    if (getComputedStyle(sheet).transitionDuration === '0s') done();
    else { sheet.addEventListener('transitionend', done, { once: true }); setTimeout(done, 400); }
  }
  /** @param {KeyboardEvent} e */
  function onKey(e) { if (e.key === 'Escape' && stack.at(-1)?.layer === layer) close(); }   // Escape closes the sheet on top

  // Pulled by its top, the sheet follows the finger.
  /** @type {{ id: number, y: number, last: number, at: number, vy: number } | null} */
  let pull = null;
  top.addEventListener('pointerdown', (e) => {
    if (e.target instanceof Element && e.target.closest('button')) return;
    pull = { id: e.pointerId, y: e.clientY, last: e.clientY, at: e.timeStamp, vy: 0 };
    sheet.classList.add('pulled');
    // Capturing keeps the pull with the sheet when the finger leaves its top. A pointer that has already gone
    // cannot be captured; the pull then simply ends where the finger left.
    try { top.setPointerCapture(e.pointerId); } catch { /* not an active pointer */ }
  });
  top.addEventListener('pointermove', (e) => {
    if (!pull || e.pointerId !== pull.id) return;
    const dt = e.timeStamp - pull.at;
    if (dt > 0) pull.vy = (e.clientY - pull.last) / dt;
    pull.last = e.clientY; pull.at = e.timeStamp;
    sheet.style.setProperty('--pull', `${Math.max(0, e.clientY - pull.y)}px`);
  });
  /** @param {PointerEvent} e */
  const letGo = (e) => {
    if (!pull || e.pointerId !== pull.id) return;
    // A finger that stopped before it lifted is not a flick, however fast it moved earlier.
    const dy = Math.max(0, e.clientY - pull.y), vy = e.timeStamp - pull.at > 80 ? 0 : pull.vy;
    pull = null;
    sheet.classList.remove('pulled');
    if (e.type === 'pointerup' && settle({ dy, vy, height: sheet.getBoundingClientRect().height }) === 'close') close();
    else sheet.style.removeProperty('--pull');
  };
  top.addEventListener('pointerup', letGo);
  top.addEventListener('pointercancel', letGo);

  document.addEventListener('keydown', onKey);
  behind?.setAttribute('inert', '');
  stack.at(-1)?.layer.setAttribute('inert', '');
  stack.push({ layer, behind });
  open.add(shut);
  (host ?? document.body).append(layer);
  layer.getBoundingClientRect();   // settle the starting place below the screen, so the sheet rises
  layer.classList.add('open');
  sheet.focus();
  return { el: layer, body, close };
}
