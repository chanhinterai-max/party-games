import test from 'node:test';
import assert from 'node:assert/strict';
import { pickNextSeat, seatTarget, createQuickGame, drawCard, finishCard, landSpin, chicken } from './quick.js';

function pack(n = 5) {
  const players = Array.from({ length: n }, (_, i) => `S${i + 1}`);
  const animals = Object.fromEntries(players.map((p, i) => [p, { id: `a${i}`, role: i % 2 ? 'prey' : 'predator', name: 'X', emoji: '🐯' }]));
  const q = (type) => Array.from({ length: n * 10 }, (_, i) => ({ id: `${type}${i}`, who: { kind: 'player', value: players[i % n] }, what: { id: 'w', text: 'Ask {who} something', seconds: null }, where: null }));
  const levels = Object.fromEntries(['children', 'teen', 'adult'].map((l) => [l, { truth: q('t'), dare: q('d'), human: { truth: [], dare: [] }, surprises: [], humanSurprises: [] }]));
  return { players, animals, level: 'children', total: n * 10, surpriseAt: [], start: 0, who: [], whereI18n: {}, levels, drinks: { alcohol: ['sip'], sparkling: ['s'], water: ['w'] }, odds: { normal: { alcohol: 100, sparkling: 0, water: 0 } } };
}

test('quick TOD seat spin never lands on the current seat', () => {
  for (let n = 2; n <= 16; n++) for (let s = 0; s < n; s++) for (let k = 0; k < 200; k++) {
    const r = pickNextSeat(s, n);
    assert.notEqual(r.seat, s);
    assert.ok(r.count >= 1 && r.count <= n - 1);
    assert.equal(r.seat, seatTarget(s, n, r.dir, r.count));
  }
});

test('quick TOD turn flow: draw → done → spin → next seat', () => {
  let g = createQuickGame(pack(4));
  assert.equal(g.phase, 'choose');
  g = drawCard(g, 'truth');
  assert.equal(g.phase, 'card');
  assert.equal(g.drawn, 1);
  assert.ok(!/\bS\d/.test(g.card.who) || g.players.includes(g.card.who));
  g = finishCard(g);
  assert.equal(g.phase, 'spin');
  assert.notEqual(g.nextSpin.seat, g.seat);
  const target = g.nextSpin.seat;
  g = landSpin(g);
  assert.equal(g.seat, target);
  assert.equal(g.phase, 'choose');
  const r = chicken(drawCard(g, 'dare'), []);
  assert.equal(r.drink.category, 'alcohol');
  assert.equal(r.game.sips[g.players[g.seat]], 1);
});

test('quick TOD ends after players × 10 questions', () => {
  let g = createQuickGame(pack(2));
  let guard = 0;
  while (g.phase !== 'done' && guard++ < 500) {
    if (g.phase === 'choose') g = drawCard(g, 'dare');
    else if (g.phase === 'card') g = finishCard(g);
    else if (g.phase === 'spin') g = landSpin(g);
    else break;
  }
  assert.equal(g.phase, 'done');
  assert.equal(g.drawn, 20);
});
