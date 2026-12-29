// v20.4 Dragon Gate QUICK START: pass the phone, guess the third card (Miss / Goal / Post).
// No bets, no chicken out, no names, no player count. The whiskey pool is counted in portions;
// every glass holds GLASS_SIZE portions, and the next portion starts a new glass.
import {
  classifyGate, makeDeck, shuffle, addDecks, TURN_CARDS,
  HINT_SLICES, floatSlices, publicSlices, pickLuck, makeHint, cryptoRng,
} from './engine.js';

export const GLASS_SIZE = 10;
export const QUICK_POOL_START = 3;
export const QUICK_DECKS = 3;
export const GUESSES = ['miss', 'goal', 'post'];
export const quickRng = () => (typeof globalThis.crypto?.getRandomValues === 'function' ? cryptoRng()() : Math.random());

// Same shoe as the full game: shuffled decks, dealt cards never go back in.
export function newShoe(rng = Math.random) {
  return shuffle(makeDeck(QUICK_DECKS), rng);
}

export function createQuickGate() {
  return { pool: QUICK_POOL_START, shoe: [], decks: QUICK_DECKS, sets: 1, posts: null, third: null, guess: null, phase: 'guess', result: null, hand: 0, hints: [], drink: null, drinkSeq: 0 };
}

// A Goal is only possible when the gate cards are at least 2 ranks apart. Equal or consecutive
// gate cards are re-dealt (same handling idea as the named game's High/Low switch, but here the
// player always guesses one of the three outcomes, so every hand keeps all three possible).
export const gateHasGoal = (a, b) => Math.abs(a.value - b.value) >= 2;

export function dealHand(g, rng = Math.random) {
  // Passing the phone only advances from a finished hand (or deals the first hand).
  if (g.hand > 0 && g.phase !== 'result' && g.phase !== 'decks') return g;
  let shoe = g.hand === 0 && (!g.shoe || !g.shoe.length) ? newShoe(rng) : (g.shoe || []).slice();
  let posts = null;
  while (!posts) {
    if (shoe.length < TURN_CARDS) {
      return { ...g, shoe, posts: null, third: null, guess: null, phase: 'decks', result: null, hints: [], drink: null, hand: Math.max(1, g.hand) };
    }
    const x = shoe[0], y = shoe[1];
    shoe = shoe.slice(2);
    if (gateHasGoal(x, y)) posts = [x, y];
  }
  return { ...g, shoe, posts, third: null, guess: null, phase: 'guess', result: null, hints: [], drink: null, hand: g.hand + 1 };
}

// Fresh decks go under the remaining cards, exactly as in the full game.
export function addQuickDecks(g, rng = Math.random) {
  if (g.phase !== 'decks') return g;
  const state = { pile: g.shoe || [], decks: g.decks || QUICK_DECKS, sets: g.sets || 1 };
  addDecks(state, rng);
  return dealHand({ ...g, shoe: state.pile, sets: state.sets }, rng);
}

// Get Drink & Hint: the full game's wheel, odds and truthful hints. Any number of times before guessing.
export function quickDrinkHint(g, rng = Math.random) {
  if (g.phase !== 'guess' || !g.shoe?.length) return g;
  const slices = floatSlices(HINT_SLICES, rng);
  const id = pickLuck(slices, rng());
  const s = slices.find((x) => x.id === id) || HINT_SLICES.find((x) => x.id === id);
  const h = s.hint ? makeHint({ pile: g.shoe }, rng) : null;
  const seq = (g.drinkSeq || 0) + 1;
  const entry = {
    seq, id, label: s.label, shots: s.shots, all: s.all, slices: publicSlices(slices),
    hint: h ? h.text : null,
    info: h ? { text: h.text, type: h.type, color: h.color, n: h.n, suit: h.suit, glyph: h.glyph } : null,
  };
  return { ...g, drinkSeq: seq, hints: [...(g.hints || []), entry], drink: entry };
}

// Glasses: [] pool 0 → one empty glass; 10 → one full glass; 11 → full glass + 1 portion.
export function glassesOf(pool) {
  const p = Math.max(0, Math.floor(pool || 0));
  const full = Math.floor(p / GLASS_SIZE);
  const rest = p % GLASS_SIZE;
  const out = Array.from({ length: full }, () => GLASS_SIZE);
  if (rest > 0 || full === 0) out.push(rest);
  return out;
}

// Reveal the third card and settle the guess.
// outcome: miss | goal | post. kind:
//   add         correct Miss/Goal → +1 whiskey portion, no drink
//   sip         wrong guess, no post → drink 1 sip, nothing added
//   bottomsNext guessed Post and it hit a post → the NEXT player bottoms up the whole pool
//   bottomsSelf guessed Miss/Goal but it hit a post → THIS player bottoms up the whole pool
// Any bottoms up drinks the whole pool; the next pool starts again with 3 portions.
export function guessCard(g, guess, rng = Math.random) {
  if (g.phase !== 'guess' || !g.posts || !GUESSES.includes(guess)) return g;
  const shoe = g.shoe;
  if (!shoe?.length) return g;
  const third = shoe[0];
  const c = classifyGate(g.posts[0], g.posts[1], third); // goal | missed | x2
  const outcome = c === 'x2' ? 'post' : c === 'goal' ? 'goal' : 'miss';
  const poolBefore = g.pool;
  let poolAfter = poolBefore;
  let kind;
  if (outcome === 'post') kind = guess === 'post' ? 'bottomsNext' : 'bottomsSelf';
  else if (guess === outcome) kind = 'add';
  else kind = 'sip';
  if (kind === 'add') poolAfter = poolBefore + 1;
  if (kind === 'bottomsNext' || kind === 'bottomsSelf') poolAfter = QUICK_POOL_START;
  const result = {
    kind, guess, outcome, poolBefore, poolAfter,
    added: kind === 'add' ? 1 : 0,
    drink: kind === 'sip' ? 1 : 0,
    bottoms: kind === 'bottomsNext' || kind === 'bottomsSelf' ? poolBefore : 0,
    who: kind === 'bottomsNext' ? 'next' : kind === 'sip' || kind === 'bottomsSelf' ? 'you' : null,
    glassesBefore: glassesOf(poolBefore), glassesAfter: glassesOf(poolAfter),
  };
  return { ...g, shoe: shoe.slice(1), third, guess, phase: 'result', pool: poolAfter, result };
}
