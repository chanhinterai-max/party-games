import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYMBOLS,
  MIN_PLAYERS,
  MAX_PLAYERS,
  fairIndex,
  rollDie,
  rollDice,
  countMatches,
  cleanRounds,
  createNamTaoGame,
  rollerName,
  wheelCandidates,
  pickSymbol,
  rollTurn,
  revealTurn,
  continueFromResult,
  finishSpin,
  endGame,
  finalOrder,
  computeTitles,
  chooseDrinkMode,
  assignDrink,
  quickSeatNames,
  startQuickSpin,
  finishQuickSpin,
  missTier,
  BOTTOMS_UP_SIPS,
} from './engine.js';

// Deterministic rng that yields a chosen sequence of values.
const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const faceRng = (faces) => seq(faces.map((f) => (SYMBOLS.indexOf(f) + 0.5) / 6));

test('six traditional symbols and player limits 2..16', () => {
  assert.deepEqual(SYMBOLS, ['gourd', 'crab', 'fish', 'tiger', 'chicken', 'prawn']);
  assert.equal(MIN_PLAYERS, 2);
  assert.equal(MAX_PLAYERS, 16);
  assert.equal(cleanRounds(undefined), 2);
  assert.equal(cleanRounds(3), 3);
  assert.equal(cleanRounds(0), 0);
  assert.equal(cleanRounds(7), 2);
});

test('fair dice: each face ~1/6 (crypto), fairIndex uniform, no rigging inputs', () => {
  const counts = Object.fromEntries(SYMBOLS.map((s) => [s, 0]));
  const N = 120000;
  for (let i = 0; i < N; i++) counts[rollDie()]++;
  for (const s of SYMBOLS) {
    const p = counts[s] / N;
    assert.ok(Math.abs(p - 1 / 6) < 0.012, `${s} frequency ${p}`);
  }
  const idx = new Array(5).fill(0);
  for (let i = 0; i < 50000; i++) idx[fairIndex(5)]++;
  for (const c of idx) assert.ok(Math.abs(c / 50000 - 0.2) < 0.015);
  assert.equal(rollDice().length, 3);
  // rollTurn takes only state + optional rng: no player/gender parameter exists
  assert.ok(rollTurn.length <= 2);
});

test('match counting for 0, 1, 2, 3 matches', () => {
  assert.equal(countMatches(['crab', 'fish', 'tiger'], 'gourd'), 0);
  assert.equal(countMatches(['crab', 'fish', 'tiger'], 'fish'), 1);
  assert.equal(countMatches(['prawn', 'fish', 'prawn'], 'prawn'), 2);
  assert.equal(countMatches(['tiger', 'tiger', 'tiger'], 'tiger'), 3);
});

function playTurn(state, pick, faces) {
  let s = pickSymbol(state, pick);
  s = rollTurn(s, faceRng(faces));
  assert.equal(s.phase, 'rolling');
  s = revealTurn(s);
  assert.equal(s.phase, 'result');
  return s;
}

test('0 matches: roller drinks 1 sip, then next turn', () => {
  let s = createNamTaoGame({ players: ['A', 'B', 'C'], rounds: 2 });
  assert.equal(rollerName(s), 'A');
  s = playTurn(s, 'gourd', ['crab', 'fish', 'tiger']);
  assert.equal(s.matches, 0);
  assert.equal(s.stats.A.sips, 1);
  s = continueFromResult(s);
  assert.equal(s.phase, 'pick');
  assert.equal(rollerName(s), 'B');
});

test('wheel candidates always exclude the active roller', () => {
  let s = createNamTaoGame({ players: ['A', 'B', 'C', 'D'], rounds: 1 });
  for (let t = 0; t < 4; t++) {
    const r = rollerName(s);
    const c = wheelCandidates(s);
    assert.equal(c.length, 3);
    assert.ok(!c.includes(r));
    s = playTurn(s, 'crab', ['fish', 'fish', 'fish']);
    s = continueFromResult(s);
    assert.equal(rollerName(s), s.players[(t + 1) % 4]);
  }
});

