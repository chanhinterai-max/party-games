import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from './sim.js';

const make = (seed = 0.5, n = 4) => {
  const sim = S.beginRound(S.startSim({ players: Array.from({ length: n }, (_, i) => ({ seat: i + 1 })) }), () => seed, 1);
  sim.countdown = 0;
  return sim;
};

test('hunter waits through 90-99% and wakes only when the displayed meter is exactly 100%', () => {
  for (let n = 4; n <= 16; n++) {
    const sim = make(0, n);
    sim.wakeAt = 0.9; // a legacy round must also wait for 100%
    sim.meter = 0.9;
    let woke = null;
    while (!woke) {
      woke = S.stepMeter(sim, 0.1);
      const snap = S.snapshot(sim);
      if (!woke) {
        assert.ok(sim.meter < 1);
        assert.ok(snap.alert < 100);
      }
    }
    assert.equal(woke, 'wake');
    assert.equal(sim.meter, 1);
    assert.equal(S.snapshot(sim).alert, 100);
  }
  const sim = make();
  sim.meter = 0.995;
  assert.equal(S.snapshot(sim).alert, 99);
});

test('late meter surges and lulls change every 1-2 seconds and are reproducible and private', () => {
  const a = make(0.25), b = make(0.25);
  for (const sim of [a, b]) {
    S.stepMeter(sim, 1);
    assert.equal(sim.meterRate, 1);
    sim.meter = 0.7;
  }
  let changes = 0, last = 1, since = 0;
  const rates = new Set();
  while (a.act === 'run') {
    S.stepMeter(a, 0.05); S.stepMeter(b, 0.05);
    assert.equal(a.meter, b.meter);
    since += 0.05;
    if (a.meterRate !== last) {
      if (changes > 0) assert.ok(since >= 0.94 && since <= 2.06, 'interval ' + since);
      changes++; since = 0; last = a.meterRate;
    }
    rates.add(a.meterRate);
    assert.ok(a.meterRate >= 0.6 && a.meterRate <= 1.6);
    assert.equal(a.peek, a.meter >= 0.8);
  }
  assert.ok(changes >= 4);
  assert.ok([...rates].some((r) => r < 1));
  assert.ok([...rates].some((r) => r > 1));
  assert.ok(!JSON.stringify(S.snapshot(a)).includes('meterRng'));
  const x = make(0.25), y = make(0.75);
  x.meter = y.meter = 0.7;
  for (let i = 0; i < 20; i++) { S.stepMeter(x, 0.1); S.stepMeter(y, 0.1); }
  assert.notEqual(x.meter, y.meter);
  S.beginRound(a, () => 0.6, 2);
  assert.equal(a.meter, 0);
  assert.equal(a.meterRate, 1);
  assert.equal(S.snapshot(a).alert, 0);
});

test('bumps are 30% stronger while cooldown, combo cap and speed cap remain', () => {
  assert.ok(Math.abs(S.BURST_SPEED - 0.45 * 1.3) < 1e-9);
  assert.equal(S.HIT_COOLDOWN, 2.5);
  assert.equal(S.COMBO_MAX, 4);
  assert.equal(S.BURST_MAX, S.BURST_SPEED * 4);
  assert.equal(S.MAX_SPEED, S.BASE_SPEED * 8);
  assert.ok(S.REAR_KNOCK > 0.12);
});
