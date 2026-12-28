import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUND_DURATION,
  MIN_DURATION,
  MAX_DURATION,
  INITIAL_BABIES,
  QUIET_SHIELD_MULT,
  QUIET_RESCUE_MULT,
  cleanDuration,
  arenaMetrics,
  distanceToRoad,
  zoneOfPoint,
  clampToZone,
  fireRateAt,
  bulletSpeedAt,
  createGameState,
  stepGame,
  bindPointer,
  movePointer,
  releasePointer,
  computeHunterResults,
} from './engine.js';

const W = 390, H = 740;
const m = arenaMetrics(W, H);

test('duration clamping & validation: default 60s, min 15s, max 120s, 5s steps', () => {
  assert.equal(cleanDuration(undefined), ROUND_DURATION);
  assert.equal(cleanDuration('not-a-num'), 60);
  assert.equal(cleanDuration(5), MIN_DURATION);
  assert.equal(cleanDuration(200), MAX_DURATION);
  assert.equal(cleanDuration(62), 60);
  assert.equal(cleanDuration(63), 65);
  assert.equal(cleanDuration(120), 120);
  assert.equal(cleanDuration(15), 15);
});

test('2P / 3P / 4P zone clamping keeps parents & babies strictly inside their own field and off the road', () => {
  const testPoints = [
    [0, 0], [W, 0], [0, H], [W, H],
    [W / 2, H / 2], [W / 2 + 1, H / 2 - 1], [W / 2 - 5, H / 2 + 5],
    [W * 0.1, H * 0.5], [W * 0.9, H * 0.5], [W * 0.5, H * 0.1], [W * 0.5, H * 0.9],
    [W * 0.25, H * 0.25], [W * 0.75, H * 0.25], [W * 0.25, H * 0.75], [W * 0.75, H * 0.75],
    [-100, -100], [W + 100, H + 100],
  ];

  for (const count of [2, 3, 4]) {
    for (let z = 0; z < count; z++) {
      for (const [px, py] of testPoints) {
        const pt = clampToZone(px, py, z, count, W, H, m.parentRadius, m.roadHalfWidth, m.hubRadius);
        assert.ok(pt.x >= m.parentRadius && pt.x <= W - m.parentRadius, `${count}P z${z} x out of bounds: ${pt.x}`);
        assert.ok(pt.y >= m.parentRadius && pt.y <= H - m.parentRadius, `${count}P z${z} y out of bounds: ${pt.y}`);
        assert.equal(zoneOfPoint(pt.x, pt.y, count, W, H), z, `${count}P z${z} leaked zone`);
        // Must stay strictly off the road surface
        const dRoad = distanceToRoad(pt.x, pt.y, count, W, H);
        assert.ok(dRoad >= m.roadHalfWidth + m.parentRadius - 0.5, `${count}P z${z} overlapped road: dRoad=${dRoad.toFixed(2)}`);
        // Must stay outside center hub intersection
        const dHub = Math.hypot(pt.x - m.cx, pt.y - m.cy);
        assert.ok(dHub >= m.hubRadius + m.parentRadius - 0.5, `${count}P z${z} inside hub: dHub=${dHub.toFixed(2)}`);
      }
    }
  }
});

test('hunter patrols strictly along the road network in 2P, 3P, and 4P with varying fast/slow speeds', () => {
  for (const players of [['A', 'B'], ['A', 'B', 'C'], ['A', 'B', 'C', 'D']]) {
    let seed = 42;
    const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const s = createGameState({ players, W, H, duration: 90, rng });
    const startX = s.hunter.x;
    const startY = s.hunter.y;
    const seenModes = new Set([s.hunter.paceMode]);
    let movedDist = 0;

    for (let i = 0; i < 400; i++) {
      stepGame(s, 0.04, rng);
      const dRoad = distanceToRoad(s.hunter.x, s.hunter.y, players.length, W, H);
      assert.ok(dRoad <= 0.5, `${players.length}P hunter left road: dRoad=${dRoad}`);
      movedDist = Math.max(movedDist, Math.hypot(s.hunter.x - startX, s.hunter.y - startY));
      seenModes.add(s.hunter.paceMode);
    }
    assert.ok(movedDist > 40, `${players.length}P hunter should patrol significantly along road, moved=${movedDist}`);
    assert.ok(seenModes.size >= 2, `${players.length}P hunter should switch between fast/slow pace modes, got ${[...seenModes]}`);
  }
});

test('firing rate has modest ramp in 0..50% and noticeably steeper acceleration after 50% time', () => {
  const dur = 100;
  const r0 = fireRateAt(0, dur);
  const r25 = fireRateAt(25, dur);
  const r50 = fireRateAt(50, dur);
  const r75 = fireRateAt(75, dur);
  const r100 = fireRateAt(100, dur);

  const firstHalfGain = r50 - r0;
  const secondHalfGain = r100 - r50;
  assert.ok(r0 >= 1.0 && r0 <= 1.3, `start rate ${r0}`);
  assert.ok(r25 > r0 && r50 > r25 && r75 > r50 && r100 > r75, 'must monotonically increase');
  assert.ok(secondHalfGain > firstHalfGain * 3, `second half gain (${secondHalfGain.toFixed(2)}) must be much steeper than first half (${firstHalfGain.toFixed(2)})`);
  assert.ok(r100 >= 5.5 && r100 <= 6.5, `peak rate ${r100}`);

  const s0 = bulletSpeedAt(0, m.minDim, dur);
  const s50 = bulletSpeedAt(50, m.minDim, dur);
  const s100 = bulletSpeedAt(100, m.minDim, dur);
  assert.ok((s100 - s50) > (s50 - s0), 'bullet speed should also accelerate more after 50%');
});

