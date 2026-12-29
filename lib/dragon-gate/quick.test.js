import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuickGate, dealHand, setBet, passHand, shoot, POT_START } from './quick.js';

const c = (v) => ({ rank: String(v), value: v });
function rig(pot, a, b, third, bet) {
  let g = dealHand(createQuickGate(), () => 0.5);
  g = { ...g, pot, posts: [c(a), c(b)], shoe: [c(third), ...g.shoe], bet };
  return g;
}

test('quick gate starts with pot 3 and a bet of 1..pot', () => {
  const g = dealHand(createQuickGate());
  assert.equal(g.pot, POT_START);
  assert.equal(g.posts.length, 2);
  assert.equal(setBet(g, 9).bet, 3);
  assert.equal(setBet(g, 0).bet, 1);
});

test('inside: hand out the bet, pot unchanged unless whole pot', () => {
  const r = shoot(rig(6, 3, 9, 5, 2)).result;
  assert.equal(r.kind, 'win'); assert.equal(r.give, 2); assert.equal(r.potAfter, 6);
  const all = shoot(rig(6, 3, 9, 5, 6)).result;
  assert.equal(all.all, true); assert.equal(all.give, 6); assert.equal(all.potAfter, 3);
});

test('outside adds the bet, post adds double', () => {
  const o = shoot(rig(4, 5, 9, 2, 3));
  assert.equal(o.result.kind, 'out'); assert.equal(o.result.drink, 3); assert.equal(o.pot, 7);
  const p = shoot(rig(4, 5, 9, 9, 2));
  assert.equal(p.result.kind, 'post'); assert.equal(p.result.drink, 4); assert.equal(p.pot, 8);
});

test('pass keeps the pot; next hand keeps the pot', () => {
  let g = dealHand({ ...createQuickGate(), pot: 5 });
  g = passHand(g);
  assert.equal(g.result.kind, 'pass'); assert.equal(g.pot, 5);
  g = dealHand(g);
  assert.equal(g.phase, 'bet'); assert.equal(g.pot, 5);
});