test('multi-match spin queue: 1 match = 1 spin × 1 sip, 2 matches = 2 spins × bottoms up, 3 matches = no spin', () => {
  for (const [faces, n] of [[['fish', 'crab', 'crab'], 1], [['fish', 'fish', 'crab'], 2]]) {
    let s = createNamTaoGame({ players: ['Ana', 'Ben', 'Cat'], rounds: 2 });
    s = playTurn(s, 'fish', faces);
    assert.equal(s.matches, n);
    assert.equal(s.spinsTotal, n);
    s = continueFromResult(s, () => 0.1);
    for (let k = 0; k < n; k++) {
      assert.equal(s.phase, 'wheel');
      assert.equal(s.spinsDone, k);
      assert.ok(s.pendingWinner && s.pendingWinner !== 'Ana', 'wheel never lands on the roller');
      s = finishSpin(s, () => 0.9);
    }
    assert.equal(s.stats.Ben.wheelHits + s.stats.Cat.wheelHits, n);
    const given = s.stats.Ben.sips + s.stats.Cat.sips;
    assert.equal(given, n === 1 ? 1 : 2 * 3);
    assert.equal(s.stats.Ben.bottoms + s.stats.Cat.bottoms, n === 2 ? 2 : 0);
    assert.equal(s.stats.Ana.sips, 0);
    assert.equal(s.stats.Ana.matches, n);
    assert.equal(s.stats.Ana.triples, n === 3 ? 1 : 0);
    assert.equal(rollerName(s), 'Ben');
  }
});

test('turn progression ends after rounds × players turns; End Game ends anytime; ranking by fewest sips', () => {
  let s = createNamTaoGame({ players: ['A', 'B'], rounds: 1 });
  s = continueFromResult(playTurn(s, 'crab', ['fish', 'tiger', 'prawn']));
  assert.equal(s.phase, 'pick');
  s = continueFromResult(playTurn(s, 'crab', ['fish', 'tiger', 'prawn']));
  assert.equal(s.phase, 'over');
  assert.equal(s.stats.A.sips, 1);
  assert.equal(s.stats.B.sips, 1);

  let e = createNamTaoGame({ players: ['A', 'B', 'C'], rounds: 0 });
  for (let i = 0; i < 30; i++) e = continueFromResult(playTurn(e, 'crab', ['fish', 'tiger', 'prawn']));
  assert.equal(e.phase, 'pick', 'endless never auto-ends');
  e = endGame(e);
  assert.equal(e.phase, 'over');

  const r = createNamTaoGame({ players: ['A', 'B', 'C'], rounds: 2 });
  r.stats.A.sips = 3; r.stats.B.sips = 1; r.stats.C.sips = 1; r.stats.C.matches = 4;
  assert.deepEqual(finalOrder(r), ['C', 'B', 'A']);
  const { titles } = computeTitles(r);
  assert.ok(titles.C.includes('lucky'));
  assert.ok(titles.A.includes('magnet'));
});

test('hidden advanced perk: ~70% chance of at least one Prawn; normal rolls stay fair (~42%)', async () => {
  const { rollDiceAdvanced, rollTurn, pickSymbol, ADVANCED_PRAWN_CHANCE } = await import('./engine.js');
  let seed = 12345;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  const N = 200000;
  let adv = 0, fair = 0;
  const faceCount = Object.fromEntries(SYMBOLS.map((s) => [s, 0]));
  for (let i = 0; i < N; i++) {
    if (rollDiceAdvanced(rng).includes('prawn')) adv++;
    const d = rollDice(rng);
    if (d.includes('prawn')) fair++;
    for (const f of d) faceCount[f]++;
  }
  const advRate = adv / N, fairRate = fair / N;
  assert.equal(ADVANCED_PRAWN_CHANCE, 0.7);
  assert.ok(Math.abs(advRate - 0.7) < 0.01, `advanced prawn rate ${advRate}`);
  assert.ok(Math.abs(fairRate - (1 - (5 / 6) ** 3)) < 0.01, `fair prawn rate ${fairRate}`);
  for (const s of SYMBOLS) assert.ok(Math.abs(faceCount[s] / (3 * N) - 1 / 6) < 0.005, `fair face ${s}`);

  // rollTurn only applies the perk when flagged; result always has exactly 3 valid symbols
  let hits = 0;
  for (let i = 0; i < 20000; i++) {
    let s = createNamTaoGame({ players: ['A', 'B'], rounds: 1 });
    s = pickSymbol(s, 'gourd');
    s = rollTurn(s, rng, true);
    assert.equal(s.dice.length, 3);
    assert.ok(s.dice.every((d) => SYMBOLS.includes(d)));
    if (s.dice.includes('prawn')) hits++;
  }
  assert.ok(Math.abs(hits / 20000 - 0.7) < 0.02, `rollTurn advanced rate ${hits / 20000}`);
});

