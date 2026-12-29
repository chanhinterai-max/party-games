import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startSim, beginRound, stepSim, stepMeter, setInput, beltLaps, beltSpeed, zoneFrac, meterScale,
  SLOW_MULT, STAMINA_MAX, STAMINA_RESUME, MIN_SPEED_FRAC, BUMP_ALERT,
} from './sim.js';

const DT = 1 / 12;
const roomOf = (n) => ({ players: Array.from({ length: n }, (_, i) => ({ seat: i + 1 })) });

function round(n, mode, wake) {
  const sim = beginRound(startSim(roomOf(n)), () => (wake - 0.9) / 0.1, 1);
  sim.countdown = 0;
  let laps = sim.animals.map(() => 0);
  let prev = sim.animals.map((a) => a.s);
  let t = 0;
  for (let i = 0; i < 12 * 300; i++) {
    for (const a of sim.animals) a.input = mode === 'sprint' ? 'fast' : mode === 'slow' ? 'slow' : 'cruise';
    stepSim(sim, DT);
    const ev = stepMeter(sim, DT);
    t += DT;
    sim.animals.forEach((a, k) => { let d = a.s - prev[k]; if (d < -sim.L / 2) d += sim.L; laps[k] += d; prev[k] = a.s; });
    if (ev === 'wake' || (sim.act && sim.act !== 'run')) break;
  }
  return { t, laps: Math.min(...laps) / sim.L };
}

test('at cruise with no bumps every animal completes at least 2 laps before the earliest wake, n 4-16', () => {
  for (let n = 4; n <= 16; n++) {
    const r = round(n, 'cruise', 0.9);
    assert.ok(r.laps >= 2, n + ' laps ' + r.laps.toFixed(2) + ' in ' + r.t.toFixed(1) + 's');
  }
});

test('holding Slower drains stamina, and empty stamina disables both Faster and Slower', () => {
  const sim = beginRound(startSim(roomOf(4)), () => 0, 1);
  sim.countdown = 0;
  const a = sim.animals[0];
  setInput(sim, a.seat, 'slow');
  for (let i = 0; i < 12; i++) stepSim(sim, DT);
  assert.ok(a.stamina < STAMINA_MAX - 15, 'slow drain ' + a.stamina);
  assert.ok(a.v < beltSpeed(4) * 0.6 && a.v > 0, 'slow speed ' + a.v);
  let guard = 0;
  while (a.stamina > 0 && guard++ < 12 * 20) stepSim(sim, DT);
  assert.equal(a.stamina, 0);
  assert.equal(a.tired, true);
  for (let i = 0; i < 8; i++) stepSim(sim, DT); // still holding Slower while tired
  assert.equal(a.tired, true);
  assert.ok(Math.abs(a.v - beltSpeed(4)) < beltSpeed(4) * 0.15, 'tired slow rides the belt ' + a.v);
  setInput(sim, a.seat, 'fast');
  for (let i = 0; i < 3; i++) stepSim(sim, DT);
  if (a.tired) assert.ok(a.v < beltSpeed(4) * 1.3, 'tired fast rides the belt ' + a.v);
});

test('a bump adds alert and does not boost the animal ahead', () => {
  const sim = beginRound(startSim(roomOf(4)), () => 0, 1);
  sim.countdown = 0;
  const rear = sim.animals[0], front = sim.animals[1];
  // Put the rear animal right behind the front one and sprint it into the front.
  rear.s = (front.s - 0.6 + sim.L) % sim.L;
  setInput(sim, rear.seat, 'fast');
  const before = sim.meter || 0;
  let bumped = false, frontMax = 0;
  for (let i = 0; i < 24; i++) {
    stepSim(sim, DT);
    if ((sim.bumpSeq || 0) > 0) bumped = true;
    frontMax = Math.max(frontMax, front.v);
    for (const x of sim.animals) assert.ok(x.v >= beltSpeed(4) * MIN_SPEED_FRAC - 1e-9, 'never stops');
  }
  assert.ok(bumped, 'bump happened');
  assert.ok((sim.meter || 0) >= before + BUMP_ALERT - 1e-9, 'meter ' + sim.meter);
  assert.ok(frontMax <= beltSpeed(4) * 1.05, 'front not boosted ' + frontMax);
});

test('belt speed, meter rate and zone spacings grow with the player count', () => {
  for (let n = 4; n < 16; n++) {
    assert.ok(beltLaps(n + 1) > beltLaps(n), 'belt ' + n);
    assert.ok(meterScale(n + 1) > meterScale(n), 'meter ' + n);
    assert.ok(zoneFrac(n + 1) * (n + 1) > zoneFrac(n) * n - 1e-9, 'spacings ' + n);
  }
  for (let n = 4; n <= 16; n++) {
    assert.ok(zoneFrac(n) * n >= 2.5 - 1e-9);
    assert.ok(zoneFrac(n) >= 0.16);
  }
  assert.ok(SLOW_MULT > 0 && STAMINA_RESUME > 0);
});

test('constant sprint shortens the round but not absurdly', () => {
  for (const n of [4, 8, 12, 16]) {
    const c = round(n, 'cruise', 0.95);
    const s = round(n, 'sprint', 0.95);
    assert.ok(s.t < c.t * 0.9, n + ' sprint ' + s.t + ' cruise ' + c.t);
    assert.ok(s.t > 8, n + ' sprint too short ' + s.t);
  }
});
