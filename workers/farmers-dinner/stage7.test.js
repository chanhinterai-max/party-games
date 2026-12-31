import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startSim, beginRound, stepSim, stepMeter, setInput, beltSpeed, zoneFrac, iconRadiusFrac, snapshot,
  STAMINA_MAX, MIN_SPEED_FRAC, TICK_HZ, BASE_SPEED, HIT_COOLDOWN,
} from './sim.js';

const DT = 1 / 10;
const roomOf = (n) => ({ players: Array.from({ length: n }, (_, i) => ({ seat: i + 1 })) });

function round(n, mode, wake) {
  const sim = beginRound(startSim(roomOf(n)), () => wake, 1);
  sim.countdown = 0;
  let laps = sim.animals.map(() => 0);
  let prev = sim.animals.map((a) => a.s);
  let t = 0;
  for (let i = 0; i < 10 * 300; i++) {
    for (const a of sim.animals) a.input = mode === 'sprint' ? 'fast' : mode === 'slow' ? 'slow' : 'cruise';
    stepSim(sim, DT);
    const ev = stepMeter(sim, DT);
    t += DT;
    sim.animals.forEach((a, k) => { let d = a.s - prev[k]; if (d < -sim.L / 2) d += sim.L; laps[k] += d; prev[k] = a.s; });
    if (ev === 'wake' || (sim.act && sim.act !== 'run')) break;
  }
  return { t, laps: Math.min(...laps) / sim.L };
}

test('cruise rounds average about 55-60s and vary between rounds for every n 4-16', () => {
  for (let n = 4; n <= 16; n++) {
    const times = [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95].map((seed) => round(n, 'cruise', seed).t);
    const mean = times.reduce((a, b) => a + b, 0) / times.length;
    assert.ok(mean >= 55 && mean <= 60, n + ' average ' + mean.toFixed(1));
    assert.ok(Math.max(...times) - Math.min(...times) > 1, n + ' varies');
  }
});

test('constant sprint shortens the round moderately, not below 35s', () => {
  for (const n of [4, 8, 12, 16]) {
    const c = round(n, 'cruise', 0.95);
    const s = round(n, 'sprint', 0.95);
    assert.ok(s.t < c.t, n + ' sprint ' + s.t + ' cruise ' + c.t);
    assert.ok(s.t >= 35, n + ' sprint too short ' + s.t);
  }
});

test('cruise speed is the stage 6 speed and does not change with player count', () => {
  assert.equal(beltSpeed(), BASE_SPEED);
  for (const n of [4, 8, 16]) {
    const sim = beginRound(startSim(roomOf(n)), () => 0, 1);
    sim.countdown = 0;
    for (let i = 0; i < 20; i++) stepSim(sim, DT);
    for (const a of sim.animals) assert.ok(Math.abs(a.v - BASE_SPEED) < 0.02, n + ' v ' + a.v);
  }
});

test('bumps add nothing directly to the alert meter and boost the animal ahead', () => {
  const sim = beginRound(startSim(roomOf(4)), () => 0, 1);
  sim.countdown = 0;
  const rear = sim.animals[0], front = sim.animals[1];
  rear.s = (front.s - 0.6 + sim.L) % sim.L;
  setInput(sim, rear.seat, 'fast');
  let bumped = false, frontMax = 0, hits = 0;
  const lastPair = {};
  let seen = 0;
  const meterBefore = sim.meter || 0;
  for (let i = 0; i < 30; i++) {
    const seq = sim.hitSeq || 0;
    stepSim(sim, DT);
    if ((sim.hitSeq || 0) > seq) { bumped = true; hits += (sim.hitSeq || 0) - seq; }
    frontMax = Math.max(frontMax, front.v);
    for (const h of sim.hits || []) {
      if (h.id <= seen) continue;
      const key = h.a + ':' + h.b;
      if (lastPair[key] !== undefined) assert.ok(sim.clock - lastPair[key] >= HIT_COOLDOWN - 1e-8);
      lastPair[key] = sim.clock;
    }
    seen = sim.hitSeq || 0;
    for (const x of sim.animals) assert.ok(x.v >= BASE_SPEED * MIN_SPEED_FRAC - 1e-9, 'never stops');
  }
  assert.ok(bumped, 'bump happened');
  // Meter only gains the normal time-based fill, which stepSim does not apply.
  assert.equal(sim.meter || 0, meterBefore);
  assert.ok(frontMax > BASE_SPEED * 2, 'front is boosted ' + frontMax);
  assert.ok(hits > 0, 'bumps recorded');
});

test('holding Slower drains stamina, and empty stamina disables both buttons', () => {
  const sim = beginRound(startSim(roomOf(4)), () => 0, 1);
  sim.countdown = 0;
  const a = sim.animals[0];
  setInput(sim, a.seat, 'slow');
  for (let i = 0; i < 10; i++) stepSim(sim, DT);
  assert.ok(a.stamina < STAMINA_MAX - 15, 'slow drain ' + a.stamina);
  assert.ok(a.v < BASE_SPEED * 0.6 && a.v > 0, 'slow speed ' + a.v);
  let guard = 0;
  while (!a.tired && guard++ < 200) stepSim(sim, DT);
  assert.equal(a.tired, true);
  for (let i = 0; i < 6; i++) stepSim(sim, DT);
  assert.equal(a.tired, true);
  assert.ok(Math.abs(a.v - BASE_SPEED) < BASE_SPEED * 0.2, 'tired slow rides the belt ' + a.v);
});

test('snapshot payload is compact for 16 players and snapshots run at 10 Hz', () => {
  const sim = beginRound(startSim(roomOf(16)), () => 0, 1);
  const snap = snapshot(sim);
  const size = JSON.stringify(snap).length;
  assert.ok(size < 900, 'snapshot bytes ' + size);
  assert.equal(snap.bumps, undefined);
  assert.equal(TICK_HZ, 10);
  for (let n = 4; n <= 16; n++) assert.ok(Math.abs(zoneFrac(n) - 4 * iconRadiusFrac(n)) < 0.000002);
});