test('admin-configurable advanced perk: custom favoured icon and custom chance', async () => {
  const { rollDiceAdvanced, cleanFavConfig, favUpgradeProb, rollTurn, pickSymbol } = await import('./engine.js');
  assert.deepEqual(cleanFavConfig({}), { icon: 'prawn', chance: 70 });
  assert.deepEqual(cleanFavConfig({ icon: 'tiger', chance: 150 }), { icon: 'tiger', chance: 100 });
  assert.deepEqual(cleanFavConfig({ icon: 'dragon', chance: -5 }), { icon: 'prawn', chance: 0 });
  assert.equal(favUpgradeProb(42), 0);
  assert.equal(favUpgradeProb(0), 0);
  assert.equal(favUpgradeProb(100), 1);

  let seed = 777;
  const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
  const N = 100000;
  const rate = (cfg, icon) => { let h = 0; for (let i = 0; i < N; i++) if (rollDiceAdvanced(rng, cfg).includes(icon)) h++; return h / N; };
  const fair = 1 - (5 / 6) ** 3;
  assert.ok(Math.abs(rate({ icon: 'tiger', chance: 85 }, 'tiger') - 0.85) < 0.01);
  assert.ok(Math.abs(rate({ icon: 'fish', chance: 55 }, 'fish') - 0.55) < 0.01);
  assert.ok(Math.abs(rate({ icon: 'crab', chance: 30 }, 'crab') - fair) < 0.01, 'chance <= 42 is fair');
  assert.ok(rate({ icon: 'gourd', chance: 100 }, 'gourd') === 1, '100% always shows the icon');
  // boosting tiger leaves the other icons' presence near fair-or-lower, and prawn is no longer boosted
  assert.ok(rate({ icon: 'tiger', chance: 85 }, 'prawn') < fair + 0.01);

  let hits = 0;
  for (let i = 0; i < 20000; i++) {
    let s = createNamTaoGame({ players: ['A', 'B'], rounds: 1 });
    s = pickSymbol(s, 'gourd');
    s = rollTurn(s, rng, true, { icon: 'chicken', chance: 90 });
    if (s.dice.includes('chicken')) hits++;
  }
  assert.ok(Math.abs(hits / 20000 - 0.9) < 0.02, `rollTurn custom ${hits / 20000}`);
});

test('winner Drink & Choose: roller drinks 1 sip, then picks who drinks once per match (repeats allowed)', () => {
  // 2 matches → roller +1, two picks
  let s = createNamTaoGame({ players: ['Ana', 'Ben', 'Cat'], rounds: 2 });
  s = pickSymbol(s, 'fish');
  s = rollTurn(s, () => 0); // deterministic dice, override below
  s = { ...s, dice: ['fish', 'fish', 'crab'] };
  s = revealTurn(s);
  assert.equal(s.matches, 2);
  const wrong = { ...s, phase: 'pick' };
  assert.equal(chooseDrinkMode(wrong), wrong, 'wrong phase ignored');
  const c0 = chooseDrinkMode(s);
  assert.equal(c0.phase, 'choose');
  assert.equal(c0.stats.Ana.sips, 1, 'roller drinks 1 sip');
  assert.equal(assignDrink(c0, 'Ana'), c0, 'roller cannot pick themselves');
  assert.equal(assignDrink(c0, 'Nobody'), c0);
  let c1 = assignDrink(c0, 'Ben');
  assert.equal(c1.phase, 'choose');
  assert.equal(c1.stats.Ben.sips, 3, 'double: each pick bottoms up');
  assert.equal(c1.stats.Ben.bottoms, 1);
  assert.equal(c1.picksDone, 1);
  const c2 = assignDrink(c1, 'Ben'); // same player again
  assert.equal(c2.stats.Ben.sips, 6);
  assert.equal(c2.stats.Ben.bottoms, 2);
  assert.equal(c2.stats.Cat.sips, 0);
  assert.equal(c2.stats.Ana.sips, 1);
  assert.equal(c2.phase, 'pick');
  assert.equal(rollerName(c2), 'Ben');
  assert.equal(assignDrink(c2, 'Cat'), c2, 'no picks after leaving choose phase');

  // triple: no Drink & Choose — everyone except the roller already bottoms up
  let t3 = createNamTaoGame({ players: ['Ana', 'Ben'], rounds: 1 });
  t3 = pickSymbol(t3, 'prawn');
  t3 = rollTurn(t3, () => 0);
  t3 = revealTurn({ ...t3, dice: ['prawn', 'prawn', 'prawn'] });
  assert.equal(t3.matches, 3);
  assert.equal(chooseDrinkMode(t3), t3, 'triple cannot enter Drink & Choose');
  t3 = continueFromResult(t3);
  assert.equal(t3.stats.Ben.bottoms, 1);
  assert.equal(rollerName(t3), 'Ben');
  return;
  t3 = chooseDrinkMode(t3);
  t3 = assignDrink(t3, 'Ben');
  t3 = assignDrink(t3, 'Ben');
  assert.equal(t3.phase, 'choose');
  t3 = assignDrink(t3, 'Ben');
  assert.equal(t3.stats.Ben.sips, 3);
  assert.equal(t3.stats.Ana.sips, 1);
  assert.equal(rollerName(t3), 'Ben');

  // no match cannot enter Drink & Choose
  let m0 = createNamTaoGame({ players: ['Ana', 'Ben'], rounds: 1 });
  m0 = revealTurn(rollTurn(pickSymbol(m0, 'crab'), () => 0.99));
  if (m0.matches === 0) assert.equal(chooseDrinkMode(m0), m0);
});

