// Dragon Gate (射龍門) — shared rules + state machine (server + tests).
// Private fields (pile, discard, blessed) must be stripped before a phone sees the state.
// Quiet blessed perks never set a public "rerolled" / "stepped" flag.

export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_GLYPH = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const MIN_PLAYERS = 2, MAX_PLAYERS = 16;
export const MIN_DECKS = 2, MAX_DECKS = 4;
export const MIN_POT = 20;
export const DEFAULT_ANTE = 20;
export const MIN_BET = 20;
export const BET_STEP = 20; // bets move in 20s; only All in may be an odd exact max
export const SIP_COINS = 20;
export const BLESSED_REROLL = 0.30;
export const BLESSED_STEP = 0.20;

export const rankValue = (rank) => RANKS.indexOf(rank) + 1; // A=1 … K=13
export const isRed = (suit) => suit === 'H' || suit === 'D';

export function defaultDecks(n) {
  return n <= 6 ? 2 : 3;
}
// Starting coins: setup dropdown 100–1500 in steps of 100, default 500 for any table size.
export const DEFAULT_BANKROLL = 500;
export const BANKROLL_MIN = 100, BANKROLL_MAX = 1500, BANKROLL_STEP = 100;
export const BANKROLL_OPTIONS = Array.from({ length: (BANKROLL_MAX - BANKROLL_MIN) / BANKROLL_STEP + 1 }, (_, i) => BANKROLL_MIN + i * BANKROLL_STEP);
export function defaultBankroll() {
  return DEFAULT_BANKROLL;
}
// Anything not an integer multiple of 100 in 100–1500 falls back to 500.
export function cleanBankroll(v) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return Number.isInteger(n) && n >= BANKROLL_MIN && n <= BANKROLL_MAX && n % BANKROLL_STEP === 0 ? n : DEFAULT_BANKROLL;
}

export function card(rank, suit, deck = 0) {
  return { rank, suit, deck, value: rankValue(rank), red: isRed(suit), glyph: SUIT_GLYPH[suit], label: `${rank}${SUIT_GLYPH[suit]}` };
}

export function makeDeck(nDecks) {
  const n = clampInt(nDecks, MIN_DECKS, MAX_DECKS);
  const out = [];
  for (let d = 0; d < n; d++) for (const s of SUITS) for (const r of RANKS) out.push(card(r, s, d));
  return out;
}

