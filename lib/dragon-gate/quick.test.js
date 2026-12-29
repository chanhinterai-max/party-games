import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuickGate, dealHand, guessCard, glassesOf, gateHasGoal } from './quick.js';

const c = (v) => ({ rank: String(v), value: v });
function rig(pool, a, b, third) {
  let g = dealHand(createQuickGate(), () => 0.5);
  return { ...g, pool, posts: [c(a), c(b)], shoe: [c(third), ...g.shoe] };
}

test('quick gate starts empty, guesses only, no bets', () => {
  const g = dealHand(createQuickGate());
  assert.equal(g.pool, 0);
  assert.equal(g.phase, 'guess');
  assert.equal(g.posts.length, 2);
  assert.ok(gateHasGoal(g.posts[0], g.posts[1]));
  assert.equal(g.bet, undefined);
});

test('every guess × outcome settles by the v20.3 rules', () => {
  // gates 3 and 9: 5 = goal, 1 = miss, 9 = post
  const cases = [
    ['miss', 1, 'add', 5, 0], ['goal', 5, 'add', 5, 0],
    ['goal', 1, 'sip', 4, 1], ['miss', 5, 'sip', 4, 1], ['post', 1, 'sip', 4, 1], ['post', 5, 'sip', 4, 1],
    ['post', 9, 'bottomsNext', 0, 0], ['post', 3, 'bottomsNext', 0, 0],
    ['miss', 9, 'bottomsSelf', 0, 0], ['goal', 3, 'bottomsSelf', 0, 0],
  ];
  for (const [guess, third, kind, pool, drink] of cases) {
    const g = guessCard(rig(4, 3, 9, third), guess);
    assert.equal(g.result.kind, kind, guess + ' vs ' + third);
    assert.equal(g.pool, pool, guess + ' vs ' + third);
    assert.equal(g.result.drink, drink);
    assert.equal(g.phase, 'result');
  }
  const nx = guessCard(rig(7, 9, 3, 3), 'post').result;
  assert.equal(nx.who, 'next'); assert.equal(nx.bottoms, 7);
  const sf = guessCard(rig(7, 9, 3, 9), 'goal').result;
  assert.equal(sf.who, 'you'); assert.equal(sf.bottoms, 7);
  // bottoms up on an empty pool
  assert.equal(guessCard(rig(0, 3, 9, 9), 'post').pool, 0);
});

test('glasses hold 10 portions; the 11th starts a new glass', () => {
  assert.deepEqual(glassesOf(0), [0]);
  assert.deepEqual(glassesOf(1), [1]);
  assert.deepEqual(glassesOf(10), [10]);
  assert.deepEqual(glassesOf(11), [10, 1]);
  assert.deepEqual(glassesOf(20), [10, 10]);
  assert.deepEqual(glassesOf(23), [10, 10, 3]);
  let g = rig(9, 3, 9, 5);
  g = guessCard(g, 'goal');
  assert.deepEqual(g.result.glassesAfter, [10]);
  g = { ...dealHand(g), posts: [c(3), c(9)], shoe: [c(5)] };
  g = guessCard(g, 'goal');
  assert.equal(g.pool, 11);
  assert.deepEqual(g.result.glassesAfter, [10, 1]);
  g = { ...dealHand(g), posts: [c(3), c(9)], shoe: [c(9)] };
  g = guessCard(g, 'miss');
  assert.equal(g.result.kind, 'bottomsSelf');
  assert.equal(g.result.bottoms, 11);
  assert.equal(g.pool, 0);
  assert.deepEqual(g.result.glassesAfter, [0]);
});

test('equal or consecutive gate cards are re-dealt; pool carries over', () => {
  for (let k = 0; k < 300; k++) {
    const g = dealHand({ ...createQuickGate(), pool: 4 });
    assert.ok(gateHasGoal(g.posts[0], g.posts[1]));
    assert.equal(g.pool, 4);
    assert.ok(g.shoe.length >= 1);
  }
  assert.equal(gateHasGoal(c(7), c(7)), false);
  assert.equal(gateHasGoal(c(7), c(8)), false);
  assert.equal(gateHasGoal(c(8), c(6)), true);
  const bad = guessCard(dealHand(createQuickGate()), 'bet');
  assert.equal(bad.phase, 'guess');
});