test('multi-touch pointer binding moves each player independently within their own zone', () => {
  const s = createGameState({ players: ['Ana', 'Ben', 'Cam', 'Dan'], W, H });
  assert.equal(bindPointer(s, 101, 40, 40), 0);
  assert.equal(bindPointer(s, 202, W - 40, H - 40), 3);
  movePointer(s, 101, W - 10, H - 10);
  assert.equal(zoneOfPoint(s.players[0].parent.targetX, s.players[0].parent.targetY, 4, W, H), 0);
  movePointer(s, 202, 10, 10);
  assert.equal(zoneOfPoint(s.players[3].parent.targetX, s.players[3].parent.targetY, 4, W, H), 3);
  releasePointer(s, 101);
  assert.equal(s.players[0].parent.pointerId, null);
  assert.equal(s.players[3].parent.pointerId, 202);
});

test('parent absorbs bullets (invincible) while babies die in 1 shot and trigger INSTANT DRINK at 0', () => {
  const s = createGameState({ players: ['Mia', 'Leo'], W, H });
  const p0 = s.players[0];
  assert.equal(p0.babies.length, INITIAL_BABIES);

  s.bullets.push({ id: 9001, x: p0.parent.x, y: p0.parent.y, vx: 0, vy: -100, r: m.bulletRadius });
  stepGame(s, 0.016, () => 0.5);
  assert.equal(p0.blocked, 1);
  assert.ok(p0.parent.shieldFlash > 0);
  assert.equal(p0.babies.length, INITIAL_BABIES);
  assert.equal(s.bullets.length, 0);

  for (let k = 0; k < INITIAL_BABIES; k++) {
    const b = p0.babies[0];
    s.bullets.push({ id: 9100 + k, x: b.x, y: b.y, vx: 0, vy: -100, r: m.bulletRadius });
    stepGame(s, 0.016, () => 0.5);
  }
  assert.equal(p0.babies.length, 0);
  assert.equal(p0.eliminated, true);
  assert.equal(p0.instantDrink, true);
  assert.ok(s.endDelay != null && s.endDelay > 0);
  for (let i = 0; i < 40; i++) stepGame(s, 0.04, () => 0.5);
  assert.equal(s.finished, true);
  assert.equal(s.results.winner, 'Leo');
  assert.deepEqual(s.results.instantDrinkers, ['Mia']);
  assert.deepEqual(s.results.drinkers, ['Mia']);
});

test('rescue baby pickup adds +1 baby to the chain and increments rescued count', () => {
  const s = createGameState({ players: ['Mia', 'Leo'], W, H });
  const p0 = s.players[0];
  p0.rescues.push({ id: 8001, x: p0.parent.x + 2, y: p0.parent.y + 2, life: 5, maxLife: 5, pulse: 0 });
  stepGame(s, 0.016, () => 0.5);
  assert.equal(p0.rescued, 1);
  assert.equal(p0.babies.length, INITIAL_BABIES + 1);
  assert.equal(p0.rescues.length, 0);
});

test('computeHunterResults: most babies wins, fewest babies drink (ties all drink), 0 babies = instant drink', () => {
  const make = (name, babies, blocked = 0, instantDrink = false, eliminatedAt = null) => ({
    name,
    animal: { id: 'an-chick', emoji: '🐔', babyEmoji: '🐥' },
    palette: { accent: '#fbbf24' },
    babies: Array.from({ length: babies }, (_, i) => ({ id: i })),
    blocked,
    rescued: 0,
    eliminated: babies === 0,
    eliminatedAt,
    instantDrink,
  });

  const r1 = computeHunterResults([make('A', 4, 5), make('B', 1, 2), make('C', 1, 0)]);
  assert.deepEqual(r1.winners, ['A']);
  assert.deepEqual(r1.drinkers.sort(), ['B', 'C']);
  assert.deepEqual(r1.instantDrinkers, []);

  const r2 = computeHunterResults([make('A', 3, 2), make('B', 2, 1), make('C', 0, 1, true, 24.5)]);
  assert.deepEqual(r2.winners, ['A']);
  assert.deepEqual(r2.instantDrinkers, ['C']);
  assert.deepEqual(r2.drinkers, ['C']);
});

test('quiet special player advantage gives wider parent block hitbox and faster rescue spawns', () => {
  const s = createGameState({
    players: ['Star', 'Normal'],
    boost: { Star: { shieldMult: QUIET_SHIELD_MULT, rescueMult: QUIET_RESCUE_MULT } },
    W,
    H,
    rng: () => 0.5,
  });
  const star = s.players[0];
  const norm = s.players[1];

  assert.ok(star.rescueCooldown < norm.rescueCooldown);

  const grazeDist = m.parentRadius * 1.12 + m.bulletRadius;
  s.bullets.push({ id: 7001, x: star.parent.x + grazeDist, y: star.parent.y, vx: 0, vy: 0, r: m.bulletRadius });
  s.bullets.push({ id: 7002, x: norm.parent.x + grazeDist, y: norm.parent.y, vx: 0, vy: 0, r: m.bulletRadius });
  star.babies = [{ id: 1, x: 20, y: 20 }];
  norm.babies = [{ id: 2, x: 20, y: H - 20 }];
  stepGame(s, 0.016, () => 0.5);

  assert.equal(star.blocked, 1);
  assert.equal(norm.blocked, 0);
});
