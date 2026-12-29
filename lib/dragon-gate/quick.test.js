import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, HINT_SLICES, makeDeck } from './engine.js';
import { createQuickGate, dealHand, guessCard, glassesOf, gateHasGoal, addQuickDecks, quickDrinkHint, QUICK_POOL_START, newShoe } from './quick.js';

const c = (v) => ({ rank: String(v), value: v });
function rig(pool, a, b, third) {
  let g = dealHand(createQuickGate(), () => 0.5);
  return { ...g, pool, posts: [c(a), c(b)], shoe: [c(third), ...g.shoe] };
}

test('quick gate starts with 3 portions, guesses only, no bets', () => {
  const g = dealHand(createQuickGate());
  assert.equal(g.pool, 3);
  assert.deepEqual(glassesOf(g.pool), [3]);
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
    ['post', 9, 'bottomsNext', 3, 0], ['post', 3, 'bottomsNext', 3, 0],
    ['miss', 9, 'bottomsSelf', 3, 0], ['goal', 3, 'bottomsSelf', 3, 0],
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
  for (const guess of ['miss', 'goal', 'post']) {
    const r = guessCard(rig(12, 3, 9, 9), guess);
    assert.equal(r.result.bottoms, 12);
    assert.equal(r.pool, QUICK_POOL_START);
    assert.deepEqual(r.result.glassesAfter, [3]);
    assert.equal(dealHand(r).pool, 3);
  }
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
  g = { ...dealHand(createQuickGate()), pool: g.pool, posts: [c(3), c(9)], shoe: [c(5), ...newShoe()] };
  g = guessCard(g, 'goal');
  assert.equal(g.pool, 11);
  assert.deepEqual(g.result.glassesAfter, [10, 1]);
  g = { ...dealHand(g), posts: [c(3), c(9)], shoe: [c(9)] };
  g = guessCard(g, 'miss');
  assert.equal(g.result.kind, 'bottomsSelf');
  assert.equal(g.result.bottoms, 11);
  assert.equal(g.pool, 3);
  assert.deepEqual(g.result.glassesAfter, [3]);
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


test('three decks and the full-game shoe: no reshuffle, pause, add decks underneath', () => {
  const rng = mulberry32(42);
  assert.equal(newShoe(rng).length, makeDeck(3).length);
  assert.equal(newShoe(rng).length, 156);
  let g = dealHand(createQuickGate(), rng);
  assert.equal(g.decks, 3);
  const id = (x) => x.deck + ':' + x.suit + ':' + x.rank;
  const seen = new Set();
  const record = (cards) => {
    for (const x of cards) { assert.ok(!seen.has(id(x)), 'card dealt twice'); seen.add(id(x)); }
  };
  let previous = null;
  let guard = 0;
  while (g.phase === 'guess' && guard++ < 200) {
    record(g.posts);
    if (previous) assert.ok(g.shoe.length + 2 <= previous.length);
    g = guessCard(g, 'goal', rng);
    record([g.third]);
    previous = g.shoe;
    g = dealHand(g, rng);
  }
  assert.equal(g.phase, 'decks');
  assert.ok(g.shoe.length < 5);
  assert.deepEqual(g.shoe, previous);
  assert.equal(quickDrinkHint(g, rng), g);

  const deck = newShoe(rng);
  const left = [deck.find((x) => x.value === 1), deck.find((x) => x.value === 13)];
  const next = addQuickDecks({ ...g, shoe: left }, rng);
  assert.equal(next.phase, 'guess');
  assert.equal(next.sets, 2);
  assert.deepEqual(next.posts, left);
  assert.equal(next.shoe.length, 156);
  assert.equal(next.pool, g.pool);
  assert.equal(addQuickDecks(next, rng), next);
});

test('Get Drink & Hint uses the full-game wheel and truthful hints; cleared next hand', () => {
  const rng = mulberry32(11);
  let g = dealHand(createQuickGate(), rng);
  const ids = new Set();
  for (let i = 0; i < 200; i++) {
    g = quickDrinkHint(g, rng);
    const d = g.drink;
    const slice = HINT_SLICES.find((x) => x.id === d.id);
    ids.add(d.id);
    assert.equal(d.shots, slice.shots);
    assert.equal(d.all, slice.all);
    assert.equal(!!d.hint, slice.hint);
    if (d.info) {
      const h = d.info;
      if (h.type === 'color') assert.equal(h.color, g.shoe[0].red ? 'red' : 'black');
      if (h.type === 'high') assert.equal(h.n, g.shoe.filter((x) => x.value > 7).length);
      if (h.type === 'low') assert.equal(h.n, g.shoe.filter((x) => x.value <= 7).length);
      if (h.type === 'suit') assert.equal(h.n, g.shoe.filter((x) => x.suit === h.suit).length);
    }
  }
  assert.equal(ids.size, HINT_SLICES.length);
  assert.equal(g.pool, 3);
  const r = guessCard(g, 'miss', rng);
  assert.equal(quickDrinkHint(r, rng), r);
  const n = dealHand(r, rng);
  assert.deepEqual(n.hints, []);
  assert.equal(n.drink, null);
});
