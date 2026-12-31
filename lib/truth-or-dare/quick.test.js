import { LEVEL_IDS, DEFAULT_LEVEL, normalizeLevel } from '../content.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTargetSeat, circDist, seatDir, createQuickGame, drawCard, finishCard, chicken, surpriseDone } from './quick.js';

function pack(n = 5) {
  const players = Array.from({ length: n }, (_, i) => `S${i + 1}`);
  const animals = Object.fromEntries(players.map((p, i) => [p, { id: `a${i}`, role: i % 2 ? 'prey' : 'predator', name: 'X', emoji: '🐯' }]));
  const q = (type) => Array.from({ length: n * 10 }, (_, i) => ({ id: `${type}${i}`, who: { kind: 'player', value: players[i % n] }, what: { id: 'w', text: 'Ask {who} something', seconds: null }, where: null }));
  const levels = Object.fromEntries(['children', 'teen', 'adult'].map((l) => [l, { truth: q('t'), dare: q('d'), human: { truth: [], dare: [] }, surprises: [], humanSurprises: [] }]));
  return { players, animals, level: 'children', total: n * 10, surpriseAt: [], start: 0, who: [], whereI18n: {}, levels, drinks: { alcohol: ['sip'], sparkling: ['s'], water: ['w'] }, odds: { normal: { alcohol: 100, sparkling: 0, water: 0 } } };
}

test('target picker: never the current seat, direction matches the shorter way', () => {
  for (let n = 2; n <= 16; n++) for (let s = 0; s < n; s++) for (let k = 0; k < 300; k++) {
    const r = pickTargetSeat(s, n);
    assert.notEqual(r.seat, s);
    assert.equal(r.dist, circDist(s, r.seat, n));
    assert.equal(r.dir, seatDir(s, r.seat, n));
  }
  assert.equal(seatDir(2, 3, 8), 'right');
  assert.equal(seatDir(2, 1, 8), 'left');
  assert.equal(seatDir(0, 7, 8), 'left');
  assert.equal(seatDir(0, 4, 8), 'across');
  assert.equal(seatDir(0, 1, 2), 'across');
});

test('target picker distribution for 12 players: 50% neighbour, 20% ±3, 20% odd ≥5, 10% random', () => {
  const n = 12, N = 60000, count = { 1: 0, 3: 0, odd: 0, even: 0 };
  const side = { left: 0, right: 0 };
  for (let k = 0; k < N; k++) {
    const r = pickTargetSeat(0, n);
    assert.equal(r.fallback, false);
    if (r.dist === 1) count[1]++;
    else if (r.dist === 3) count[3]++;
    else if (r.dist % 2 === 1) count.odd++;
    else count.even++;
    if (r.group === 'near') side[r.dir]++;
  }
  const p = (x) => x / N;
  // neighbour: 50% + share of 10% random (2 of 11 seats)
  assert.ok(Math.abs(p(count[1]) - (0.5 + 0.1 * 2 / 11)) < 0.02, `near ${p(count[1])}`);
  assert.ok(Math.abs(p(count[3]) - (0.2 + 0.1 * 2 / 11)) < 0.02, `three ${p(count[3])}`);
  // odd distances 5: 2 seats
  assert.ok(Math.abs(p(count.odd) - (0.2 + 0.1 * 2 / 11)) < 0.02, `odd ${p(count.odd)}`);
  // even distances only via the 10% random group: 5 of 11 seats
  assert.ok(Math.abs(p(count.even) - 0.1 * 5 / 11) < 0.015, `even ${p(count.even)}`);
  assert.ok(Math.abs(side.left / (side.left + side.right) - 0.5) < 0.03);
});

test('target picker fallback when a group is missing or wraps onto ±1 / ±3', () => {
  // 6 players: ±5 wraps to ∓1, so the odd group is empty → fallback to a random other seat
  let fb = 0, total = 0;
  for (let k = 0; k < 20000; k++) {
    const r = pickTargetSeat(0, 6);
    assert.notEqual(r.seat, 0);
    if (r.group === 'odd') { total++; if (r.fallback) fb++; assert.ok([1, 2, 3].includes(r.dist)); }
    if (r.group === 'three') assert.equal(r.fallback, false);
  }
  assert.ok(total > 3000); assert.equal(fb, total);
  // 4 players: ±3 wraps onto the neighbour → ±3 group falls back
  for (let k = 0; k < 3000; k++) {
    const r = pickTargetSeat(1, 4);
    if (r.group === 'three' || r.group === 'odd') assert.equal(r.fallback, true);
    assert.notEqual(r.seat, 1);
  }
  // 8 players: +5 is 3 seats away the other way → odd group falls back; ±3 valid
  for (let k = 0; k < 3000; k++) {
    const r = pickTargetSeat(3, 8);
    if (r.group === 'odd') assert.equal(r.fallback, true);
    if (r.group === 'three') { assert.equal(r.fallback, false); assert.equal(r.dist, 3); }
  }
  // 2 players: only the other seat
  for (let k = 0; k < 500; k++) assert.equal(pickTargetSeat(0, 2).seat, 1);
});

test('quick TOD passes to the next seat in order, and cards name a target seat', () => {
  let g = createQuickGame(pack(4));
  assert.equal(g.phase, 'choose');
  assert.equal(g.seat, 0);
  g = drawCard(g, 'truth');
  assert.equal(g.phase, 'card');
  assert.equal(g.drawn, 1);
  assert.ok(g.card.whoIsPlayer);
  assert.equal(g.card.target.seat, g.players.indexOf(g.card.who));
  assert.notEqual(g.card.target.seat, g.seat);
  assert.ok(g.card.text.includes(g.card.who));
  g = finishCard(g);
  assert.equal(g.phase, 'choose');
  assert.equal(g.seat, 1);
  const r = chicken(drawCard(g, 'dare'), []);
  assert.equal(r.drink.category, 'alcohol');
  assert.equal(r.game.sips[g.players[1]], 1);
  assert.equal(r.game.seat, 2);
  g = finishCard(drawCard(r.game, 'truth'));
  assert.equal(g.seat, 3);
  g = finishCard(drawCard(g, 'truth'));
  assert.equal(g.seat, 0);
});

test('quick TOD ends after players × 10 questions', () => {
  let g = createQuickGame(pack(2));
  let guard = 0;
  while (g.phase !== 'done' && guard++ < 500) {
    if (g.phase === 'choose') g = drawCard(g, 'dare');
    else if (g.phase === 'card') g = finishCard(g);
    else if (g.phase === 'surprise') g = surpriseDone(g);
    else break;
  }
  assert.equal(g.phase, 'done');
  assert.equal(g.drawn, 20);
});

test('only Teen and Adult are selectable; retired levels map to Teen', () => {
  assert.deepEqual(LEVEL_IDS, ['teen', 'adult']);
  assert.equal(DEFAULT_LEVEL, 'teen');
  assert.equal(normalizeLevel('adult'), 'adult');
  for (const old of ['children', 'newbie', 'newbies', undefined, 'unknown']) assert.equal(normalizeLevel(old), 'teen');
  const p = pack(2);
  const g = createQuickGame(p);
  assert.equal(g.level, 'teen');
  assert.equal(changeLevel(g, 'adult').level, 'adult');
  assert.equal(changeLevel(changeLevel(g, 'adult'), 'children').level, 'teen');
});
import { changeLevel } from './quick.js';
