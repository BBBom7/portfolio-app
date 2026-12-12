/**
 * The name as the logo sets it: "Capital" in the text color and "OS" in brass, in one weight.
 *
 * @module app/views/brand
 */
import { h } from '../dom.js';

/** @returns {HTMLElement} the page's heading, read out as one word */
export const wordmark = () => h('h1', { class: 'wordmark', 'aria-label': 'CapitalOS' }, 'Capital', h('span', { text: 'OS' }));
