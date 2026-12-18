/**
 * The screens in front of the data: choosing how the app unlocks, entering the token, and unlocking.
 *
 * Every Face ID prompt at setup is started by its own tap. On the locked screen Face ID starts by itself (B, 18 Dec
 * 2026): since iOS 17.4 a page may start a passkey request without a tap, and a tap on Unlock is the fallback.
 *
 * @module app/views/gate
 */
import { h, fill } from '../dom.js';
import { wordmark } from './brand.js';
import { randomBytes, keyFromSecret, keyFromPassphrase, normalizePassphrase, PBKDF2_ITERATIONS } from '../crypto.js';
import { suggestPassphrase } from '../passphrase.js';
import * as passkey from '../passkey.js';
import { whenInFront } from '../lock.js';

/** @import { UnlockMeta } from '../vault.js' */

/**
 * A button that runs one action at a time and shows what went wrong under it.
 * @param {string} label
 * @param {() => Promise<void>} action
 * @param {HTMLElement} alert
 * @param {string} [className]
 */
function actionButton(label, action, alert, className = 'primary') {
  const button = /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: className, text: label }));
  button.addEventListener('click', async () => {
    button.disabled = true;
    alert.textContent = '';
    try { await action(); } catch (e) { alert.textContent = e instanceof Error ? e.message : String(e); } finally { button.disabled = false; }
  });
  return button;
}

const alertBox = () => h('p', { class: 'alert', role: 'alert' });

