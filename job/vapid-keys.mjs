#!/usr/bin/env node
// Makes a new key pair for alerts and prints it, one line each, for the owner to copy where each belongs:
//   VAPID_PUBLIC_KEY   goes into app/js/config.js and into the data repository's secrets
//   VAPID_PRIVATE_KEY  goes into the data repository's secrets only, and nowhere else
// Run it on your own computer, in your own terminal. The private key is shown once and never stored by this script.
//
// Usage:  node job/vapid-keys.mjs

import { generateVapidKeys } from './webpush.js';

const { publicKey, privateKey } = generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
