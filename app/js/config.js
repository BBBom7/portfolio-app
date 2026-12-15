/**
 * What the app is set up with. The alerts key is public by design: it only lets a push service check that a message
 * comes from the owner's job. The matching private key lives in the data repository's secrets and nowhere else.
 *
 * @module app/config
 */

/** The VAPID public key, from `node job/vapid-keys.mjs`. Empty until the owner adds it; Info then says alerts are not set up. */
export const PUSH_PUBLIC_KEY = '';
