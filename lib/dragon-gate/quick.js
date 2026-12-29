// v20.2 Dragon Gate QUICK START: pass-the-phone with a growing sip pot. No names, no player count.
// The person holding the phone is the player. Two gate cards, a bet in sips (1..pot) or Pass.
import { RANKS, SUITS, rankValue, isRed, SUIT_GLYPH, classifyGate } from './engine.js';

export const POT_START = 3;
export const QUICK_DECKS = 2;

export function newShoe(rng = Math.random) {
  const shoe = [];
  for (let d = 0; d < QUICK_DECKS; d++) for (const s of SUITS) for (const r of RANKS) {
    shoe.push({ rank: r, suit: s, value: rankValue(r), red: isRed(s), glyph: SUIT_GLYPH[s], label: r });
  }
  for (let i = shoe.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [shoe[i], shoe[j]] = [shoe[j], shoe[i]]; }
  return shoe;
}

export function createQuickGate() {
  return { pot: POT_START, shoe: [], posts: null, third: null, bet: 1, phase: 'bet', result: null, hand: 0, reshuffled: false };
}

// Deal two gate cards (face up). Reshuffle a fresh shoe when fewer than 3 cards remain.
export function dealHand(g, rng = Math.random) {
  let shoe = g.shoe;
  let reshuffled = false;
  if (!shoe || shoe.length < 3) { shoe = newShoe(rng); reshuffled = g.hand > 0; }
  const posts = [shoe[0], shoe[1]];
  return { ...g, shoe: shoe.slice(2), posts, third: null, bet: 1, phase: 'bet', result: null, hand: g.hand + 1, reshuffled };
}

export function setBet(g, bet) {
  if (g.phase !== 'bet') return g;
  const b = Math.max(1, Math.min(g.pot, Math.round(bet)));
  return { ...g, bet: b };
}

export function passHand(g) {
  if (g.phase !== 'bet') return g;
  return { ...g, phase: 'result', result: { kind: 'pass', bet: 0, drink: 0, potBefore: g.pot, potAfter: g.pot } };
}

// Reveal the third card and settle.
export function shoot(g, rng = Math.random) {
  if (g.phase !== 'bet' || !g.posts) return g;
  let shoe = g.shoe;
  if (!shoe.length) shoe = newShoe(rng);
  const third = shoe[0];
  const outcome = classifyGate(g.posts[0], g.posts[1], third); // goal | missed | x2
  const bet = g.bet;
  const potBefore = g.pot;
  let potAfter = potBefore;
  let result;
  if (outcome === 'goal') {
    const all = bet >= potBefore;
    potAfter = all ? POT_START : potBefore;
    result = { kind: 'win', bet, drink: 0, give: all ? potBefore : bet, all, potBefore, potAfter };
  } else if (outcome === 'x2') {
    potAfter = potBefore + bet * 2;
    result = { kind: 'post', bet, drink: bet * 2, potBefore, potAfter };
  } else {
    potAfter = potBefore + bet;
    result = { kind: 'out', bet, drink: bet, potBefore, potAfter };
  }
  return { ...g, shoe: shoe.slice(1), third, phase: 'result', pot: potAfter, result };
}
