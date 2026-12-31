import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from './sim.js';

const make = (n) => {
  const sim = S.beginRound(S.startSim({ players: Array.from({ length: n }, (_, i) => ({ seat: i + 1 })) }), () => 0.5, 1);
  sim.countdown = 0;
  return sim;
};

test('icons grow at every player count to 76-81% of even spacing, and the server sends the same geometry', () => {
  for (let n = 4; n <= 16; n++) {
    const width = 360 * S.ringScale(n);
    const chord = 2 * width * 0.4 * Math.sin(Math.PI / n);
    const icon = S.animalSize(n);
    const old = Math.round(44 - ((n - 4) / 12) * 10);
    assert.ok(icon > old, n + ' bigger: ' + icon + ' vs ' + old);
    assert.ok(icon / chord >= 0.749 && icon / chord <= 0.821, n + ' ratio ' + icon / chord);
    const sim = make(n), snap = S.snapshot(sim);
    assert.deepEqual(snap.geo, S.geometry(n));
    assert.equal(snap.zone, S.zoneFrac(n));
    const effective = snap.zone / (2 * snap.geo[1]);
    assert.ok(Math.abs(effective - 2) < 0.001, n + ' zone width in icons ' + effective);
    // The drawn collision distance equals the rendered diameter.
    const theta = S.collisionSize(n) / n * S.TAU;
    assert.ok(Math.abs(2 * width * 0.4 * Math.sin(theta / 2) - icon) < 0.1);
  }
});

test('an icon touching either edge of the red zone is caught; one just outside is not', () => {
  for (let n = 4; n <= 16; n++) {
    const sim = make(n);
    const snap = S.snapshot(sim);
    const limit = snap.zone / 2 + snap.geo[1];
    const a = sim.animals[0];
    for (const sign of [1, -1]) {
      const put = (d) => { a.s = ((sign * d % 1) + 1) % 1 * sim.L; };
      put(snap.zone / 2 + snap.geo[1] * 0.5);
      assert.equal(S.inZone(sim, a), true, n + ' edge touch');
      put(limit + 0.002);
      assert.equal(S.inZone(sim, a), false, n + ' outside');
    }
    for (const x of sim.animals) x.s = sim.L * 0.5;
    const c = S.catchAtWake(sim);
    assert.equal(c.guaranteed, true);
    assert.equal(c.caught.length, n);
  }
});

test('larger icons collide and separate at the rendered size for every player count', () => {
  for (let n = 4; n <= 16; n++) {
    const sim = make(n);
    const size = S.collisionSize(n);
    sim.animals.forEach((a, i) => { a.s = i * size; a.input = i === n - 1 ? 'slow' : 'cruise'; });
    for (let t = 0; t < 150; t++) {
      sim.animals.forEach((a, i) => { a.input = i === n - 1 ? 'slow' : 'fast'; });
      S.stepSim(sim, t % 5 === 0 ? 0.25 : 0.1);
      for (const g of S.neighbourGaps(sim)) assert.ok(g >= size - 1e-5, n + ' gap ' + g + ' < ' + size);
    }
    assert.ok(sim.hitSeq > 0, n + ' bumped');
  }
});

test('simulated rounds always catch at least one animal', () => {
  let seed = 12345;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (const n of [4, 8, 16]) {
    for (const mode of ['mixed', 'bots']) {
      const players = Array.from({ length: n }, (_, i) => ({ seat: i + 1, bot: mode === 'bots' && i > 0 }));
      const sim = S.beginRound(S.startSim({ players }), rng, 1);
      sim.countdown = 0;
      for (let t = 0; t < 1000 && sim.act === 'run'; t++) {
        sim.animals.forEach((a, i) => { if (!a.bot) a.input = i % 3 === 0 ? 'fast' : i % 3 === 1 ? 'slow' : 'cruise'; });
        S.stepSim(sim, 0.1, rng);
        S.stepMeter(sim, 0.1);
        if (sim.meter >= 0.9) assert.ok(S.catchAtWake(sim).caught.length >= 1, n + ' ' + mode + ' no catch');
      }
      assert.ok(sim.pending);
      assert.ok(sim.pending.caught.length >= 1);
    }
  }
});

