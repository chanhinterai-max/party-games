import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sliceArcs, fitLabel, layoutLabels, labelBoxes, overlappingPairs,
  landingAngle, landingFrom, pointerHits, SPIN_TURNS, SPIN_MS, CRUISE_MS,
} from './spin-wheel.js';
import { luckSlices, hintSlices } from './dragon-gate/engine.js';

const names = (n) => Array.from({ length: n }, (_, i) => ({ id: `P${i + 1}`, label: `Player${i + 1}`, pct: 100 / n }));

function pairsOf(slices) {
  const laid = layoutLabels(sliceArcs(slices, (_, i) => '#000'));
  return { laid, pairs: overlappingPairs(labelBoxes(laid)) };
}

describe('v16.2 wheel labels', () => {
  it('wraps long labels on wide slices and puts tight slices just outside the rim', () => {
    const wide = fitLabel('1 shot, no hint', 90);
    assert.equal(wide.outside, false);
    assert.ok(wide.lines.length >= 1);
    const tight = fitLabel('Everyone 1 shot', 18);
    assert.equal(tight.outside, true);
    assert.deepEqual(tight.lines, ['Everyone', '1 shot']);
    const mid = fitLabel('Pay double', 36);
    assert.equal(mid.outside, false);
  });

  for (const [name, slices] of [
    ['TRY MY LUCK (coins)', luckSlices('normal', 'coins').map((s) => ({ id: s.id, label: s.label, pct: s.pct }))],
    ['TRY MY LUCK (real)', luckSlices('normal', 'real').map((s) => ({ id: s.id, label: s.label, pct: s.pct }))],
    ['TRY MY LUCK (star, real)', luckSlices('star', 'real').map((s) => ({ id: s.id, label: s.label, pct: s.pct }))],
    ['Get Drink & Hint', hintSlices().map((s) => ({ id: s.id, label: s.label, pct: s.pct }))],
    ['Party Star 2 players', names(2)],
    ['Party Star 16 players', names(16)],
  ]) {
    it(`no overlapping labels: ${name}`, () => {
      const { laid, pairs } = pairsOf(slices);
      assert.equal(laid.length, slices.length);
      assert.ok(laid.every((a) => a.lines.join(' ').trim().length > 0));
      assert.deepEqual(pairs, [], pairs.map(([a, b]) => `${a.line}×${b.line}`).join(', '));
    });
  }
});

describe('v16.2 spin landing', () => {
  it('cruises for 10 seconds, then eases down over several seconds (reveal stays until a tap)', () => {
    assert.equal(CRUISE_MS, 10_000);
    assert.ok(SPIN_MS >= 5000);
  });
  it('the pointer sits inside the already-chosen winner slice at the end of the spin', () => {
    const arcs = sliceArcs(luckSlices('normal', 'real').map((s) => ({ id: s.id, label: s.label, pct: s.pct })));
    for (const win of arcs) {
      for (const u of [0, 0.3, 0.5, 0.8, 1]) {
        const rot = landingAngle(win, SPIN_TURNS, u);
        assert.ok(pointerHits(win, rot), `${win.id} u=${u} rot=${rot}`);
      }
    }
    const many = sliceArcs(names(16));
    for (const win of many) assert.ok(pointerHits(win, landingAngle(win, SPIN_TURNS, 0.4)), win.id);
  });
  it('eases down from any cruise angle onto the already-chosen winner', () => {
    const arcs = sliceArcs(luckSlices('normal', 'real').map((s) => ({ id: s.id, label: s.label, pct: s.pct })));
    for (const current of [0, 40, 190, 359.5, 1440, -30]) {
      for (const win of arcs) {
        const end = landingFrom(current, win, SPIN_TURNS, 0.5);
        assert.ok(end >= current + 360 * SPIN_TURNS, 'always keeps turning forward');
        assert.ok(pointerHits(win, end), `${win.id} from ${current} → ${end}`);
      }
    }
  });
});
