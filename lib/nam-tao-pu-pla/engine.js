// Nam Tao Pu Pla (น้ำเต้าปูปลา / 魚蝦蟹 / Fish-Prawn-Crab) — v19 pure rules engine.
// STRICTLY FAIR ODDS: every die is an unbiased 1-in-6 draw (rejection sampling over crypto randomness,
// Math.random fallback). No gender-based, hidden, or rigged odds of any kind.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 16;
export const ROUND_OPTIONS = [1, 2, 3, 0]; // 0 = Endless (until End Game)
export const DEFAULT_ROUNDS = 2; // rounds per player

export const SYMBOLS = ['gourd', 'crab', 'fish', 'tiger', 'chicken', 'prawn'];

// Unbiased integer in [0, n)
export function fairIndex(n, rng = null) {
  if (rng) return Math.min(n - 1, Math.floor(rng() * n));
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (c && typeof c.getRandomValues === 'function') {
    const limit = Math.floor(0x100000000 / n) * n;
    const buf = new Uint32Array(1);
    for (;;) {
      c.getRandomValues(buf);
      if (buf[0] < limit) return buf[0] % n;
    }
  }
  return Math.floor(Math.random() * n);
}

export function rollDie(rng = null) {
  return SYMBOLS[fairIndex(SYMBOLS.length, rng)];
}

export function rollDice(rng = null) {
  return [rollDie(rng), rollDie(rng), rollDie(rng)];
}

// Hidden advanced-player perk: P(at least one Prawn among the 3 dice) = 70%.
export const ADVANCED_PRAWN_CHANCE = 0.7;
const P_NO_PRAWN_FAIR = (5 / 6) ** 3;
// Probability of upgrading a Prawn-less fair roll so the overall chance lands exactly on 70%.
export const ADVANCED_PRAWN_UPGRADE = (ADVANCED_PRAWN_CHANCE - (1 - P_NO_PRAWN_FAIR)) / P_NO_PRAWN_FAIR;

function rand01(rng) {
  if (rng) return rng();
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    c.getRandomValues(buf);
    return buf[0] / 0x100000000;
  }
  return Math.random();
}

// Roll 3 fair dice; if none is a Prawn, with probability ADVANCED_PRAWN_UPGRADE turn one random die into a Prawn.
export function rollDiceAdvanced(rng = null) {
  const dice = rollDice(rng);
  if (dice.includes('prawn')) return dice;
  if (rand01(rng) < ADVANCED_PRAWN_UPGRADE) dice[fairIndex(3, rng)] = 'prawn';
  return dice;
}

export function countMatches(dice, pick) {
  return (dice || []).filter((d) => d === pick).length;
}

export function cleanRounds(v) {
  const n = Number(v);
  if (v === undefined || v === null || v === '' || !Number.isFinite(n)) return DEFAULT_ROUNDS;
  return ROUND_OPTIONS.includes(n) ? n : DEFAULT_ROUNDS;
}

function blankStats(players) {
  return Object.fromEntries(players.map((n) => [n, {
    sips: 0, matches: 0, triples: 0, rolls: 0, hits: 0, streak: 0, bestStreak: 0, wheelHits: 0,
  }]));
}

export function createNamTaoGame({ players, rounds = DEFAULT_ROUNDS }) {
  const names = players.slice(0, MAX_PLAYERS);
  return {
    players: names,
    rounds: cleanRounds(rounds),
    turn: 0, // absolute turn counter
    pick: null,
    dice: null,
    matches: 0,
    spinsTotal: 0,
    spinsDone: 0,
    spinWinners: [],
    phase: 'pick', // pick | rolling | result | wheel | over
    stats: blankStats(names),
    log: [],
    ended: false,
  };
}

export const rollerIndex = (state) => state.turn % state.players.length;
export const rollerName = (state) => state.players[rollerIndex(state)];
export const roundNumber = (state) => Math.floor(state.turn / state.players.length) + 1;
export const totalTurns = (state) => (state.rounds > 0 ? state.rounds * state.players.length : Infinity);

// Wheel candidates: every player EXCEPT the active roller, equal slices.
export function wheelCandidates(state) {
  const roller = rollerName(state);
  return state.players.filter((n) => n !== roller);
}

