// CapitalOS probe: checks, on the real phone and the final address, whether a passkey can give the app an unlock key
// (PRF, or a random key stored in the passkey with largeBlob) and whether push notifications work.
// It holds no personal data and makes no network requests of its own. Results stay on screen for screenshots.

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const CRED_KEY = 'capitalos-probe-credential-id';
const BLOB_KEY = 'capitalos-probe-blob-sha';

/** @param {number} n */
const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/** @param {ArrayBuffer | Uint8Array} buf */
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))));

/** @param {string} s */
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** @param {ArrayBuffer | Uint8Array} buf */
const sha = async (buf) => toB64(await crypto.subtle.digest('SHA-256', new Uint8Array(buf).slice())).slice(0, 12);

// A fixed, made-up salt: the PRF output for one passkey and one salt is always the same, which is what an unlock key needs.
const PRF_SALT = new TextEncoder().encode('capitalos-probe-prf-salt-v1');

// Public authenticator ids (AAGUIDs) of common passkey providers, to tell which app saved the probe passkey.
/** @type {Record<string, string>} */
const PROVIDERS = {
  'fbfc3007-154e-4ecc-8c0b-6e020557d7bd': 'Apple Passwords (iCloud Keychain)',
  'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Google Password Manager',
  'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
  'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden',
  '531126d6-e717-415c-9320-3d9aa6981a76': 'Dashlane',
};

/**
 * Reads the authenticator id from a new passkey's authenticator data (bytes 37 to 52, present when flag 0x40 is set).
 * @param {any} response
 * @returns {string}
 */
function providerOf(response) {
  if (typeof response?.getAuthenticatorData !== 'function') return 'not reported by this browser';
  const data = new Uint8Array(response.getAuthenticatorData());
  if (data.length < 53 || !(data[32] & 0x40)) return 'not reported';
  const hex = Array.from(data.slice(37, 53), (b) => b.toString(16).padStart(2, '0')).join('');
  if (/^0+$/.test(hex)) return 'hidden (all zeros)';
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return PROVIDERS[id] ?? `unknown provider ${id}`;
}

/**
 * Shows one result line. `ok` colors it: true green, false red, undefined plain.
 * @param {string} label
 * @param {string} value
 * @param {boolean} [ok]
 */
function show(label, value, ok) {
  const list = $('results');
  let dd = /** @type {HTMLElement | null} */ (list.querySelector(`dd[data-label="${label}"]`));
  if (!dd) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    dd = document.createElement('dd');
    dd.dataset.label = label;
    list.append(dt, dd);
  }
  dd.textContent = value;
  dd.className = ok === true ? 'yes' : ok === false ? 'no' : '';
}

/** @param {unknown} e */
const errText = (e) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

function storedCredential() {
  const id = localStorage.getItem(CRED_KEY);
  if (!id) throw new Error('Create a passkey first (step 1).');
  return fromB64(id);
}

/**
 * Asks for the passkey with the given extensions and returns its extension results.
 * @param {Record<string, unknown>} extensions
 * @returns {Promise<any>}
 */
async function getWith(extensions) {
  const cred = /** @type {PublicKeyCredential | null} */ (await navigator.credentials.get({
    publicKey: /** @type {any} */ ({
      challenge: randomBytes(32),
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: storedCredential() }],
      userVerification: 'required',
      timeout: 120000,
      extensions,
    }),
  }));
  if (!cred) throw new Error('No credential returned.');
  return cred.getClientExtensionResults();
}

async function featureCheck() {
  show('Opened as', window.matchMedia('(display-mode: standalone)').matches || /** @type {any} */ (navigator).standalone ? 'Home Screen app' : 'Safari tab');
  $('mode').textContent = `Address: ${location.origin}${location.pathname}`;
  $('ua').textContent = navigator.userAgent;
  const PKC = /** @type {any} */ (window).PublicKeyCredential;
  if (!PKC) { show('Passkeys', 'not supported', false); return; }
  if (typeof PKC.getClientCapabilities === 'function') {
    try {
      const caps = await PKC.getClientCapabilities();
      show('Capability: PRF', String(caps['extension:prf'] ?? 'not reported'), caps['extension:prf']);
      show('Capability: largeBlob', String(caps['extension:largeBlob'] ?? 'not reported'), caps['extension:largeBlob']);
    } catch (e) { show('Capabilities', errText(e), false); }
  } else {
    show('Capabilities', 'getClientCapabilities not available');
  }
  show('Push API', 'PushManager' in window ? 'present' : 'absent (needs the Home Screen app)', 'PushManager' in window);
  show('Notification permission', 'Notification' in window ? Notification.permission : 'API absent');
}