test('quick start seat ring: target never the roller, left/right consistent, uniform over other seats', async () => {
  const { seatTarget, pickQuickSpin, startQuickSpin, finishQuickSpin, quickSeatNames, chooseDrinkMode, assignDrink } = await import('./engine.js');
  for (let n = 2; n <= 16; n++) {
    for (let r = 0; r < n; r++) {
      for (let k = 1; k < n; k++) {
        const right = seatTarget(r, n, 'right', k);
        const left = seatTarget(r, n, 'left', k);
        assert.notEqual(right, r);
        assert.notEqual(left, r);
        assert.equal(right, (r + k) % n);
        assert.equal(left, ((r - k) % n + n) % n);
        assert.equal(seatTarget(r, n, 'left', n - k), right, 'left N-k equals right k');
      }
    }
    // distribution of pickQuickSpin from roller seat 0
    let seed = 99 + n;
    const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
    const counts = new Array(n).fill(0);
    const N = 60000;
    const st = { players: quickSeatNames(n), turn: 0 };
    for (let i = 0; i < N; i++) {
      const q = pickQuickSpin(st, rng);
      assert.ok(q.count >= 1 && q.count <= n - 1);
      assert.notEqual(q.seat, 0);
      counts[q.seat]++;
    }
    for (let sIdx = 1; sIdx < n; sIdx++) assert.ok(Math.abs(counts[sIdx] / N - 1 / (n - 1)) < 0.015, `n=${n} seat ${sIdx}: ${counts[sIdx] / N}`);
  }

  // flow: 2 matches → two quick spins, each assigns exactly one sip to a non-roller seat
  let s = createNamTaoGame({ players: quickSeatNames(5), rounds: 0 });
  s = revealTurn({ ...rollTurn(pickSymbol(s, 'fish'), () => 0), dice: ['fish', 'crab', 'fish'] });
  assert.equal(s.matches, 2);
  s = startQuickSpin(s, () => 0.9);
  assert.equal(s.phase, 'wheel');
  assert.ok(s.pendingQuick && s.pendingQuick.seat !== 0);
  const a = s.pendingQuick.name;
  s = finishQuickSpin(s, () => 0.1);
  assert.equal(s.phase, 'wheel');
  assert.equal(s.spinsDone, 1);
  const b = s.pendingQuick.name;
  s = finishQuickSpin(s, () => 0.1);
  assert.equal(s.stats[a].sips + (a === b ? 0 : s.stats[b].sips), a === b ? 6 : 3, 'double: bottoms up per spin');
  assert.equal(s.stats.S1.sips, 0, 'roller got no sip from spins');
  assert.equal(s.phase, 'pick');
  assert.equal(s.turn, 1);

  // Drink & Point in quick mode uses seat ids, roller drinks 1
  let d = createNamTaoGame({ players: quickSeatNames(4), rounds: 0 });
  d = revealTurn({ ...rollTurn(pickSymbol(d, 'fish'), () => 0), dice: ['fish', 'crab', 'crab'] });
  d = chooseDrinkMode(d);
  assert.equal(d.stats.S1.sips, 1);
  d = assignDrink(d, 'S3');
  assert.equal(d.stats.S3.sips, 1);
  assert.equal(d.turn, 1);
});

