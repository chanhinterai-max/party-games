import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startSim, beginRound, stepSim, stepMeter, neighbourGaps, ringOrder,
  BASE_SPEED, ANIMAL_SIZE, BURST_SPEED, BURST_TIME, BURST_MAX, MAX_SPEED, HIT_COOLDOWN, MIN_SPEED_FRAC,
  METER_BASE, METER_SPEED, FAST_MULT,
} from './sim.js';

function room(n = 8) {
  const sim = beginRound(startSim({ players: Array.from({ length: n }, (_, i) => ({ seat: i + 1 })) }), () => 0.5, 1);
  sim.countdown = 0;
  return sim;
}
function collide(sim, i, priorCombo = 0, priorAge = 0.2) {
  const rear = sim.animals[i], front = sim.animals[(i + 1) % sim.animals.length];
  rear.s = ((front.s - ANIMAL_SIZE - 0.005 + sim.L) % sim.L);
  rear.base = BASE_SPEED * 2.8; rear.v = rear.base; rear.input = 'fast';
  rear.burst = 0; rear.burstLeft = 0;
  if (priorCombo) {
    rear.bumpedAt = (sim.clock || 0) - priorAge;
    rear.bumpedCombo = priorCombo;
  }
  const seq = sim.hitSeq || 0;
  stepSim(sim, 0.05);
  return (sim.hitSeq || 0) > seq ? sim.hits.filter((h) => h.id > seq) : [];
}

test('forward bursts multiply for x1 through x4, cap, and decay within 0.8s', () => {
  const bursts = [];
  for (const c of [1, 2, 3, 4, 5]) {
    const sim = room();
    const front = sim.animals[1];
    front.input = 'slow'; front.base = BASE_SPEED * 0.25; front.v = front.base;
    const hits = collide(sim, 0, c > 1 ? c - 1 : 0);
    const hit = hits.find((h) => h.a === 1 && h.b === 2);
    assert.ok(hit, 'collision recorded');
    assert.equal(hit.combo, Math.min(4, c));
    bursts.push(front.burst);
    assert.ok(sim.animals[0].v < BASE_SPEED * 2.8, 'chaser slows down');
    assert.equal(sim.meter, 0);
    const avg = sim.animals.reduce((n, a) => n + a.v, 0) / sim.animals.length;
    stepMeter(sim, 0.05);
    const expected = (METER_BASE + METER_SPEED * Math.min(1.2, avg / (BASE_SPEED * FAST_MULT))) * 0.05;
    assert.ok(Math.abs(sim.meter - expected) < 1e-9, 'meter only follows time and speed');
    // Check speed limits while the burst and following collisions play out.
    for (let t = 0; t < BURST_TIME + 0.05; t += 0.05) {
      stepSim(sim, 0.05);
      for (const a of sim.animals) {
        assert.ok(a.v <= MAX_SPEED + 1e-9);
        assert.ok(a.v >= BASE_SPEED * MIN_SPEED_FRAC - 1e-9);
      }
    }
  }
  for (let c = 1; c <= 4; c++) assert.ok(Math.abs(bursts[c - 1] - BURST_SPEED * c) < 1e-9, 'burst ' + c);
  assert.equal(bursts[4], BURST_MAX);
});

test('a lone burst fades completely and never continues a stale chain', () => {
  const sim = room(16);
  collide(sim, 0);
  const front = sim.animals[1];
  assert.ok(front.burst > 0);
  sim.animals[0].input = 'slow';
  const start = front.burstLeft;
  stepSim(sim, 0.4);
  assert.ok(front.burstLeft < start, 'burst decays');
  assert.ok(front.v < BASE_SPEED + BURST_SPEED, 'front slows as burst decays: ' + front.v);
  stepSim(sim, 0.25);
  stepSim(sim, 0.25);
  assert.equal(front.burstLeft, 0);

  const stale = room(16);
  const hits = collide(stale, 0, 2, 1.2);
  assert.equal(hits.find((h) => h.a === 1 && h.b === 2).combo, 1);
  beginRound(sim, () => 0.5, 2);
  for (const a of sim.animals) assert.equal(a.burst, 0);
});

test('same pair respects cooldown and continued pushing still moves a slow blocker forward', () => {
  const sim = room(4);
  sim.animals.forEach((a, i) => { a.s = i * 0.6; });
  const dist = sim.animals.map(() => 0);
  let prev = sim.animals.map((a) => a.s);
  const last = {};
  let seq = 0;
  for (let i = 0; i < 100; i++) {
    sim.animals.forEach((a, k) => { a.input = k === 3 ? 'slow' : 'cruise'; a.stamina = 100; a.tired = false; });
    stepSim(sim, 0.1);
    for (const h of sim.hits) if (h.id > seq) {
      const key = h.a + ':' + h.b;
      if (last[key] !== undefined) assert.ok(sim.clock - last[key] >= HIT_COOLDOWN - 1e-8);
      last[key] = sim.clock;
    }
    seq = sim.hitSeq || 0;
    sim.animals.forEach((a, k) => {
      let d = a.s - prev[k];
      if (d < -2) d += 4;
      if (d > 2) d -= 4;
      dist[k] += d; prev[k] = a.s;
    });
  }
  assert.ok(dist[3] > 2.5, 'blocker pushed: ' + dist[3]);
  assert.ok(dist[0] > 2.5, 'pack progresses: ' + dist[0]);
});

test('crowded rings with long ticks and perks never overlap or change order', () => {
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const n of [4, 8, 16]) {
    const players = Array.from({ length: n }, (_, i) => ({ seat: i + 1, perk: i % 3 === 0 ? 2 : 1 }));
    const sim = beginRound(startSim({ players }), rng, 1);
    sim.countdown = 0;
    sim.animals.forEach((a, i) => { a.s = i * 0.6; });
    for (let t = 0; t < 400; t++) {
      for (const a of sim.animals) {
        const r = rng();
        a.input = r < 0.5 ? 'fast' : r < 0.8 ? 'slow' : 'cruise';
      }
      stepSim(sim, t % 7 === 0 ? 0.25 : 0.1, rng);
      const order = ringOrder(sim);
      const first = order.indexOf(1);
      const rotated = order.slice(first).concat(order.slice(0, first));
      assert.deepEqual(rotated, sim.animals.map((a) => a.seat), 'order at ' + t);
      for (const g of neighbourGaps(sim)) assert.ok(g >= ANIMAL_SIZE - 1e-6, 'gap ' + g + ' at ' + t);
    }
  }
});
