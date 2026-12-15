// The weekly summary text: value, the week's move, the mix against its targets, and the health line. Made-up figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeekly } from '../weekly.js';

const URL = 'https://example.test/app/';
const RESULT = /** @type {import('../types.js').Result} */ (/** @type {any} */ ({
  summary: [{ total: 12345.67 }],
  sleeves: [{ sleeve: 'Wide and home', target: 60, weight: 61.24 }, { sleeve: 'Software', target: 25, weight: 21.96 }, { sleeve: 'Ideas', target: 15, weight: 16.8 }],
}));
const WEEK = { usd: 70.4, from: '2027-02-05', to: '2027-02-12', paidIn: 0, fromValue: 12275, toValue: 12345.4 };
const HEALTH = { morningsOnTime: 5, morningsDue: 6, stale: /** @type {string[]} */ ([]), tokenDaysLeft: /** @type {number | null} */ (61) };

test('weekly: value, the week\'s move, the mix against its targets and the health line, in one notification', () => {
  const w = buildWeekly(RESULT, { week: WEEK, health: HEALTH, appUrl: URL });
  assert.equal(w.short.title, 'CapitalOS');
  assert.equal(w.short.body, [
    'Weekly summary: value $12,346, this week +$70.',
    'Mix against target: Wide and home 61.2% of 60%, Software 22% of 25%, Ideas 16.8% of 15%.',
    'Health: morning runs on time 5 of 6. Stale funds 0. Token expires in 61 days.',
    'General information, not financial advice.',
  ].join('\n'));
  assert.equal(w.full, w.short.body.replace(/\nGeneral information, not financial advice\.$/, `\n\n${URL}\nGeneral information, not financial advice.`));
});

test('weekly: a fall carries a true minus, stale funds are named, and a short token life is said as it is', () => {
  const w = buildWeekly(RESULT, { week: { ...WEEK, usd: -1234.5 }, health: { ...HEALTH, stale: ['DEMA', 'DEMB'], tokenDaysLeft: 12, morningsOnTime: 6 }, appUrl: URL });
  const lines = w.short.body.split('\n');
  assert.equal(lines[0], 'Weekly summary: value $12,346, this week −$1,235.');
  assert.equal(lines[2], 'Health: morning runs on time 6 of 6. Stale funds 2: DEMA, DEMB. Token expires in 12 days.');
});

test('weekly: with no week to compare, no token to read or no morning run due, those parts are left out', () => {
  const w = buildWeekly(RESULT, { week: null, health: { morningsOnTime: 0, morningsDue: 0, stale: [], tokenDaysLeft: null }, appUrl: URL });
  const lines = w.short.body.split('\n');
  assert.equal(lines[0], 'Weekly summary: value $12,346.');
  assert.equal(lines[2], 'Health: stale funds 0.');
});

test('weekly: an expired token is said so, and one day is singular', () => {
  const expired = buildWeekly(RESULT, { week: WEEK, health: { ...HEALTH, tokenDaysLeft: -3 }, appUrl: URL });
  assert.match(expired.short.body, /Token expired 3 days ago\./);
  const one = buildWeekly(RESULT, { week: WEEK, health: { ...HEALTH, tokenDaysLeft: 1 }, appUrl: URL });
  assert.match(one.short.body, /Token expires in 1 day\./);
  const today = buildWeekly(RESULT, { week: WEEK, health: { ...HEALTH, tokenDaysLeft: 0 }, appUrl: URL });
  assert.match(today.short.body, /Token expires today\./);
});

test('weekly: the advice line ends the text, once', () => {
  const w = buildWeekly(RESULT, { week: WEEK, health: HEALTH, appUrl: URL });
  assert.equal((w.full.match(/General information, not financial advice\./g) || []).length, 1);
  assert.equal(w.full.endsWith('General information, not financial advice.'), true);
});