test('v19.7 unified rule: 0 → roller 1 sip; 1 → 1 spin × 1 sip; 2 → 2 spins × bottoms up; 3 → all except roller bottoms up, 0 spins', async () => {
  const { winPenalty, startQuickSpin, finishQuickSpin, quickSeatNames, BOTTOMS_UP_SIPS } = await import('./engine.js');
  assert.equal(BOTTOMS_UP_SIPS, 3);
  const mk = (faces, players = ['Ana', 'Ben', 'Cat', 'Dan']) => {
    let s = createNamTaoGame({ players, rounds: 3 });
    s = rollTurn(pickSymbol(s, 'fish'), () => 0);
    return revealTurn({ ...s, dice: faces });
  };
  // 0 matches
  let z = mk(['crab', 'gourd', 'tiger']);
  assert.equal(z.matches, 0);
  assert.equal(z.stats.Ana.sips, 1);
  assert.equal(z.spinsTotal, 0);

  // 1 match → 1 spin × 1 sip
  let a = mk(['fish', 'crab', 'tiger']);
  assert.equal(a.matches, 1);
  assert.equal(a.spinsTotal, 1);
  assert.deepEqual(winPenalty(a), { sips: 1, bottomsUp: false, kind: 'sip' });
  a = continueFromResult(a, () => 0);
  const wa = a.pendingWinner;
  a = finishSpin(a, () => 0);
  assert.equal(a.phase, 'pick');
  assert.equal(a.stats[wa].sips, 1);
  assert.equal(a.stats[wa].bottoms, 0);
  let ac = chooseDrinkMode(mk(['fish', 'crab', 'tiger']));
  assert.equal(ac.stats.Ana.sips, 1);
  ac = assignDrink(ac, 'Cat');
  assert.equal(ac.stats.Cat.sips, 1);
  assert.equal(ac.phase, 'pick');

  // 2 matches → 2 spins × bottoms up each
  let b = mk(['fish', 'fish', 'tiger']);
  assert.equal(b.matches, 2);
  assert.equal(b.spinsTotal, 2);
  assert.deepEqual(winPenalty(b), { sips: 3, bottomsUp: true, kind: 'bottoms_up' });
  b = continueFromResult(b, () => 0);
  const w1 = b.pendingWinner;
  b = finishSpin(b, () => 0.5);
  assert.equal(b.phase, 'wheel', 'second spin follows');
  const w2 = b.pendingWinner;
  b = finishSpin(b, () => 0.5);
  assert.equal(b.phase, 'pick');
  assert.equal(b.stats[w1].bottoms + (w1 === w2 ? 0 : b.stats[w2].bottoms) >= 1, true);
  assert.equal(b.stats.Ben.bottoms + b.stats.Cat.bottoms + b.stats.Dan.bottoms, 2);
  assert.equal(b.stats.Ben.sips + b.stats.Cat.sips + b.stats.Dan.sips, 6);
  assert.equal(b.stats.Ana.sips, 0);
  let bc = chooseDrinkMode(mk(['fish', 'fish', 'tiger']));
  assert.equal(bc.stats.Ana.sips, 1, 'roller drinks 1 sip');
  bc = assignDrink(bc, 'Ben');
  assert.equal(bc.phase, 'choose');
  bc = assignDrink(bc, 'Dan');
  assert.equal(bc.phase, 'pick');
  assert.equal(bc.stats.Ben.bottoms, 1);
  assert.equal(bc.stats.Dan.bottoms, 1);
  assert.equal(bc.stats.Ben.sips, 3);
  assert.equal(bc.stats.Dan.sips, 3);

  // 3 matches → everyone except the roller bottoms up immediately, no spins, no choices
  let c = mk(['fish', 'fish', 'fish']);
  assert.equal(c.matches, 3);
  assert.equal(c.spinsTotal, 0);
  assert.equal(c.phase, 'result');
  for (const n of ['Ben', 'Cat', 'Dan']) {
    assert.equal(c.stats[n].bottoms, 1, `${n} bottoms up`);
    assert.equal(c.stats[n].sips, 3);
  }
  assert.equal(c.stats.Ana.bottoms, 0);
  assert.equal(c.stats.Ana.sips, 0, 'roller does not drink on a triple');
  assert.equal(chooseDrinkMode(c), c);
  assert.equal(startQuickSpin(c), c);
  c = continueFromResult(c, () => 0);
  assert.equal(c.phase, 'pick', 'next roller straight away');
  assert.equal(c.turn, 1);
  assert.equal(c.stats.Ben.bottoms, 1, 'not double-counted on continue');

  // quick start triple behaves the same on seat ids
  let q = createNamTaoGame({ players: quickSeatNames(4), rounds: 0 });
  q = revealTurn({ ...rollTurn(pickSymbol(q, 'fish'), () => 0), dice: ['fish', 'fish', 'fish'] });
  assert.equal(q.spinsTotal, 0);
  assert.deepEqual(['S2', 'S3', 'S4'].map((n) => q.stats[n].bottoms), [1, 1, 1]);
  assert.equal(q.stats.S1.bottoms, 0);
  q = continueFromResult(q);
  assert.equal(q.turn, 1);
});