async function createPasskey() {
  try {
    const cred = /** @type {PublicKeyCredential | null} */ (await navigator.credentials.create({
      publicKey: /** @type {any} */ ({
        rp: { id: location.hostname, name: 'CapitalOS probe' },
        user: { id: randomBytes(16), name: 'capitalos-probe', displayName: 'CapitalOS probe' },
        challenge: randomBytes(32),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        timeout: 120000,
        extensions: { prf: { eval: { first: PRF_SALT } }, largeBlob: { support: 'preferred' } },
      }),
    }));
    if (!cred) throw new Error('No credential returned.');
    localStorage.setItem(CRED_KEY, toB64(cred.rawId));
    const ext = /** @type {any} */ (cred.getClientExtensionResults());
    show('Passkey created', `yes (relying party ${location.hostname})`, true);
    show('Saved in', providerOf(cred.response));
    show('PRF at create', ext.prf ? `enabled: ${ext.prf.enabled}${ext.prf.results?.first ? ', output returned' : ''}` : 'no prf result', ext.prf?.enabled === true);
    show('largeBlob at create', ext.largeBlob ? `supported: ${ext.largeBlob.supported}` : 'no largeBlob result', ext.largeBlob?.supported === true);
  } catch (e) { show('Passkey created', errText(e), false); }
}

async function tryPrf() {
  try {
    const ext = await getWith({ prf: { eval: { first: PRF_SALT } } });
    const first = ext.prf?.results?.first;
    if (first && first.byteLength === 32) show('PRF works', `yes, 32-byte output, fingerprint ${await sha(first)}`, true);
    else show('PRF works', `no (${first ? first.byteLength + ' bytes' : 'no output'})`, false);
  } catch (e) { show('PRF works', errText(e), false); }
}

async function writeBlob() {
  try {
    const blob = randomBytes(32);
    const ext = await getWith({ largeBlob: { write: blob } });
    if (ext.largeBlob?.written) {
      localStorage.setItem(BLOB_KEY, await sha(blob));
      show('largeBlob write', `yes, 32 bytes, fingerprint ${await sha(blob)}`, true);
    } else show('largeBlob write', `no (${JSON.stringify(ext.largeBlob ?? null)})`, false);
  } catch (e) { show('largeBlob write', errText(e), false); }
}

async function readBlob() {
  try {
    const ext = await getWith({ largeBlob: { read: true } });
    const blob = ext.largeBlob?.blob;
    if (!blob) { show('largeBlob read', 'no blob returned', false); return; }
    const got = await sha(blob);
    const match = got === localStorage.getItem(BLOB_KEY);
    show('largeBlob read', `${blob.byteLength} bytes, fingerprint ${got}, ${match ? 'matches what was written' : 'does not match'}`, match);
  } catch (e) { show('largeBlob read', errText(e), false); }
}

async function testPush() {
  try {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) throw new Error('Expected in a Safari tab. Add this page to the Home Screen and run step 5 from there.');
    const permission = await Notification.requestPermission();
    show('Notification permission', permission, permission === 'granted');
    if (permission !== 'granted') return;
    const reg = await navigator.serviceWorker.ready;
    // A throwaway signing key: only its public half is used, and the private half is never exported or kept.
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const publicKey = await crypto.subtle.exportKey('raw', pair.publicKey);
    const old = await reg.pushManager.getSubscription();
    if (old) await old.unsubscribe();
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
    show('Push subscription', `yes, push service ${new URL(sub.endpoint).host}`, true);
    await reg.showNotification('CapitalOS probe', { body: 'Test notification. General information, not financial advice.' });
    show('Test notification', 'shown', true);
    await sub.unsubscribe();
  } catch (e) { show('Push', errText(e), false); }
}

/**
 * Wires a button so each tap runs its action once at a time.
 * @param {string} id
 * @param {() => Promise<void>} action
 */
function wire(id, action) {
  const button = /** @type {HTMLButtonElement} */ ($(id));
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await action(); } finally { button.disabled = false; }
  });
}

wire('create', createPasskey);
wire('prf', tryPrf);
wire('blob-write', writeBlob);
wire('blob-read', readBlob);
wire('push', testPush);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((e) => show('Service worker', errText(e), false));
featureCheck();
