import test from 'node:test';
import assert from 'node:assert/strict';
import { furthestFromGoal } from './engine.js';

const race = (winner, prog) => ({ winner, lanes: prog.map((p, i) => ({ i, name: `S${i + 1}`, q: p, disp: p })) });

test('quick race: the animal furthest from the goal loses', () => {
  assert.deepEqual(furthestFromGoal(race(0, [1, 0.7, 0.2, 0.5])), ['S3']);
});

test('quick race: animals tied at the same furthest distance all lose', () => {
  assert.deepEqual(furthestFromGoal(race(3, [0.3, 0.3, 0.6, 1])), ['S1', 'S2']);
  assert.deepEqual(furthestFromGoal(race(0, [1, 0.4, 0.4, 0.4])), ['S2', 'S3', 'S4']);
  assert.deepEqual(furthestFromGoal(race(1, [0.2, 1])), ['S1']);
});

test('quick race: visible position (disp) decides, winner never loses', () => {
  const r = race(0, [1, 0.8, 0.5]);
  r.lanes[1].disp = 0.1; // slid back to the start by a penalty
  assert.deepEqual(furthestFromGoal(r), ['S2']);
});
