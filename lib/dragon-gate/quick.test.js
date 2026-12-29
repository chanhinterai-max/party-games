import test from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, HINT_SLICES, makeDeck, makeHint, createGame, publicView, RANKS, SUITS, SUIT_GLYPH } from './engine.js';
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

test('equal or consecutive gate cards are kept; Goal is rejected, Miss and Post resolve', () => {
  for (const [a, b] of [[7, 7], [7, 8], [8, 7], [1, 2], [13, 12]]) {
    const base = dealHand(createQuickGate(), () => 0.5);
    const shoe = newShoe(() => 0.5);
    const first = shoe.find((x) => x.value === a);
    const second = shoe.find((x) => x !== first && x.value === b);
    const rest = shoe.filter((x) => x !== first && x !== second);
    for (const previous of [
      { ...createQuickGate(), pool: 4 },
      { ...base, pool: 4, third: base.shoe[0], phase: 'result' },
    ]) {
      const start = { ...previous, shoe: [first, second, ...rest] };
      const g = dealHand(start, () => 0.5);
      assert.deepEqual(g.posts, [first, second]);
      assert.deepEqual(g.shoe, rest);
      assert.equal(g.pool, 4);
      assert.equal(guessCard(g, 'goal'), g);

      for (const third of [a, b]) {
        const h = { ...g, shoe: [c(third), ...g.shoe] };
        const miss = guessCard(h, 'miss');
        assert.equal(miss.result.kind, 'bottomsSelf');
        assert.equal(miss.result.who, 'you');
        assert.equal(miss.result.bottoms, 4);
        assert.equal(miss.pool, QUICK_POOL_START);
        const post = guessCard(h, 'post');
        assert.equal(post.result.kind, 'bottomsNext');
        assert.equal(post.result.who, 'next');
        assert.equal(post.result.bottoms, 4);
        assert.equal(post.pool, QUICK_POOL_START);
      }
      const other = { ...g, shoe: [c(3), ...g.shoe] };
      const miss = guessCard(other, 'miss');
      assert.equal(miss.result.kind, 'add');
      assert.equal(miss.pool, 5);
      assert.equal(miss.result.drink, 0);
      assert.equal(miss.third, other.shoe[0]);
      const post = guessCard(other, 'post');
      assert.equal(post.result.kind, 'sip');
      assert.equal(post.result.drink, 1);
      assert.equal(post.pool, 4);
      assert.equal(dealHand(other, () => 0.5), other);
    }
  }
  assert.equal(gateHasGoal(c(7), c(7)), false);
  assert.equal(gateHasGoal(c(7), c(8)), false);
  assert.equal(gateHasGoal(c(8), c(6)), true);
  const bad = guessCard(dealHand(createQuickGate()), 'bet');
  assert.equal(bad.phase, 'guess');
});

test('three 52-card decks: 13 of each suit per deck, 39 of each suit in 156 cards', () => {
  const shoe = newShoe(mulberry32(205));
  const named = createGame({ names: ['Ann', 'Bob'], decks: 3, rng: mulberry32(205) });
  for (const deck of [makeDeck(3), shoe, [...named.posts, ...named.pile]]) {
    assert.equal(deck.length, 156);
    assert.equal(new Set(deck.map((x) => x.deck + ':' + x.suit + ':' + x.rank)).size, 156);
    for (const suit of SUITS) {
      const cards = deck.filter((x) => x.suit === suit);
      assert.equal(cards.length, 39);
      for (let d = 0; d < 3; d++) {
        assert.deepEqual(cards.filter((x) => x.deck === d).map((x) => x.rank).sort(), RANKS.slice().sort());
      }
      for (const x of cards) {
        assert.equal(x.glyph, SUIT_GLYPH[suit]);
        assert.equal(x.red, suit === 'H' || suit === 'D');
      }
    }
  }
});

test('all hints, including suit counts, match the shoe left after dealing', () => {
  const rng = mulberry32(99);
  let g = dealHand(createQuickGate(), rng);
  const dealt = [];
  const count = (cards, f) => cards.filter(f).length;
  for (let hand = 0; hand < 60 && g.phase === 'guess'; hand++) {
    dealt.push(...g.posts);
    assert.equal(dealt.length + g.shoe.length, 156);
    const hints = (pile) => {
      const seq = (vals) => { let i = 0; return () => vals[Math.min(i++, vals.length - 1)]; };
      const color = makeHint({ pile }, seq([0]));
      const high = makeHint({ pile }, seq([0.25]));
      const low = makeHint({ pile }, seq([0.5]));
      assert.equal(color.color, pile[0].red ? 'red' : 'black');
      assert.equal(color.text, pile[0].suit === 'H' || pile[0].suit === 'D' ? 'Next card is RED ♥♦' : 'Next card is BLACK ♠♣');
      assert.equal(high.n, count(pile, (x) => x.value > 7));
      assert.equal(low.n, count(pile, (x) => x.value <= 7));
      return SUITS.map((suit, si) => makeHint({ pile }, seq([0.75, (si + 0.5) / 4])));
    };
    for (const h of hints(g.shoe)) {
      assert.equal(h.type, 'suit');
      assert.equal(h.n, count(g.shoe, (x) => x.suit === h.suit));
      assert.equal(h.n, 39 - count(dealt, (x) => x.suit === h.suit));
      assert.equal(h.glyph, SUIT_GLYPH[h.suit]);
    }
    if (hand === 0 || hand === 10) {
      const named = createGame({ names: ['Ann', 'Bob'], decks: 3, rng: mulberry32(3) });
      const all = [...named.posts, ...named.pile];
      assert.equal(all.length, 156);
      const pile = named.pile.slice(hand);
      const gone = [...named.posts, ...named.pile.slice(0, hand)];
      for (const h of hints(pile)) assert.equal(h.n, 39 - count(gone, (x) => x.suit === h.suit));
      assert.deepEqual(publicView(named).posts.map((x) => x.suit), named.posts.map((x) => x.suit));
    }
    g = guessCard(g, 'miss', rng);
    dealt.push(g.third);
    g = dealHand(g, rng);
  }
  assert.equal(g.phase, 'decks');
  assert.equal(dealt.length, 153);
  const added = addQuickDecks(g, rng);
  assert.equal(added.shoe.length, 157);
  assert.deepEqual(added.posts, [g.shoe[0], g.shoe[1]]);
  for (let si = 0; si < SUITS.length; si++) {
    const suit = SUITS[si];
    let call = 0;
    const h = makeHint({ pile: added.shoe }, () => (call++ === 0 ? 0.75 : (si + 0.5) / 4));
    const gone = [...dealt, ...added.posts];
    assert.equal(h.n, 78 - count(gone, (x) => x.suit === suit));
    assert.equal(h.n, count(added.shoe, (x) => x.suit === suit));
  }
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
    if (previous) assert.equal(g.shoe.length + 2, previous.length);
    g = guessCard(g, gateHasGoal(g.posts[0], g.posts[1]) ? 'goal' : 'miss', rng);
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