export function shuffle(cards, rng) {
  const a = cards.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cryptoRng() {
  const buf = new Uint32Array(1);
  const c = globalThis.crypto;
  return () => {
    c.getRandomValues(buf);
    return buf[0] / 4294967296;
  };
}

export const isPair = (a, b) => a.value === b.value;
export const isConsecutive = (a, b) => Math.abs(a.value - b.value) === 1;
export const isHighLowPosts = (a, b) => isPair(a, b) || isConsecutive(a, b);

// Gate: third strictly between the posts → goal; equal to a post → x2; otherwise missed.
export function classifyGate(postA, postB, third) {
  const lo = Math.min(postA.value, postB.value);
  const hi = Math.max(postA.value, postB.value);
  const t = third.value;
  if (t === lo || t === hi) return 'x2';
  if (t > lo && t < hi) return 'goal';
  return 'missed';
}

// High/Low (pair or consecutive posts): match either post → x3; high = above the higher post; low = below the lower.
export function classifyHighLow(postA, postB, third, guess) {
  const lo = Math.min(postA.value, postB.value);
  const hi = Math.max(postA.value, postB.value);
  const t = third.value;
  if (t === lo || t === hi) return 'x3';
  if (guess === 'high') return t > hi ? 'goal' : 'missed';
  if (guess === 'low') return t < lo ? 'goal' : 'missed';
  throw new Error('guess must be high or low');
}

export const isLoss = (outcome) => outcome === 'missed' || outcome === 'x2' || outcome === 'x3';
export const lossMult = (outcome) => (outcome === 'x3' ? 3 : outcome === 'x2' ? 2 : outcome === 'missed' ? 1 : 0);
export const flashOf = (outcome) => ({ goal: 'GOAL!', chicken: 'CHICKEN OUT!', missed: 'MISSED!', x2: 'X2 LOST!', x3: 'X3 LOST!' }[outcome] || null);

// v15.3: max bet = min(player's coins, current pot). Steps of 20, min 20 (or the whole lower amount when < 20).
export function betBounds(pot, coins) {
  const max = Math.max(0, Math.min(Math.floor(pot || 0), Math.floor(coins || 0)));
  const min = max === 0 ? 0 : Math.min(MIN_BET, max);
  return { min, max };
}

// Server rule: a bet is a multiple of 20 (rounded DOWN), or exactly the max (All in), never below min.
export function clampBet(amount, pot, coins) {
  const { min, max } = betBounds(pot, coins);
  const n = Math.floor(Number(amount));
  if (!Number.isFinite(n)) return min;
  if (n >= max) return max;
  const r = Math.floor(n / BET_STEP) * BET_STEP;
  return Math.max(min, r);
}
export const allInBet = (pot, coins) => betBounds(pot, coins).max;
// Stepper: ±20 snapping to multiples of 20; stepping down from an odd All-in max lands on the multiple below.
export function stepBet(current, dir, pot, coins) {
  const { min, max } = betBounds(pot, coins);
  if (max <= 0) return 0;
  const base = Math.floor(current / BET_STEP) * BET_STEP;
  if (dir > 0) return clampBet(base + BET_STEP, pot, coins);
  const down = current > base ? base : base - BET_STEP;
  return Math.max(min, clampBet(down, pot, coins));
}

export const coinsToSips = (coins) => Math.ceil(Math.max(0, coins) / SIP_COINS);
export const halfOff = (owed) => Math.ceil(Math.max(0, owed) / 2); // pot's favour

export const LUCK_IDS = ['all-clear', 'half-off', 'sips', 'double-sips', 'double-pay', 'toast'];
export const LUCK_LABELS = {
  'all-clear': 'All clear',
  'half-off': 'Half off',
  sips: 'Pay in sips',
  'double-sips': 'Double sips',
  'double-pay': 'Double the coins',
  toast: 'Table toast',
};
// Normal: all-clear and double-pay are the rare slices. Star: visibly kinder (more all-clear / sips / toast, less double-pay).
export const LUCK_WEIGHTS = {
  normal: { 'all-clear': 8, 'half-off': 22, sips: 22, 'double-sips': 16, 'double-pay': 10, toast: 22 },
  star: { 'all-clear': 18, 'half-off': 16, sips: 26, 'double-sips': 18, 'double-pay': 4, toast: 18 },
};

export function luckSlices(kind = 'normal') {
  const w = LUCK_WEIGHTS[kind] || LUCK_WEIGHTS.normal;
  const sum = LUCK_IDS.reduce((a, id) => a + w[id], 0);
  return LUCK_IDS.map((id) => ({ id, label: LUCK_LABELS[id], weight: w[id], pct: Math.round((w[id] / sum) * 1000) / 10 }));
}

export function pickLuck(slices, u) {
  const sum = slices.reduce((a, s) => a + s.weight, 0);
  let x = u * sum;
  for (const s of slices) {
    if (x < s.weight) return s.id;
    x -= s.weight;
  }
  return slices[slices.length - 1].id;
}

export function applyLuck(id, owed, coins) {
  const cap = (n) => Math.min(Math.max(0, coins), n);
  switch (id) {
    case 'all-clear': return { coinsPaid: 0, sips: 0, toast: false };
    case 'half-off': return { coinsPaid: cap(halfOff(owed)), sips: 0, toast: false };
    case 'sips': return { coinsPaid: 0, sips: coinsToSips(owed), toast: false };
    case 'double-sips': return { coinsPaid: 0, sips: coinsToSips(owed) * 2, toast: false };
    case 'double-pay': return { coinsPaid: cap(owed * 2), sips: 0, toast: false };
    case 'toast': return { coinsPaid: 0, sips: 0, toast: true };
    default: throw new Error('unknown luck slice');
  }
}

// Quiet blessed: 30% chance to redraw a losing third card once (reroll stands even if it still loses).
export function shouldReroll(isBlessed, outcome, rng) {
  return !!isBlessed && isLoss(outcome) && rng() < BLESSED_REROLL;
}
// Quiet blessed: 20% chance to step X3→X2 or X2→missed. Banner follows the charged outcome; no flag is set.
export function stepDown(isBlessed, outcome, rng) {
  if (!isBlessed || (outcome !== 'x2' && outcome !== 'x3')) return outcome;
  if (rng() >= BLESSED_STEP) return outcome;
  return outcome === 'x3' ? 'x2' : 'missed';
}

export function ranking(names, coins) {
  return names.slice().sort((a, b) => (coins[b] - coins[a]) || (names.indexOf(a) - names.indexOf(b)));
}

export function activeNames(state) {
  return state.names.filter((n) => state.coins[n] > 0);
}

function clampInt(v, lo, hi) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

function take(state, n, rng) {
  if (state.pile.length < n) {
    state.pile = shuffle(state.pile.concat(state.discard), rng);
    state.discard = [];
    state.shuffles = (state.shuffles || 0) + 1; // used-cards view resets here
  }
  if (state.pile.length < n) throw new Error('Not enough cards');
  return state.pile.splice(0, n);
}

function discardTable(state) {
  for (const c of [...(state.posts || []), state.third].filter(Boolean)) state.discard.push(c);
  state.posts = null;
  state.third = null;
}

function collectAnte(state) {
  const paid = {};
  let added = 0;
  for (const n of state.names) {
    const have = state.coins[n] || 0;
    if (have <= 0) { paid[n] = 0; continue; }
    const give = Math.min(state.ante, have);
    state.coins[n] = have - give;
    paid[n] = give;
    added += give;
  }
  state.pot += added;
  state.starShotUsed = false;
  state.refill = { paid, pot: state.pot, ante: state.ante };
  return added;
}

function nextIndex(state, from) {
  const n = state.names.length;
  for (let i = 1; i <= n; i++) {
    const ix = (from + i) % n;
    if (state.coins[state.names[ix]] > 0) return ix;
  }
  return -1;
}

// v15.2: the game ends as soon as ANY player's balance hits 0 — that player drinks (state.drinkers).
function checkOver(state) {
  const broke = state.names.filter((n) => (state.coins[n] || 0) <= 0);
  if (broke.length) {
    state.phase = 'over';
    state.drinkers = broke;
    state.order = ranking(state.names, state.coins);
    return true;
  }
  return false;
}

function dealPosts(state, rng) {
  if (checkOver(state)) return;
  const ix = state.coins[state.names[state.currentIndex]] > 0 ? state.currentIndex : nextIndex(state, state.currentIndex - 1);
  if (ix < 0) { checkOver(state); return; }
  state.currentIndex = ix;
  discardTable(state);
  const posts = take(state, 2, rng);
  state.posts = posts;
  state.mode = isHighLowPosts(posts[0], posts[1]) ? 'highlow' : 'gate';
  state.third = null;
  state.bet = null;
  state.guess = null;
  state.outcome = null;
  state.owed = 0;
  state.paid = null;
  state.allIn = false;
  state.luck = null;
  state.sips = null;
  state.flash = null;
  state.starShotOffered = false;
  state.phase = 'bet';
  const name = state.names[state.currentIndex];
  const { min, max } = betBounds(state.pot, state.coins[name]);
  state.betMin = min;
  state.betMax = max;
}

function offerLossFollowup(state) {
  const name = state.names[state.currentIndex];
  const canStar = !!state.starName && state.starName === name && !state.starShotUsed && !state.starShotOffered;
  if (canStar) {
    state.phase = 'star-shot';
    state.starShotOffered = true;
    return;
  }
  state.phase = 'luck';
}

function settleWin(state) {
  const name = state.names[state.currentIndex];
  const takeAmt = Math.min(state.bet, state.pot);
  state.pot -= takeAmt;
  state.coins[name] += takeAmt;
  state.paid = -takeAmt;
  state.allIn = false;
  state.phase = 'result';
  state.flash = flashOf('goal');
  state.outcome = 'goal';
  if (state.pot === 0 && !checkOver(state)) {
    collectAnte(state);
    checkOver(state);
  } else {
    state.refill = null;
    checkOver(state);
  }
}

function settleLoss(state, coinsPaid, sips, toast, luckId) {
  const name = state.names[state.currentIndex];
  const have = state.coins[name];
  const pay = Math.min(have, Math.max(0, coinsPaid));
  state.coins[name] = have - pay;
  state.pot += pay;
  state.paid = pay;
  state.allIn = pay < coinsPaid || (coinsPaid > 0 && state.coins[name] === 0 && pay === have);
  state.sips = toast ? { all: true, count: 1, reason: 'table-toast' } : sips > 0 ? { player: name, count: sips, reason: luckId || 'sips' } : null;
  if (luckId) state.luck = { id: luckId, label: LUCK_LABELS[luckId], ...applyLuck(luckId, state.owed, have), coinsPaid: pay, sips, toast };
  state.phase = 'result';
  state.flash = flashOf(state.outcome);
  state.refill = null;
  checkOver(state);
}

function resolveWith(state, third, rng) {
  const [a, b] = state.posts;
  const name = state.names[state.currentIndex];
  const quiet = state.blessed.has(name);
  let card3 = third;
  let outcome = state.mode === 'highlow' ? classifyHighLow(a, b, card3, state.guess) : classifyGate(a, b, card3);
  if (shouldReroll(quiet, outcome, rng)) {
    state.discard.push(card3);
    card3 = take(state, 1, rng)[0];
    outcome = state.mode === 'highlow' ? classifyHighLow(a, b, card3, state.guess) : classifyGate(a, b, card3);
  }
  outcome = stepDown(quiet, outcome, rng);
  state.third = card3;
  state.outcome = outcome;
  state.flash = flashOf(outcome);
  if (outcome === 'goal') {
    settleWin(state);
    return;
  }
  const have = state.coins[name];
  state.owed = Math.min(have, state.bet * lossMult(outcome));
  offerLossFollowup(state);
}

export function createGame({ names, genders = {}, decks, ante = DEFAULT_ANTE, bankroll, starName = null, blessedNames = [], rng }) {
  if (!Array.isArray(names) || names.length < MIN_PLAYERS || names.length > MAX_PLAYERS) throw new Error('Need 2–16 players');
  const nDecks = clampInt(decks ?? defaultDecks(names.length), MIN_DECKS, MAX_DECKS);
  const startCoins = cleanBankroll(bankroll);
  const anteAmt = Math.max(1, Math.floor(Number(ante) || DEFAULT_ANTE));
  const state = {
    names: names.slice(),
    genders: { ...genders },
    decks: nDecks,
    ante: anteAmt,
    bankroll: startCoins,
    coins: Object.fromEntries(names.map((n) => [n, startCoins])),
    pot: 0,
    currentIndex: 0,
    phase: 'bet',
    posts: null,
    third: null,
    mode: 'gate',
    bet: null,
    guess: null,
    outcome: null,
    owed: 0,
    paid: null,
    allIn: false,
    luck: null,
    sips: null,
    flash: null,
    refill: null,
    starName: starName || null,
    blessed: new Set(blessedNames || []),
    starShotUsed: false,
    starShotOffered: false,
    pile: shuffle(makeDeck(nDecks), rng),
    discard: [],
    order: null,
    betMin: 0,
    betMax: 0,
  };
  collectAnte(state);
  // Opening pot must not start below MIN_POT when the table can cover it (default ante already guarantees this).
  if (state.pot < MIN_POT) {
    const need = MIN_POT - state.pot;
    let left = need;
    for (const n of state.names) {
      if (left <= 0) break;
      const extra = Math.min(state.coins[n], left);
      if (extra > 0) {
        state.coins[n] -= extra;
        state.pot += extra;
        state.refill.paid[n] = (state.refill.paid[n] || 0) + extra;
        left -= extra;
      }
    }
    state.refill.pot = state.pot;
  }
  // Opening ante is not a mid-game "pot emptied" refill — don't flash that banner on the first result.
  state.refill = null;
  dealPosts(state, rng);
  return state;
}

export function act(state, action, rng) {
  const type = action?.type;
  if (state.phase === 'over' && type !== 'end') return state;
  if (type === 'end') {
    state.phase = 'over';
    state.order = ranking(state.names, state.coins);
    return state;
  }
  if (type === 'chicken') {
    if (state.phase !== 'bet') throw new Error('Cannot chicken out now');
    state.outcome = 'chicken';
    state.flash = flashOf('chicken');
    state.bet = 0;
    state.owed = 0;
    state.paid = 0;
    state.phase = 'result';
    state.refill = null;
    return state;
  }
  if (type === 'bet') {
    if (state.phase !== 'bet') throw new Error('Cannot bet now');
    const name = state.names[state.currentIndex];
    const amount = clampBet(action.amount, state.pot, state.coins[name]);
    if (amount <= 0) throw new Error('Nothing to bet');
    if (state.mode === 'highlow') {
      if (action.guess !== 'high' && action.guess !== 'low') throw new Error('Guess high or low');
      state.guess = action.guess;
    } else {
      state.guess = null;
    }
    state.bet = amount;
    resolveWith(state, take(state, 1, rng)[0], rng);
    return state;
  }
  if (type === 'star-shot') {
    if (state.phase !== 'star-shot') throw new Error('No Star shot now');
    state.starShotUsed = true;
    if (state.third) state.discard.push(state.third);
    // The replacement card stands as-is (no second blessed pass).
    const card3 = take(state, 1, rng)[0];
    const [a, b] = state.posts;
    const outcome = state.mode === 'highlow' ? classifyHighLow(a, b, card3, state.guess) : classifyGate(a, b, card3);
    state.third = card3;
    state.outcome = outcome;
    state.flash = flashOf(outcome);
    if (outcome === 'goal') {
      settleWin(state);
    } else {
      const name = state.names[state.currentIndex];
      state.owed = Math.min(state.coins[name], state.bet * lossMult(outcome));
      state.phase = 'luck';
    }
    return state;
  }
  if (type === 'skip-star-shot') {
    if (state.phase !== 'star-shot') throw new Error('No Star shot now');
    state.phase = 'luck';
    return state;
  }
  if (type === 'luck') {
    if (state.phase !== 'luck') throw new Error('No luck spin now');
    const name = state.names[state.currentIndex];
    const kind = state.starName && state.starName === name ? 'star' : 'normal';
    const slices = luckSlices(kind);
    const id = pickLuck(slices, rng());
    const have = state.coins[name];
    const r = applyLuck(id, state.owed, have);
    settleLoss(state, r.coinsPaid, r.sips, r.toast, id);
    return state;
  }
  if (type === 'skip-luck') {
    if (state.phase !== 'luck') throw new Error('No luck spin now');
    settleLoss(state, state.owed, 0, false, null);
    return state;
  }
  if (type === 'next') {
    if (state.phase !== 'result') throw new Error('Turn is not finished');
    if (checkOver(state)) return state;
    const from = state.currentIndex;
    const ix = nextIndex(state, from);
    if (ix < 0) { checkOver(state); return state; }
    state.currentIndex = ix;
    dealPosts(state, rng);
    return state;
  }
  throw new Error('Unknown action');
}

// What the phone is allowed to see. Never includes pile, discard, blessed, or a reroll/step flag.
export function publicView(state) {
  const name = state.names[state.currentIndex] || null;
  const { min, max } = name ? betBounds(state.pot, state.coins[name] || 0) : { min: 0, max: 0 };
  return {
    players: state.names.slice(),
    genders: { ...state.genders },
    coins: { ...state.coins },
    pot: state.pot,
    ante: state.ante,
    decks: state.decks,
    bankroll: state.bankroll,
    current: name,
    phase: state.phase,
    posts: state.posts,
    third: state.third,
    mode: state.mode,
    bet: state.bet,
    guess: state.guess,
    outcome: state.outcome,
    owed: state.owed,
    paid: state.paid,
    allIn: state.allIn,
    luck: state.luck,
    luckSlices: state.phase === 'luck' ? luckSlices(state.starName && state.starName === name ? 'star' : 'normal') : null,
    luckKind: state.phase === 'luck' ? (state.starName && state.starName === name ? 'star' : 'normal') : null,
    sips: state.sips,
    flash: state.flash,
    refill: state.refill,
    out: state.names.filter((n) => (state.coins[n] || 0) <= 0),
    drinkers: state.phase === 'over' ? (state.drinkers || []) : [],
    betMin: state.phase === 'bet' ? min : state.betMin,
    betMax: state.phase === 'bet' ? max : state.betMax,
    starShotAvailable: state.phase === 'star-shot',
    over: state.phase === 'over',
    order: state.order,
  };
}

// v15.3 USED-CARDS view (advanced session only — the API adds it, never publicView): per rank A..K how many have
// been dealt since the last reshuffle (= every card not in the draw pile, incl. the table) and how many remain.
export function usedCards(state) {
  const total = state.decks * 4;
  const left = new Array(13).fill(0);
  for (const c of state.pile) left[rankValue(c.rank) - 1] += 1;
  return {
    ranks: RANKS.map((rank, i) => ({ rank, dealt: total - left[i], left: left[i] })),
    pile: state.pile.length,
    total: state.decks * 52,
    shuffles: state.shuffles || 0,
  };
}

// Serialize private state for the sealed ticket / room row (Set → array).
// v15.2 COMPACT shoe: each card in pile/discard = 1 byte (deck*52 + suit*13 + rank), base64 → a 4-deck shoe is
// ~280 chars instead of ~30 KB of card objects (the old ticket overflowed the action route's body limit).
export const cardCode = (c) => (c.deck || 0) * 52 + SUITS.indexOf(c.suit) * 13 + (rankValue(c.rank) - 1);
export function cardFromCode(code) {
  const deck = Math.floor(code / 52), r = code % 52;
  return card(RANKS[r % 13], SUITS[Math.floor(r / 13)], deck);
}
const packCards = (cards) => (typeof Buffer !== 'undefined' ? Buffer.from(cards.map(cardCode)).toString('base64') : btoa(String.fromCharCode(...cards.map(cardCode))));
const unpackCards = (s) => {
  if (Array.isArray(s)) return s; // tolerate the old object form
  if (typeof s !== 'string' || !s) return [];
  const bytes = typeof Buffer !== 'undefined' ? [...Buffer.from(s, 'base64')] : [...atob(s)].map((ch) => ch.charCodeAt(0));
  return bytes.map(cardFromCode);
};
const packOne = (c) => (c ? cardCode(c) : null);
const unpackOne = (x) => (x == null ? null : typeof x === 'number' ? cardFromCode(x) : x);
export function dumpState(state) {
  return {
    ...state,
    blessed: [...state.blessed],
    pile: packCards(state.pile),
    discard: packCards(state.discard),
    posts: state.posts ? state.posts.map(packOne) : null,
    third: packOne(state.third),
  };
}
export function loadState(raw) {
  return {
    ...raw,
    blessed: new Set(raw.blessed || []),
    pile: unpackCards(raw.pile),
    discard: unpackCards(raw.discard),
    posts: Array.isArray(raw.posts) ? raw.posts.map(unpackOne) : null,
    third: unpackOne(raw.third),
  };
}
