import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startSim, beginRound, stepSim, stepMeter, snapshot, setInput,
  BASE_SPEED, FAST_MULT, SLOW_MULT, COUNTDOWN_S, WAKE_S, READY_S, THROW_S,
} from './sim.js';

const DT = 1 / 12;
const roomOf = (n) => ({ players: Array.from({ length: n }, (_, i) => ({ seat: i + 1 })) });
const go = (sim) => { sim.countdown = 0; return sim; };

test('sprint is about 2.8x cruise and slower is about a quarter, never stopped', () => {
  assert.ok(FAST_MULT >= 2.6 && FAST_MULT <= 3);
  assert.ok(Math.abs(SLOW_MULT - 0.25) < 1e-9);
  // Everyone moves alike in each simulation, so collisions do not hide the basic speeds.
  const fastSim = go(startSim(roomOf(4))), slowSim = go(startSim(roomOf(4)));
  for (const a of fastSim.animals) setInput(fastSim, a.seat, 'fast');
  for (const a of slowSim.animals) setInput(slowSim, a.seat, 'slow');
  for (let i = 0; i < 8; i++) { stepSim(fastSim, DT); stepSim(slowSim, DT); }
  const fast = fastSim.animals[0];
  const slow = slowSim.animals[0];
  assert.ok(fast.v > BASE_SPEED * 2.5, 'fast ' + fast.v);
  assert.ok(slow.v > 0.04 && slow.v < BASE_SPEED * 0.5, 'slow ' + slow.v);
});

test('countdown holds animals still, then the farmer sequence delays the result', () => {
  const sim = beginRound(startSim(roomOf(4)), () => 0, 1);
  assert.ok(sim.countdown > 3 && sim.countdown <= COUNTDOWN_S + 1e-9);
  const before = sim.animals.map((a) => a.s);
  for (let i = 0; i < 12; i++) { stepSim(sim, DT); stepMeter(sim, DT); }
  assert.deepEqual(sim.animals.map((a) => a.s), before);
  assert.equal(sim.meter, 0);
  sim.countdown = 0;
  sim.meter = sim.wakeAt;
  assert.equal(stepMeter(sim, DT), 'wake');
  assert.equal(sim.act, 'wake');
  assert.equal(sim.result, null);
  assert.ok(sim.pending.caught.length >= 1);
  const frozen = sim.animals.map((a) => a.s);
  const seen = new Set([sim.act]);
  let revealed = null;
  for (let i = 0; i < 200 && !sim.result; i++) {
    stepSim(sim, DT);
    const ev = stepMeter(sim, DT);
    seen.add(sim.act);
    if (ev === 'reveal') revealed = ev;
  }
  assert.deepEqual([...seen].filter((x) => x !== 'reveal').sort(), ['ready', 'throw', 'wake']);
  assert.equal(revealed, 'reveal');
  assert.ok(sim.result.caught.length >= 1);
  assert.deepEqual(sim.animals.map((a) => a.s), frozen);
  assert.ok(THROW_S >= 1.5 && THROW_S <= 2.5);
  assert.ok(WAKE_S > 0 && READY_S > 0);
  const snap = snapshot(sim);
  assert.equal(snap.act, 'reveal');
  assert.ok(snap.result);
});

test('a collision records a hit for the phones involved', () => {
  const sim = go(startSim(roomOf(4)));
  setInput(sim, 1, 'fast');
  let hit = false;
  for (let i = 0; i < 200 && !hit; i++) {
    stepSim(sim, DT);
    hit = (sim.hits || []).length > 0;
  }
  assert.equal(hit, true);
  const snap = snapshot(sim);
  assert.ok(snap.hits.length >= 1);
  assert.equal(snap.hits[0].length, 5);
  assert.equal(snap.a[0][5], 1);
});
