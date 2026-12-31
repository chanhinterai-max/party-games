import test from 'node:test';
import assert from 'node:assert/strict';
import {
  startSim, beginRound, stepSim, stepMeter, catchAtWake, inZone, zoneFrac, zoneArc, setInput,
  PEEK_AT, iconRadiusFrac, WAKE_MIN, WAKE_MAX, TAU,
} from './sim.js';
import { createRoom, joinRoom, nextRound, applyCatch } from './room.js';

const DT = 1 / 12;
const roomOf = (n) => ({ players: Array.from({ length: n }, (_, i) => ({ seat: i + 1 })) });

test('effective capture area is about 1.5 neighbour-spacings and its fraction shrinks as the player count grows', () => {
  assert.ok(zoneFrac(4) > 0.1 && zoneFrac(4) < 0.3);
  assert.ok(zoneFrac(12) < zoneFrac(8) && zoneFrac(8) < zoneFrac(4));
  for (let n = 4; n <= 16; n++) assert.ok(zoneArc(n) / (TAU / n) > 0 && zoneArc(n) / (TAU / n) + 2 * iconRadiusFrac(n) * n >= 1.35 && zoneArc(n) / (TAU / n) + 2 * iconRadiusFrac(n) * n <= 1.7);
});

test('meter rises when slow, faster when animals sprint, peeks at 80%', () => {
  const slow = beginRound(startSim(roomOf(4)), () => 0);
  const fast = beginRound(startSim(roomOf(4)), () => 0);
  slow.countdown = 0; fast.countdown = 0;
  for (const a of slow.animals) setInput(slow, a.seat, 'slow');
  for (const a of fast.animals) setInput(fast, a.seat, 'fast');
  for (let i = 0; i < 24; i++) { stepSim(slow, DT); stepMeter(slow, DT); stepSim(fast, DT); stepMeter(fast, DT); }
  assert.ok(slow.meter > 0.02, 'still rises when slow');
  assert.ok(fast.meter > slow.meter, 'rises faster when faster');
  let peeked = false;
  for (let i = 0; i < 2000 && !slow.result; i++) {
    stepSim(slow, DT);
    stepMeter(slow, DT);
    if (slow.meter >= PEEK_AT && !slow.result) peeked = peeked || slow.peek;
  }
  assert.equal(peeked, true);
  assert.ok(slow.result);
  assert.ok(slow.wakeAt >= WAKE_MIN && slow.wakeAt <= WAKE_MAX);
});

test('wake catches animals in the zone, and at least one animal even if the zone is empty', () => {
  const sim = beginRound(startSim(roomOf(4)), () => 0.5);
  // Put every animal far from the top zone.
  for (const a of sim.animals) a.s = sim.L * 0.5;
  sim.animals[1].s = sim.L * 0.55;
  assert.equal(sim.animals.some((a) => inZone(sim, a)), false);
  const c = catchAtWake(sim);
  assert.equal(c.guaranteed, true);
  assert.ok(c.caught.length >= 1);

  const hit = beginRound(startSim(roomOf(4)), () => 0);
  hit.animals[0].s = 0;
  const inside = catchAtWake(hit);
  assert.equal(inside.guaranteed, false);
  assert.ok(inside.caught.includes(hit.animals[0].seat));
});

test('a full round always ends with at least one caught animal', () => {
  for (let n = 4; n <= 16; n++) {
    const sim = beginRound(startSim(roomOf(n)), () => (n % 3) / 3);
    let guard = 0;
    while (!sim.result && guard++ < 4000) {
      stepSim(sim, DT);
      stepMeter(sim, DT);
    }
    assert.ok(sim.result, 'woke');
    assert.ok(sim.result.caught.length >= 1, 'caught ' + n);
    assert.equal(sim.result.bottoms, sim.result.caught.length >= 3);
  }
});

test('next round is host only and returns to playing; drinks tally caught players', () => {
  const { room } = createRoom({ code: 'ABCD', mode: 'named', hostDevice: 'device-0001', hostName: 'Ann' });
  joinRoom(room, { device: 'device-0002', name: 'Bob' });
  joinRoom(room, { device: 'device-0003', name: 'Cat' });
  joinRoom(room, { device: 'device-0004', name: 'Dan' });
  room.phase = 'reveal';
  const seat = room.players[1].seat;
  applyCatch(room, { caught: [seat], bottoms: false });
  assert.equal(room.players[1].drinks, 1);
  assert.equal(room.players[0].drinks, 0);
  assert.equal(nextRound(room, 'device-0002').error, 'not_host');
  assert.equal(nextRound(room, 'device-0001').error, undefined);
  assert.equal(room.phase, 'playing');
  assert.equal(room.round, 2);
});