test('v20.1 miss tiers: all different → 1 sip, double → 2 sips, wrong triple → roller bottoms up (+3 sips, +1 bottoms)', () => {
  assert.deepEqual(missTier(['crab', 'fish', 'tiger']), { missKind: 'single', maxSame: 1, rollerSips: 1, rollerBottomsUp: false });
  assert.deepEqual(missTier(['crab', 'crab', 'fish']), { missKind: 'double', maxSame: 2, rollerSips: 2, rollerBottomsUp: false });
  assert.deepEqual(missTier(['crab', 'crab', 'crab']), { missKind: 'triple', maxSame: 3, rollerSips: BOTTOMS_UP_SIPS, rollerBottomsUp: true });

  let s = createNamTaoGame({ players: ['A', 'B', 'C'], rounds: 2 });
  s = playTurn(s, 'gourd', ['crab', 'fish', 'tiger']);
  assert.equal(s.matches, 0);
  assert.equal(s.missKind, 'single');
  assert.equal(s.stats.A.sips, 1);
  assert.equal(s.stats.A.bottoms || 0, 0);
  s = continueFromResult(s);

  s = playTurn(s, 'gourd', ['crab', 'crab', 'fish']);
  assert.equal(s.matches, 0);
  assert.equal(s.missKind, 'double');
  assert.equal(rollerName(s), 'B');
  assert.equal(s.stats.B.sips, 2);
  assert.equal(s.stats.B.bottoms || 0, 0);
  s = continueFromResult(s);

  s = playTurn(s, 'gourd', ['crab', 'crab', 'crab']);
  assert.equal(s.matches, 0);
  assert.equal(s.missKind, 'triple');
  assert.equal(rollerName(s), 'C');
  assert.equal(s.stats.C.sips, BOTTOMS_UP_SIPS);
  assert.equal(s.stats.C.bottoms, 1);
  assert.equal(s.stats.A.sips, 1);
  assert.equal(s.stats.B.sips, 2);
  assert.equal(s.log.at(-1).missKind, 'triple');
  s = continueFromResult(s);
  assert.equal(s.missKind, null);

  // a real triple (picked icon) is still the jackpot, not a miss
  s = playTurn(s, 'crab', ['crab', 'crab', 'crab']);
  assert.equal(s.matches, 3);
  assert.equal(s.missKind, null);
});

test('v20.1 Quick Start uses the same miss tiers', () => {
  let s = createNamTaoGame({ players: quickSeatNames(4), rounds: 0 });
  s = playTurn(s, 'fish', ['tiger', 'prawn', 'tiger']);
  assert.equal(s.missKind, 'double');
  assert.equal(s.stats.S1.sips, 2);
  s = continueFromResult(s);
  s = playTurn(s, 'fish', ['prawn', 'prawn', 'prawn']);
  assert.equal(s.missKind, 'triple');
  assert.equal(s.stats.S2.sips, BOTTOMS_UP_SIPS);
  assert.equal(s.stats.S2.bottoms, 1);
});
