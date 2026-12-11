/**
 * A small helper for building the screens. Text is always set as text, never as markup.
 *
 * @module app/dom
 */

/**
 * @typedef {Node | string | number | null | undefined | false} Child
 */

/**
 * @param {string} tag
 * @param {Record<string, any> | null} [props]  `class`, `text`, `on<event>` handlers; anything else becomes an attribute
 * @param {...(Child | Child[])} children
 * @returns {HTMLElement}
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'text') el.textContent = String(value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

/**
 * Empties an element and puts the given children in it.
 * @param {Element} el
 * @param {...(Child | Child[])} children
 */
export function fill(el, ...children) {
  el.replaceChildren(...children.flat().filter((c) => c != null && c !== false).map((c) => (c instanceof Node ? c : String(c))));
}

/**
 * A label above its value, for the plain fact lists.
 * @param {string} label
 * @param {Child | Child[]} value
 * @param {string} [id]  a name the tests and the styles can find the value by
 */
export function fact(label, value, id) {
  return h('div', { class: 'fact' }, h('dt', { text: label }), h('dd', id ? { 'data-fact': id } : null, value));
}
