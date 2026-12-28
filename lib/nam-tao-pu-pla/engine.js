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

// Hidden advanced-player perk (admin-configurable): the chance that at least one of the 3 dice shows the
// favoured icon. Defaults: Prawn at 70%. A chance at or below the fair ~42.1% means fair dice.
export const ADVANCED_FAV_ICON_DEFAULT = 'prawn';
export const ADVANCED_FAV_CHANCE_DEFAULT = 70;
export const ADVANCED_PRAWN_CHANCE = 0.7;
export const FAIR_ANY_CHANCE = 1 - (5 / 6) ** 3; // ≈ 0.4213

export function cleanFavConfig(cfg) {
  const icon = SYMBOLS.includes(cfg?.icon) ? cfg.icon : ADVANCED_FAV_ICON_DEFAULT;
  let chance = Number(cfg?.chance);
  if (!Number.isFinite(chance)) chance = ADVANCED_FAV_CHANCE_DEFAULT;
  chance = Math.max(0, Math.min(100, Math.round(chance)));
  return { icon, chance };
}

// Probability of upgrading a roll that lacks the favoured icon so the overall chance lands on `chance`%.
export function favUpgradeProb(chance) {
  const target = cleanFavConfig({ chance }).chance / 100;
  if (target <= FAIR_ANY_CHANCE) return 0;
  return Math.min(1, (target - FAIR_ANY_CHANCE) / (1 - FAIR_ANY_CHANCE));
}
export const ADVANCED_PRAWN_UPGRADE = favUpgradeProb(ADVANCED_FAV_CHANCE_DEFAULT);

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

// Roll 3 fair dice; if none shows the favoured icon, with the upgrade probability turn one random die into it.
export function rollDiceAdvanced(rng = null, cfg = null) {
  const { icon, chance } = cleanFavConfig(cfg || {});
  const dice = rollDice(rng);
  if (dice.includes(icon)) return dice;
  const up = favUpgradeProb(chance);
  if (up > 0 && rand01(rng) < up) dice[fairIndex(3, rng)] = icon;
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
    sips: 0, bottoms: 0, matches: 0, triples: 0, rolls: 0, hits: 0, streak: 0, bestStreak: 0, wheelHits: 0,
  }]));
}

// v19.7 unified match rule (no setup choice):
//   1 match → 1 spin × 1 sip | 2 matches (เบิ้ล) → 2 spins × bottoms up each
//   3 matches (ตอง) → no spin: every player except the roller does bottoms up immediately.
// Bottoms up counts as this many sips on the scoreboard, plus a bottoms-up tally.
export const BOTTOMS_UP_SIPS = 3;
// v20.1 miss tiers (matches === 0): look at how many dice show the same face.
//   all different → roller drinks 1 sip | a double of another icon → roller drinks 2 sips
//   a triple of another icon (wrong triple) → roller does bottoms up.
export function missTier(dice) {
  const freq = {};
  for (const d of dice || []) freq[d] = (freq[d] || 0) + 1;
  const maxSame = Math.max(0, ...Object.values(freq));
  if (maxSame >= 3) return { missKind: 'triple', maxSame, rollerSips: BOTTOMS_UP_SIPS, rollerBottomsUp: true };
  if (maxSame === 2) return { missKind: 'double', maxSame, rollerSips: 2, rollerBottomsUp: false };
  return { missKind: 'single', maxSame, rollerSips: 1, rollerBottomsUp: false };
}

export const spinsForMatches = (m) => (m >= 3 ? 0 : Math.max(0, m || 0));
export const picksForMatches = (m) => (m >= 3 ? 0 : Math.max(0, m || 0));

