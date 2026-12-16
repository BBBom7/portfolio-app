// Proofs on a made-up random-walk series: a decision never depends on bars after the decision.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ENTRY_MODELS, GRADE_MODELS, chartContext, entryLimit, regime } from '../chart/models.js';
import { mulberry32, walk } from './chart-helpers.js';

const bars = walk(2027, 900);
const pair = walk(7, 900, 50);

/** Everything the models decide from a context. @param {import('../chart/models.js').ChartContext} x */
const decisions = (x) => ({
  limits: ENTRY_MODELS.map((m) => entryLimit(m, x)),
  grades: GRADE_MODELS.map((g) => g.grade(x)),
  regime: regime(x),
});

// 200 decision days from a seeded generator, between bar 20 and the last bar.
const pick = mulberry32(99);
const days = Array.from({ length: 200 }, () => 20 + Math.floor(pick() * 880));

/** Bars after the decision's last bar, replaced by absurd values. @param {typeof bars} list @param {number} from */
const poison = (list, from) => list.map((b, i) => (i < from ? b : { ...b, o: 5e8, h: 1e9, l: 0.0001, c: 5e8, v: 1e12 }));

test('proof: the same decision from the bars cut at the decision and from the whole series', () => {
  for (const D of days) {
    const cut = chartContext(bars.slice(0, D), D - 1, 'Core', bars[D].date);
    const whole = chartContext(bars, D - 1, 'Core', bars[D].date);
    assert.deepEqual(decisions(cut), decisions(whole), `decision day ${D}`);
  }
});

test('proof: the same decision with the pair series cut at the decision and whole', () => {
  for (const D of days.slice(0, 60)) {
    const cut = chartContext(bars.slice(0, D), D - 1, 'Growth', bars[D].date, pair.slice(0, D));
    const whole = chartContext(bars, D - 1, 'Growth', bars[D].date, pair);
    assert.deepEqual(decisions(cut), decisions(whole), `decision day ${D}`);
  }
});

test('proof: absurd values after the last known bar change no decision', () => {
  for (const D of days) {
    const clean = chartContext(bars, D - 1, 'Core', bars[D].date, pair);
    const hurt = chartContext(poison(bars, D), D - 1, 'Core', bars[D].date, poison(pair, D));
    assert.deepEqual(decisions(hurt), decisions(clean), `decision day ${D}`);
    assert.deepEqual(hurt, clean, `context on decision day ${D}`);
  }
});

test('proof: nothing in a context is known after the decision bar', () => {
  for (const D of days.slice(0, 80)) {
    const x = chartContext(bars, D - 1, 'Core', bars[D].date, pair);
    const known = [
      ...x.swings, ...x.events, ...x.sweeps, ...x.blocks, ...x.gaps, ...x.smt, ...x.pools, ...x.lows,
      ...[x.range, x.weekRange, x.ote, x.pivots].filter((r) => r !== null),
    ];
    for (const item of known) assert.ok(item.known_from <= x.last, `decision day ${D}: known_from ${item.known_from} after bar ${x.last}`);
    for (const z of [...x.blocks, ...x.gaps]) assert.ok(z.index <= x.last && (z.revisited_at ?? 0) <= x.last && (z.filled_at ?? 0) <= x.last);
  }
});

test('proof: the series is deterministic and the random-walk sample is not trivially empty', () => {
  assert.deepEqual(walk(2027, 900), bars);
  const x = chartContext(bars, 800, 'Core', bars[801].date, pair);
  assert.ok(x.swings.length > 10 && x.blocks.length > 2 && x.gaps.length > 20);
  const seen = new Set(days.flatMap((D) => decisions(chartContext(bars, D - 1, 'Core', bars[D].date)).limits.map((l) => l !== null)));
  assert.equal(seen.has(true) && seen.has(false), true);
});
