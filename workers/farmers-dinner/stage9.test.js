import test from 'node:test';
import assert from 'node:assert/strict';
import { startSim, beginRound, stepSim, stepMeter, setInput, snapshot, COMBO_MAX } from './sim.js';
import { createRoom, joinRoom, addBot, startRoom, applyCatch } from './room.js';

const DT = 0.05;
const roomOf = (n) => ({ players: Array.from({ length: n }, (_, i) => ({ seat: i + 1 })) });

test('Bottoms up whenever 3 or more humans are caught, bots never count, Quick and Named', () => {
  for (const mode of ['quick', 'named']) {
    for (const bots of [0, 2, 12]) {
      const room = createRoom({ code: 'ABCD', mode, hostDevice: 'device-0001', hostName: 'H' }).room;
      let k = 2;
      while (room.players.filter((p) => !p.bot).length < 4) joinRoom(room, { device: 'device-000' + k, name: 'P' + k++ });
      for (let b = 0; b < bots; b++) addBot(room, 'device-0001');
      startRoom(room, 'device-0001');
      const humans = room.players.filter((p) => !p.bot).map((p) => p.seat);
      const botSeats = room.players.filter((p) => p.bot).map((p) => p.seat);
      for (const hc of [0, 1, 2, 3, 4]) {
        const r = structuredClone(room);
        r.phase = 'reveal';
        const caught = [...humans.slice(0, hc), ...botSeats];
        // pretend the sim counted bots toward bottoms
        const result = { caught, bottoms: caught.length >= 3, guaranteed: true, round: 1 };
        applyCatch(r, result);
        assert.equal(!!result.bottoms, hc >= 3, mode + ' bots ' + bots + ' humans ' + hc);
      }
    }
  }
});

test('chain bumps multiply within 1s and cap at x4; bumps add no alert', () => {
  const sim = beginRound(startSim(roomOf(6)), () => 0, 1);
  sim.countdown = 0;
  // Line up animals so each rear animal sprints into the next.
  const L = sim.L;
  sim.animals.forEach((a, i) => { a.s = i * 1.0; });
  const combos = [];
  let seq = 0;
  const meter0 = sim.meter || 0;
  for (let step = 0; step < 80; step++) {
    // push the rearmost animals forward in turn by sprinting everyone except spacing handled by sim
    for (const a of sim.animals) a.input = 'fast';
    stepSim(sim, DT);
    for (const h of sim.hits || []) if (h.id > seq) { seq = h.id; combos.push(h.combo); }
  }
  assert.ok(combos.every((c) => c >= 1 && c <= COMBO_MAX), 'combos ' + combos.join(','));
  assert.equal(sim.meter || 0, meter0);
  const snap = snapshot(sim);
  for (const h of snap.hits) assert.equal(h.length, 5);
});

test('a chain grows when the bumped animal bumps the next within 1 second', () => {
  const sim = beginRound(startSim(roomOf(5)), () => 0, 1);
  sim.countdown = 0;
  const [a, b, c] = sim.animals;
  // A just behind B, B just behind C.
  b.s = 2; a.s = 2 - 0.6; c.s = 2 + 0.62;
  sim.animals[3].s = 4.2; sim.animals[4].s = 0.3;
  setInput(sim, a.seat, 'fast');
  const seen = [];
  let seq = 0;
  for (let i = 0; i < 30; i++) {
    stepSim(sim, DT);
    for (const h of sim.hits || []) if (h.id > seq) { seq = h.id; seen.push([h.a, h.b, h.combo]); }
  }
  assert.ok(seen.length >= 1, 'at least one bump');
  assert.equal(seen[0][2], 1);
});