export function createNamTaoGame({ players, rounds = DEFAULT_ROUNDS }) {
  const names = players.slice(0, MAX_PLAYERS);
  return {
    players: names,
    rounds: cleanRounds(rounds),
    turn: 0, // absolute turn counter
    pick: null,
    dice: null,
    matches: 0,
    missKind: null,
    spinsTotal: 0,
    spinsDone: 0,
    spinWinners: [],
    phase: 'pick', // pick | rolling | result | wheel | choose | over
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

export function rollTurn(state, rng = null, advanced = false, favCfg = null) {
  if (state.phase !== 'pick' || !state.pick) return state;
  const dice = advanced ? rollDiceAdvanced(rng, favCfg) : rollDice(rng);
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
  if (matches >= 3) {
    // triple jackpot: everyone except the roller bottoms up, right away
    for (const n of state.players) {
      if (n === roller) continue;
      stats[n] = { ...stats[n], sips: stats[n].sips + BOTTOMS_UP_SIPS, bottoms: (stats[n].bottoms || 0) + 1 };
    }
  }
  if (matches > 0) {
    s.hits += 1;
    s.streak += 1;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
  } else {
    s.streak = 0;
    const miss = missTier(state.dice);
    s.sips += miss.rollerSips; // v20.1: 1 sip / double 2 sips / wrong triple bottoms up
    if (miss.rollerBottomsUp) s.bottoms = (s.bottoms || 0) + 1;
  }
  return {
    ...state,
    stats,
    matches,
    missKind: matches === 0 ? missTier(state.dice).missKind : null,
    spinsTotal: spinsForMatches(matches),
    spinsDone: 0,
    spinWinners: [],
    phase: 'result',
    log: [...state.log, { turn: state.turn, roller, pick: state.pick, dice: state.dice, matches, ...(matches === 0 ? { missKind: missTier(state.dice).missKind } : {}) }],
  };
}

// Penalty for EACH chosen drinker of a win: 1 match → 1 sip; 2 matches → bottoms up (หมดแก้ว).
// (3 matches are handled at reveal: everyone except the roller bottoms up.)
export function winPenalty(state) {
  const m = state.matches || 0;
  if (m >= 2) return { sips: BOTTOMS_UP_SIPS, bottomsUp: true, kind: 'bottoms_up' };
  return { sips: 1, bottomsUp: false, kind: 'sip' };
}

function applyPenalty(stats, name, pen, wheel) {
  const cur = stats[name];
  return { ...stats, [name]: { ...cur, sips: cur.sips + pen.sips, bottoms: (cur.bottoms || 0) + (pen.bottomsUp ? 1 : 0), wheelHits: cur.wheelHits + (wheel ? 1 : 0) } };
}

// Winner option "Drink & Choose": the roller drinks 1 sip, then directly picks who drinks
// (1 pick per match; each pick drinks the per-person penalty for that result).
export function chooseDrinkMode(state) {
  if (state.phase !== 'result' || !(state.matches > 0) || state.matches >= 3) return state;
  const roller = rollerName(state);
  const stats = { ...state.stats, [roller]: { ...state.stats[roller], sips: state.stats[roller].sips + 1 } };
  return { ...state, stats, phase: 'choose', picksDone: 0, chosenDrinks: [], pendingWinner: null };
}

// Roller taps another player: that player drinks 1 sip. Same player may be picked again for later matches.
export function assignDrink(state, name) {
  if (state.phase !== 'choose') return state;
  if (!wheelCandidates(state).includes(name)) return state;
  const stats = applyPenalty(state.stats, name, winPenalty(state), false);
  const picksDone = (state.picksDone || 0) + 1;
  const next = { ...state, stats, picksDone, chosenDrinks: [...(state.chosenDrinks || []), name] };
  if (picksDone < picksForMatches(state.matches)) return next;
  return advanceTurn(next);
}

// From the result banner: go to the wheel if there are matches, otherwise next turn.
export function continueFromResult(state, rng = null) {
  if (state.phase !== 'result') return state;
  if (state.matches > 0 && state.matches < 3) return { ...state, phase: 'wheel', pendingWinner: pickWheelWinner(state, rng) };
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
  const stats = applyPenalty(state.stats, winner, winPenalty(state), true);
  const spinsDone = state.spinsDone + 1;
  const next = { ...state, stats, spinsDone, spinWinners: [...state.spinWinners, winner], pendingWinner: null };
  if (spinsDone < state.spinsTotal) return { ...next, pendingWinner: pickWheelWinner(next, rng) };
  return advanceTurn(next);
}

export function advanceTurn(state) {
  const turn = state.turn + 1;
  const next = { ...state, turn, pick: null, dice: null, matches: 0, missKind: null, spinsTotal: 0, spinsDone: 0, spinWinners: [], pendingWinner: null, pendingQuick: null, phase: 'pick' };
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

// ---------- Quick Start (no names): seats around a round table ----------
// Seats are 0..N-1 in clockwise order. The roller is the current seat.
// dir: 'right' = clockwise (+1), 'left' = counter-clockwise (-1). count in 1..N-1 → never the roller.
export function seatTarget(rollerSeat, n, dir, count) {
  const k = Math.max(1, Math.min(n - 1, Math.floor(count)));
  const step = dir === 'left' ? -k : k;
  return ((rollerSeat + step) % n + n) % n;
}

// Fair pick: direction 50/50, count uniform in 1..N-1. Every other seat has exactly 1/(N-1).
export function pickQuickSpin(state, rng = null) {
  const n = state.players.length;
  const dir = fairIndex(2, rng) === 0 ? 'left' : 'right';
  const count = n <= 2 ? 1 : 1 + fairIndex(n - 1, rng);
  const seat = seatTarget(rollerIndex(state), n, dir, count);
  return { dir, count, seat, name: state.players[seat] };
}

// Quick Start wheel: pre-pick direction + count for this spin.
export function startQuickSpin(state, rng = null) {
  if (state.phase !== 'result' || !(state.matches > 0) || state.matches >= 3) return state;
  return { ...state, phase: 'wheel', pendingQuick: pickQuickSpin(state, rng), pendingWinner: null };
}

// Quick spin finished (after wheels + seat-ring animation): that seat drinks 1 sip.
export function finishQuickSpin(state, rng = null) {
  if (state.phase !== 'wheel' || !state.pendingQuick) return state;
  const { name } = state.pendingQuick;
  const stats = applyPenalty(state.stats, name, winPenalty(state), true);
  const spinsDone = state.spinsDone + 1;
  const next = { ...state, stats, spinsDone, spinWinners: [...state.spinWinners, state.pendingQuick], pendingQuick: null };
  if (spinsDone < state.spinsTotal) return { ...next, pendingQuick: pickQuickSpin(next, rng) };
  return advanceTurn(next);
}

export function quickSeatNames(n) {
  return Array.from({ length: n }, (_, i) => `S${i + 1}`);
}