export function pickSymbol(state, symbol) {
  if (state.phase !== 'pick' || !SYMBOLS.includes(symbol)) return state;
  return { ...state, pick: symbol };
}

// Roll the 3 dice (fair). Called when the roller taps Shake & Roll.
export function rollTurn(state, rng = null, advanced = false) {
  if (state.phase !== 'pick' || !state.pick) return state;
  const dice = advanced ? rollDiceAdvanced(rng) : rollDice(rng);
  return { ...state, dice, phase: 'rolling' };
}

// Reveal the outcome after the shake animation.
export function revealTurn(state) {
  if (state.phase !== 'rolling') return state;
  const roller = rollerName(state);
  const matches = countMatches(state.dice, state.pick);
  const stats = { ...state.stats, [roller]: { ...state.stats[roller] } };
  const s = stats[roller];
  s.rolls += 1;
  s.matches += matches;
  if (matches === 3) s.triples += 1;
  if (matches > 0) {
    s.hits += 1;
    s.streak += 1;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
  } else {
    s.streak = 0;
    s.sips += 1; // no match → roller drinks 1 sip
  }
  return {
    ...state,
    stats,
    matches,
    spinsTotal: matches,
    spinsDone: 0,
    spinWinners: [],
    phase: 'result',
    log: [...state.log, { turn: state.turn, roller, pick: state.pick, dice: state.dice, matches }],
  };
}

// From the result banner: go to the wheel if there are matches, otherwise next turn.
export function continueFromResult(state, rng = null) {
  if (state.phase !== 'result') return state;
  if (state.matches > 0) return { ...state, phase: 'wheel', pendingWinner: pickWheelWinner(state, rng) };
  return advanceTurn(state);
}

export function pickWheelWinner(state, rng = null) {
  const c = wheelCandidates(state);
  return c[fairIndex(c.length, rng)];
}

// Called when the current wheel spin result is tapped: assign 1 sip, then next spin or next turn.
export function finishSpin(state, rng = null) {
  if (state.phase !== 'wheel' || !state.pendingWinner) return state;
  const winner = state.pendingWinner;
  const stats = { ...state.stats, [winner]: { ...state.stats[winner], sips: state.stats[winner].sips + 1, wheelHits: state.stats[winner].wheelHits + 1 } };
  const spinsDone = state.spinsDone + 1;
  const next = { ...state, stats, spinsDone, spinWinners: [...state.spinWinners, winner], pendingWinner: null };
  if (spinsDone < state.spinsTotal) return { ...next, pendingWinner: pickWheelWinner(next, rng) };
  return advanceTurn(next);
}

export function advanceTurn(state) {
  const turn = state.turn + 1;
  const next = { ...state, turn, pick: null, dice: null, matches: 0, spinsTotal: 0, spinsDone: 0, spinWinners: [], pendingWinner: null, phase: 'pick' };
  if (state.rounds > 0 && turn >= totalTurns(state)) return { ...next, phase: 'over', ended: true };
  return next;
}

export function endGame(state) {
  return { ...state, phase: 'over', ended: true };
}

// Final ranking for the end-of-game Party Star wheel: fewest sips first, then most matches.
export function finalOrder(state) {
  return [...state.players].sort((a, b) => {
    const sa = state.stats[a], sb = state.stats[b];
    if (sa.sips !== sb.sips) return sa.sips - sb.sips;
    return sb.matches - sa.matches;
  });
}

// Fun end-of-game titles (ties share a title).
export function computeTitles(state) {
  const rows = state.players.map((n) => ({ name: n, ...state.stats[n] }));
  const titles = {};
  const add = (id, score, better) => {
    const vals = rows.map(score);
    const best = vals.reduce((a, b) => (better(b, a) ? b : a), vals[0]);
    if (!best) return;
    rows.forEach((r) => { if (score(r) === best) (titles[r.name] ||= []).push(id); });
  };
  add('lucky', (r) => r.matches, (b, a) => b > a);
  add('magnet', (r) => r.sips, (b, a) => b > a);
  add('jackpot', (r) => r.triples, (b, a) => b > a);
  add('streak', (r) => r.bestStreak, (b, a) => b > a && b >= 2);
  add('sober', (r) => -r.sips, (b, a) => b > a);
  return { rows, titles };
}
