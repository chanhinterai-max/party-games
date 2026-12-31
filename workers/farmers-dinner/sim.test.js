import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startSim, stepSim, setInput, neighbourGaps, ringOrder, snapshot, trackLength, ringScale, zoneArc,
  GAP, ANIMAL_SIZE, iconRadiusFrac, collisionSize, BASE_SPEED, beltSpeed, FAST_MULT, SLOW_MULT, STAMINA_MAX, STAMINA_RESUME, TICK_HZ, TAU, ZONE_SPACING,
} from './sim.js';

const DT = 1 / TICK_HZ;
function cyclicSame(a, b) {
  if (a.length !== b.length) return false;
  const i = a.indexOf(b[0]);
  if (i < 0) return false;
  return b.every((v, k) => a[(i + k) % a.length] === v);
}
function roomOf(n) {
  return { players: Array.from({ length: n }, (_, i) => ({ seat: i + 1 })) };
}
function run(sim, seconds, each) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    stepSim(sim, DT);
    if (each) each(sim, i);
  }
}

test('track length grows with players, drawing grows with players, narrow capture zone', () => {
  assert.equal(trackLength(4), 4 * GAP);
  assert.equal(trackLength(12), 12 * GAP);
  assert.ok(trackLength(12) > trackLength(4));
  assert.equal(ringScale(16), 1);
  assert.ok(ringScale(4) < ringScale(8) && ringScale(8) < ringScale(16));
  for (let n = 4; n <= 16; n++) {
    const spacing = TAU / n;
    const animalsWorth = zoneArc(n) / spacing;
    assert.ok(animalsWorth > 0 && animalsWorth + 2 * iconRadiusFrac(n) * n >= 1.35 && animalsWorth + 2 * iconRadiusFrac(n) * n <= 1.7, n + ' zone ' + animalsWorth); // stage 12
    const sim = startSim(roomOf(n));
    for (const g of neighbourGaps(sim)) assert.ok(Math.abs(g - GAP) < 1e-9);
  }
});

test('speed limits: cruise, faster, slower never stops', () => {
  const sim = startSim(roomOf(4));
  run(sim, 0.5);
  for (const a of sim.animals) assert.ok(Math.abs(a.v - beltSpeed(4)) < 0.02);
  setInput(sim, 1, 'fast');
  run(sim, 0.6);
  const fast = sim.animals.find((a) => a.seat === 1);
  assert.ok(fast.v > beltSpeed(4) * 1.5 && fast.v <= beltSpeed(4) * FAST_MULT + 1e-6);
  setInput(sim, 1, 'cruise');
  setInput(sim, 2, 'slow');
  run(sim, 1);
  const slow = sim.animals.find((a) => a.seat === 2);
  assert.ok(slow.v > 0.05, 'slower never stops');
  assert.ok(slow.v < beltSpeed(4));
  assert.ok(Math.abs(slow.v - beltSpeed(4) * SLOW_MULT) < 0.03);
  assert.equal(setInput(sim, 1, 'warp'), false);
});

test('stamina drains while sprinting, locks at zero, and recovers when not sprinting', () => {
  const sim = startSim(roomOf(4));
  const a = sim.animals.find((x) => x.seat === 1);
  setInput(sim, 1, 'fast');
  run(sim, 1);
  assert.ok(a.stamina < STAMINA_MAX - 20);
  let emptied = false;
  run(sim, 4, () => { if (a.stamina === 0) emptied = true; });
  assert.equal(emptied, true);
  // Holding Faster after running dry: locked until stamina refills a bit, and speed stays near cruise.
  while (!a.tired) stepSim(sim, DT);
  run(sim, 0.4);
  assert.ok(a.v < beltSpeed(4) * 1.3, 'cannot sprint while tired');
  setInput(sim, 1, 'cruise');
  run(sim, 0.3);
  assert.ok(a.stamina > 0 && a.stamina < STAMINA_RESUME);
  assert.equal(a.tired, true);
  run(sim, 2);
  assert.ok(a.stamina >= STAMINA_RESUME);
  assert.equal(a.tired, false);
  const before = a.stamina;
  run(sim, 10);
  assert.equal(a.stamina, STAMINA_MAX);
  assert.ok(a.stamina >= before);
});

test('a faster animal catches the one ahead, bumps, and never overlaps or passes', () => {
  const sim = startSim(roomOf(4));
  const order0 = ringOrder(sim);
  setInput(sim, 1, 'fast');
  let bumps = 0;
  let minGap = Infinity;
  run(sim, 12, (s) => {
    const gaps = neighbourGaps(s);
    for (const g of gaps) minGap = Math.min(minGap, g);
    assert.ok(gaps.every((g) => g >= ANIMAL_SIZE - 1e-6), 'overlap ' + gaps.join(','));
    assert.ok(cyclicSame(ringOrder(s), order0), 'order changed');
    bumps = s.animals.reduce((n, a) => n + a.bump, 0);
  });
  assert.ok(bumps > 0, 'expected a bump');
  assert.ok(minGap >= ANIMAL_SIZE - 1e-6);
});

test('12 animals sprinting still never overlap or pass', () => {
  const sim = startSim(roomOf(12));
  const order0 = ringOrder(sim);
  for (const a of sim.animals) setInput(sim, a.seat, a.seat % 2 ? 'fast' : 'slow');
  run(sim, 20, (s) => {
    assert.ok(neighbourGaps(s).every((g) => g >= ANIMAL_SIZE - 1e-6));
    assert.ok(cyclicSame(ringOrder(s), order0), 'order changed');
  });
});

test('snapshot is compact and carries stamina and bumps', () => {
  const sim = startSim(roomOf(4));
  const snap = snapshot(sim, 123);
  assert.equal(snap.type, 'snap');
  assert.equal(snap.a.length, 4);
  assert.equal(snap.a[0].length, 6);
  assert.equal(snap.n, 4);
  assert.ok(JSON.stringify(snap).length < 420);
});
