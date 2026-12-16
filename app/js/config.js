/**
 * What the app is set up with. The alerts key is public by design: it only lets a push service check that a message
 * comes from the owner's job. The matching private key lives in the data repository's secrets and nowhere else.
 *
 * @module app/config
 */

/**
 * The VAPID public key, from `node job/vapid-keys.mjs`, added 16 December 2026. Empty would make Info say alerts are not set up.
 * The jobs refuse to send when their VAPID_PUBLIC_KEY secret is not this key.
 */
export const PUSH_PUBLIC_KEY = 'BCH2-nvv_qT2ojY3KaRAEemxp5irhLeBlxiaWbbp0pd075dMEFqy5s9QpWii34TBYgBN4b2iiYjlIIVNadRFMlI';
