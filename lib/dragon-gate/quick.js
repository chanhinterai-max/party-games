// v20.3 Dragon Gate QUICK START: pass the phone, guess the third card (Miss / Goal / Post).
// No bets, no chicken out, no names, no player count. The whiskey pool is counted in portions;
// every glass holds GLASS_SIZE portions, and the next portion starts a new glass.
import { RANKS, SUITS, rankValue, isRed, SUIT_GLYPH, classifyGate } from './engine.js';

export const GLASS_SIZE = 10;
export const QUICK_DECKS = 2;
export const GUESSES = ['miss', 'goal', 'post'];

export function newShoe(rng = Math.random) {
  const shoe = [];
  for (let d = 0; d < QUICK_DECKS; d++) for (const s of SUITS) for (const r of RANKS) {
    shoe.push({ rank: r, suit: s, value: rankValue(r), red: isRed(s), glyph: SUIT_GLYPH[s], label: r });
  }
  for (let i = shoe.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; }
  return shoe;
}

export function createQuickGate() {
  return { pool: 0, shoe: [], posts: null, third: null, guess: null, phase: 'guess', result: null, hand: 0, reshuffled: false };
}

// A Goal is only possible when the gate cards are at least 2 ranks apart. Equal or consecutive
// gate cards are re-dealt (same handling idea as the named game's High/Low switch, but here the
// player always guesses one of the three outcomes, so every hand keeps all three possible).
export const gateHasGoal = (a, b) => Math.abs(a.value - b.value) >= 2;

export function dealHand(g, rng = Math.random) {
  let shoe = g.shoe ? g.shoe.slice() : [];
  let reshuffled = false;
  let posts = null;
  for (let guard = 0; guard < 400; guard++) {
    if (shoe.length < 3) { shoe = newShoe(rng); reshuffled = g.hand > 0; }
    const a = shoe[0], b = shoe[1];
    if (gateHasGoal(a, b)) { posts = [a, b]; shoe = shoe.slice(2); break; }
    shoe = shoe.slice(2); // put the unusable pair aside; it returns on the next shuffle
  }
  if (!posts) { const s = newShoe(rng); posts = [s.find((c) => c.value === 2) || s[0], s.find((c) => c.value === 9) || s[1]]; shoe = s.filter((c) => c !== posts[0] && c !== posts[1]); }
  return { ...g, shoe, posts, third: null, guess: null, phase: 'guess', result: null, hand: g.hand + 1, reshuffled };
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
// Any bottoms up empties the pool.
export function guessCard(g, guess, rng = Math.random) {
  if (g.phase !== 'guess' || !g.posts || !GUESSES.includes(guess)) return g;
  let shoe = g.shoe;
  if (!shoe.length) shoe = newShoe(rng);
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
  if (kind === 'bottomsNext' || kind === 'bottomsSelf') poolAfter = 0;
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