test('every player count from 4 to 16 gives consistent catches, bumps and round lengths', () => {
  const rows = [];
  for (let n = 4; n <= 16; n++) {
    let seed = 1000 + n * 17;
    const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let caught = 0, bumps = 0, time = 0;
    const runs = 4;
    for (let k = 0; k < runs; k++) {
      const players = Array.from({ length: n }, (_, i) => ({ seat: i + 1, bot: k % 2 === 1 && i > 0 }));
      const sim = S.beginRound(S.startSim({ players }), rng, 1);
      sim.countdown = 0;
      let t = 0;
      while (sim.act === 'run' && t < 100) {
        sim.animals.forEach((a, i) => { if (!a.bot) a.input = (i + k) % 3 === 0 ? 'fast' : (i + k) % 3 === 1 ? 'slow' : 'cruise'; });
        S.stepSim(sim, 0.1, rng);
        S.stepMeter(sim, 0.1);
        t += 0.1;
      }
      assert.ok(sim.pending, n + ' woke');
      assert.ok(sim.pending.caught.length >= 1, n + ' caught');
      caught += sim.pending.caught.length;
      bumps += sim.hitSeq || 0;
      time += t;
    }
    rows.push({ n, caught: caught / runs, bumps: bumps / runs / n, time: time / runs });
  }
  for (const r of rows) {
    assert.ok(r.caught >= 1 && r.caught <= 3.5, JSON.stringify(r));
    assert.ok(r.bumps >= 4 && r.bumps <= 16, JSON.stringify(r));
    assert.ok(r.time >= 42 && r.time <= 62, JSON.stringify(r));
  }
});

test('fallback catches only the nearest animal on either side and signals the stretching net', () => {
  for (let n = 4; n <= 16; n++) {
    for (const side of [-1, 1]) {
      const sim = make(n);
      sim.animals.forEach((a) => { a.s = sim.L * 0.5; });
      const outside = S.zoneFrac(n) / 2 + S.iconRadiusFrac(n) + 0.01;
      sim.animals[1].s = sim.L * ((1 + side * outside) % 1);
      sim.meter = 0.95;
      assert.equal(S.stepMeter(sim, 0.1), null);
      sim.meter = 0.9999;
      assert.equal(S.stepMeter(sim, 0.1), 'wake');
      const snap = S.snapshot(sim);
      assert.equal(snap.stretch, 1, n + ' fallback');
      assert.deepEqual(snap.pending, [sim.animals[1].seat]);
      for (let t = 0; t < 50 && !sim.result; t++) S.stepMeter(sim, 0.1);
      assert.equal(S.snapshot(sim).result.guaranteed, 1);
      assert.deepEqual(S.snapshot(sim).result.caught, [sim.animals[1].seat]);
    }
  }
});

test('wider capture zones shrink steadily with player count and naturally contain animals near the end', () => {
  for (let n = 4; n <= 16; n++) {
    if (n < 16) assert.ok(S.zoneFrac(n) > S.zoneFrac(n + 1));
    let seed = 7000 + n;
    const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const players = Array.from({ length: n }, (_, i) => ({ seat: i + 1, bot: i > 0 }));
    const sim = S.beginRound(S.startSim({ players }), rng, 1);
    sim.countdown = 0;
    let late = 0, empty = 0;
    while (sim.act === 'run') {
      S.stepSim(sim, 0.1, rng);
      S.stepMeter(sim, 0.1);
      if (sim.meter >= 0.8) {
        late++;
        if (!sim.animals.some((a) => S.inZone(sim, a))) empty++;
      }
    }
    assert.ok(late > 0);
    assert.ok(empty / late <= 0.05, n + ' empty ' + empty + '/' + late);
    assert.equal(sim.pending.guaranteed, false, n + ' natural catch');
  }
});