/** For a field that takes the passphrase or the token: the keyboard must not correct, capitalize, check or learn it. */
const QUIET = { autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false' };

/** @param {ArrayBuffer} a @param {Uint8Array} b */
const sameBytes = (a, b) => a.byteLength === b.byteLength && new Uint8Array(a).every((v, i) => v === b[i]);

/**
 * First run: choose Face ID or a passphrase. Calls `onKey` with the new key and how to ask for it again.
 * @param {object} o
 * @param {(key: CryptoKey, meta: UnlockMeta) => Promise<void>} o.onKey
 * @param {() => void} o.onDemo
 * @param {() => Date} o.now
 * @param {boolean} o.installFirst  on an iPhone in Safari: the Home Screen app has its own storage, so set up there
 * @returns {HTMLElement}
 */
export function setupScreen({ onKey, onDemo, now, installFirst }) {
  const body = h('div', { class: 'stack' });
  const alert = alertBox();
  const root = h('main', { class: 'gate', 'data-screen': 'setup' }, wordmark(), h('h2', { text: 'Unlock method' }), body, alert);
  const stamp = () => now().toISOString();

  /** @param {() => Promise<void>} step */
  const prompt = (step) => async () => {
    try { await step(); } catch (e) { throw e instanceof DOMException ? new Error(passkey.promptProblem(e)) : e; }
  };

  function choose() {
    fill(body,
      installFirst && h('p', { 'data-install-first': '', text: 'On an iPhone, add CapitalOS to the Home Screen first and set it up there. The Home Screen app keeps its own offline copy, apart from Safari.' }),
      h('p', { text: 'The token and the offline copy are encrypted on this phone. Face ID opens them, and the key is dropped after five minutes in the background.' }),
      passkey.available() && actionButton('Set Up Face ID', prompt(startPasskey), alert),
      h('button', { type: 'button', class: passkey.available() ? 'plain' : 'primary', text: 'Use a Passphrase', onclick: passphrase }),
      h('button', { type: 'button', class: 'plain', text: 'Open the Demo', onclick: onDemo }));
  }

  async function startPasskey() {
    const prfSalt = randomBytes(32);
    const made = await passkey.create(prfSalt, `CapitalOS ${stamp().slice(0, 10)}`);
    /** @type {UnlockMeta} */
    const meta = { method: 'prf', createdAt: stamp(), credentialId: made.id, prfSalt, provider: made.provider };

    // The key is always taken from a second prompt: the same call that unlocks the app every day after this,
    // so setup proves the unlock works before anything is stored under the key. One tap per prompt.
    fill(body,
      h('p', { 'data-setup-status': '', text: `The passkey is saved in ${made.provider}. Confirm once more to make the unlock key.` }),
      actionButton('Confirm with Face ID', prompt(async () => {
        const out = await passkey.prf(made.id, prfSalt);
        if (out) { await onKey(await keyFromSecret(out), meta); return; }
        if (made.blobSupported) storeKeyInPasskey(made, meta);
        else failed(made.provider);
      }), alert));
  }

  /**
   * @param {passkey.NewPasskey} made
   * @param {UnlockMeta} meta
   */
  function storeKeyInPasskey(made, meta) {
    const secret = randomBytes(32);
    fill(body,
      h('p', { 'data-setup-status': '', text: 'This passkey works another way: the unlock key is stored inside it. Two confirmations finish the setup.' }),
      actionButton('Store the Key', prompt(async () => {
        if (!await passkey.writeBlob(made.id, secret)) { failed(made.provider); return; }
        fill(body,
          h('p', { 'data-setup-status': '', text: 'The key is stored. One last confirmation reads it back.' }),
          actionButton('Read the Key Back', prompt(async () => {
            const back = await passkey.readBlob(made.id);
            if (!back || !sameBytes(back, secret)) { failed(made.provider); return; }
            await onKey(await keyFromSecret(secret), { ...meta, method: 'blob', prfSalt: undefined });
          }), alert));
      }), alert));
  }

  /** @param {string} provider */
  function failed(provider) {
    fill(body,
      h('p', { 'data-setup-status': '', text: `This passkey did not return an unlock key. On an iPhone the passkey must be saved in Apple Passwords. This one was saved in ${provider}.` }),
      h('p', { text: 'Try again and choose Passwords when the phone asks where to save the passkey.' }),
      actionButton('Try Again', prompt(startPasskey), alert),
      h('button', { type: 'button', class: 'plain', text: 'Use a Passphrase', onclick: passphrase }));
  }

  function passphrase() {
    alert.textContent = '';
    let words = suggestPassphrase();
    const shown = h('p', { class: 'words', 'data-passphrase': '', text: words });
    const typed = /** @type {HTMLInputElement} */ (h('input', { id: 'retype', type: 'text', ...QUIET }));
    fill(body,
      h('p', { text: 'These five random words unlock the app on this phone. Write them down: they cannot be shown again or recovered.' }),
      shown,
      h('button', { type: 'button', class: 'plain', text: 'New Words', onclick: () => { words = suggestPassphrase(); shown.textContent = words; typed.value = ''; } }),
      h('label', { for: 'retype', text: 'Passphrase' }),
      typed,
      actionButton('Continue', async () => {
        if (normalizePassphrase(typed.value) !== words) throw new Error('The passphrase does not match the five words above.');
        const salt = randomBytes(16);
        await onKey(await keyFromPassphrase(words, salt, PBKDF2_ITERATIONS), { method: 'passphrase', createdAt: stamp(), salt, iterations: PBKDF2_ITERATIONS });
      }, alert),
      passkey.available() && h('button', { type: 'button', class: 'plain', text: 'Back', onclick: () => { alert.textContent = ''; choose(); } }));
  }

  choose();
  return root;
}

/**
 * Entering the GitHub token. `onToken` checks and stores it, and rejects with a plain message.
 * @param {object} o
 * @param {(token: string) => Promise<void>} o.onToken
 * @param {(() => void) | null} [o.onCancel]  shown when an existing token is being replaced
 * @returns {HTMLElement}
 */
export function tokenScreen({ onToken, onCancel = null }) {
  const alert = alertBox();
  const input = /** @type {HTMLInputElement} */ (h('input', { id: 'token', type: 'password', ...QUIET }));
  return h('main', { class: 'gate', 'data-screen': 'token' },
    wordmark(),
    h('h2', { text: 'GitHub token' }),
    h('div', { class: 'stack' },
      h('p', { text: 'A fine-grained token with only portfolio-data selected and Contents set to read and write. It is checked, then stored encrypted on this phone.' }),
      h('label', { for: 'token', text: 'Token' }),
      input,
      actionButton('Check Token', async () => { await onToken(input.value); }, alert),
      onCancel && h('button', { type: 'button', class: 'plain', text: 'Cancel', onclick: onCancel })),
    alert);
}

/**
 * The locked app. `onUnlock` receives the key, and rejects when it does not open the offline copy.
 * @param {object} o
 * @param {UnlockMeta} o.meta
 * @param {(key: CryptoKey) => Promise<void>} o.onUnlock
 * @param {() => void} o.onReset
 * @returns {HTMLElement}
 */
export function unlockScreen({ meta, onUnlock, onReset }) {
  const alert = alertBox();
  const body = h('div', { class: 'stack' });

  if (meta.method === 'passphrase') {
    const input = /** @type {HTMLInputElement} */ (h('input', { id: 'passphrase', type: 'password', ...QUIET }));
    const button = actionButton('Unlock', async () => {
      const key = await keyFromPassphrase(input.value, /** @type {Uint8Array<ArrayBuffer>} */ (meta.salt), meta.iterations ?? PBKDF2_ITERATIONS);
      try { await onUnlock(key); } catch { throw new Error('That passphrase does not open the offline copy.'); }
    }, alert);
    input.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') button.click(); });
    fill(body, h('label', { for: 'passphrase', text: 'Passphrase' }), input, button);
  } else {
    const id = /** @type {Uint8Array<ArrayBuffer>} */ (meta.credentialId);
    /** Face ID, and the key it gives. A prompt that was cancelled or refused is marked as such. */
    const open = async () => {
      /** @type {ArrayBuffer | null} */
      let secret;
      try {
        secret = meta.method === 'prf' ? await passkey.prf(id, /** @type {Uint8Array<ArrayBuffer>} */ (meta.prfSalt)) : await passkey.readBlob(id);
      } catch (e) {
        throw new Error(passkey.promptProblem(e), { cause: 'prompt' });
      }
      if (!secret) throw new Error('The passkey did not return the unlock key. It must be the one saved in Apple Passwords at setup.');
      try { await onUnlock(await keyFromSecret(secret)); } catch { throw new Error('This passkey does not open the offline copy.'); }
    };
    const button = actionButton('Unlock', open, alert);
    fill(body, button);
    // Face ID starts by itself once the locked screen is in front (B, 18 Dec 2026), once each time it is shown. A first
    // prompt that is cancelled, or that the phone will not start without a tap, says nothing: the button is there.
    whenInFront(async () => {
      if (!screen.isConnected || button.disabled) return;
      button.disabled = true;
      try {
        await open();
      } catch (e) {
        if (!(e instanceof Error) || e.cause !== 'prompt') alert.textContent = e instanceof Error ? e.message : String(e);
      } finally {
        button.disabled = false;
      }
    });
  }

  const screen = h('main', { class: 'gate', 'data-screen': 'unlock' },
    wordmark(),
    h('h2', { text: 'Locked' }),
    body,
    alert,
    h('button', {
      type: 'button', class: 'plain', text: 'Start Over',
      onclick: () => { if (confirm('Erase the offline copy on this phone and set up again? The data on GitHub is not touched.')) onReset(); },
    }));
  return screen;
}
