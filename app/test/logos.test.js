// Official logos: when one is asked for, and the exact address asked. Made-up funds, domains and key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOGO_HOST, logoUrl, logoFor } from '../js/logos.js';
import { checkFile } from '../js/schemas.js';
import { demoFiles } from '../js/demo.js';

const KEY = 'pk_' + 'madeupkey0001';   // built from pieces, in the shape of a publishable key
const FILE = /** @type {any} */ ({ logos: { key: KEY }, funds: { AAA: { glyph: 'globe', color: 'blue', domain: 'issuer-a.example' }, BBB: { glyph: 'atom', color: 'red' } } });
const ON = { on: true, online: true };

test('a logo is asked for by the issuer\'s domain, with the publishable key, and a 404 when there is none', () => {
  assert.equal(LOGO_HOST, 'img.logo.dev');
  assert.equal(logoUrl('issuer-a.example', KEY), `https://img.logo.dev/issuer-a.example?token=${KEY}&size=96&format=webp&fallback=404`);
});

test('nothing but a domain and a publishable key makes an address', () => {
  for (const domain of ['', 'issuer', 'https://issuer.example', 'issuer.example/path', 'issuer.example?x=1', 'Issuer.Example', 'a b.example', '../x.example', 'issuer.example#f', '-.example']) assert.equal(logoUrl(domain, KEY), null, domain);
  // a secret key must never reach the page: only a key that starts pk_ is used
  for (const key of ['', 'sk_' + 'madeupkey0001', 'madeupkey0001', 'pk_', 'pk_short', 'pk_has space1234', undefined, null]) assert.equal(logoUrl('issuer-a.example', /** @type {any} */ (key)), null, String(key));
});

test('a fund shows a logo only when logos are on, the phone is online, the file has a key, and the fund has a domain', () => {
  assert.equal(logoFor('AAA', FILE, ON), logoUrl('issuer-a.example', KEY));
  assert.equal(logoFor('AAA', FILE, { on: false, online: true }), null);
  assert.equal(logoFor('AAA', FILE, { on: true, online: false }), null);
  assert.equal(logoFor('BBB', FILE, ON), null);                                   // no domain for this fund
  assert.equal(logoFor('ZZZ', FILE, ON), null);                                   // not in the file
  assert.equal(logoFor('AAA', { funds: FILE.funds }, ON), null);                  // no key
  assert.equal(logoFor('AAA', null, ON), null);
});

test('the badges file may carry the logo service\'s publishable key, and never another kind', () => {
  assert.doesNotThrow(() => checkFile('badges', FILE, 'badges.json'));
  for (const logos of [{ key: 'sk_' + 'madeupkey0001' }, { key: 'madeupkey0001' }, { key: KEY, secret: 'x' }, {}, KEY]) {
    assert.throws(() => checkFile('badges', { ...FILE, logos }, 'badges.json'), /badges\.json/, JSON.stringify(logos));
  }
});

test('the demo never asks the logo service for anything: it has no key and no domain', () => {
  const demo = demoFiles('2027-02-02T09:00:00Z');
  assert.equal(demo.badges.logos, undefined);
  for (const { ticker } of demo.plan) assert.equal(logoFor(ticker, demo.badges, ON), null, ticker);
});

test('the page lets pictures come from the logo service\'s one host, and the worker\'s offline list holds none of it', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /img-src 'self' data: https:\/\/img\.logo\.dev;/);
  assert.equal((html.match(/logo\.dev/g) ?? []).length, 1, 'the host is named once, in the policy');
  assert.doesNotMatch(readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), /logo\.dev/);
});
