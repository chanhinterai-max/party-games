import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUND_DURATION,
  INITIAL_BABIES,
  QUIET_SHIELD_MULT,
  QUIET_RESCUE_MULT,
  arenaMetrics,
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

const W = 390, H = 520;
const m = arenaMetrics(W, H);

test('2P / 3P / 4P zone clamping keeps entities strictly inside their own field and outside hunter ring', () => {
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
        const pt = clampToZone(px, py, z, count, W, H, m.parentRadius, m.hunterSafeRadius);
        // Must be inside canvas bounds
        assert.ok(pt.x >= m.parentRadius && pt.x <= W - m.parentRadius, `${count}P z${z} x out of bounds: ${pt.x}`);
        assert.ok(pt.y >= m.parentRadius && pt.y <= H - m.parentRadius, `${count}P z${z} y out of bounds: ${pt.y}`);
        // Must belong to its own zone
        assert.equal(zoneOfPoint(pt.x, pt.y, count, W, H), z, `${count}P z${z} leaked into another zone from (${px},${py}) -> (${pt.x.toFixed(1)},${pt.y.toFixed(1)})`);
        // Must stay outside center hunter safe ring
        const dist = Math.hypot(pt.x - m.cx, pt.y - m.cy);
        assert.ok(dist >= m.hunterSafeRadius + m.parentRadius - 0.5, `${count}P z${z} inside hunter ring: dist=${dist.toFixed(2)}`);
      }
    }
  }
});

test('multi-touch pointer binding moves each player independently within their own zone', () => {
  const s = createGameState({ players: ['Ana', 'Ben', 'Cam', 'Dan'], W, H });
  // Touch in TL (0) and BR (3) simultaneously
  assert.equal(bindPointer(s, 101, 40, 40), 0);
  assert.equal(bindPointer(s, 202, W - 40, H - 40), 3);
  // Try dragging pointer 101 all the way into BR corner — must stay clamped in TL (zone 0)
  movePointer(s, 101, W - 10, H - 10);
  assert.equal(zoneOfPoint(s.players[0].parent.targetX, s.players[0].parent.targetY, 4, W, H), 0);
  // Pointer 202 still bound to player 3
  movePointer(s, 202, 10, 10);
  assert.equal(zoneOfPoint(s.players[3].parent.targetX, s.players[3].parent.targetY, 4, W, H), 3);
  releasePointer(s, 101);
  assert.equal(s.players[0].parent.pointerId, null);
  assert.equal(s.players[3].parent.pointerId, 202);
});

test('fire rate and bullet speed escalate smoothly over the 60s round', () => {
  const r0 = fireRateAt(0);
  const r30 = fireRateAt(30);
  const r60 = fireRateAt(60);
  assert.ok(r0 >= 1.2 && r0 <= 1.6, `start rate ${r0}`);
  assert.ok(r30 > r0 && r60 > r30, `must escalate: ${r0} < ${r30} < ${r60}`);
  assert.ok(r60 >= 4.5 && r60 <= 5.8, `end rate ${r60}`);

  const s0 = bulletSpeedAt(0, m.minDim);
  const s60 = bulletSpeedAt(60, m.minDim);
  assert.ok(s60 > s0 * 1.5, `bullet speed should ramp up: ${s0} -> ${s60}`);
});

test('parent absorbs bullets (invincible) while babies die in 1 shot and trigger INSTANT DRINK at 0', () => {
  const s = createGameState({ players: ['Mia', 'Leo'], W, H });
  const p0 = s.players[0];
  assert.equal(p0.babies.length, INITIAL_BABIES);

  // Place a bullet directly hitting p0's parent
  s.bullets.push({ id: 9001, x: p0.parent.x, y: p0.parent.y, vx: 0, vy: -100, r: m.bulletRadius });
  stepGame(s, 0.016, () => 0.5);
  assert.equal(p0.blocked, 1);
  assert.ok(p0.parent.shieldFlash > 0);
  assert.equal(p0.babies.length, INITIAL_BABIES);
  assert.equal(s.bullets.length, 0);

  // Kill all 3 babies of p0 one by one
  for (let k = 0; k < INITIAL_BABIES; k++) {
    const b = p0.babies[0];
    s.bullets.push({ id: 9100 + k, x: b.x, y: b.y, vx: 0, vy: -100, r: m.bulletRadius });
    stepGame(s, 0.016, () => 0.5);
  }
  assert.equal(p0.babies.length, 0);
  assert.equal(p0.eliminated, true);
  assert.equal(p0.instantDrink, true);
  // In 2P, only 1 active player remains -> endDelay starts and finishes shortly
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

  // Tie for fewest babies (both 1) -> both drink
  const r1 = computeHunterResults([make('A', 4, 5), make('B', 1, 2), make('C', 1, 0)]);
  assert.deepEqual(r1.winners, ['A']);
  assert.deepEqual(r1.drinkers.sort(), ['B', 'C']);
  assert.deepEqual(r1.instantDrinkers, []);

  // Someone eliminated (0 babies) -> instant drinker & drinker
  const r2 = computeHunterResults([make('A', 3, 2), make('B', 2, 1), make('C', 0, 1, true, 24.5)]);
  assert.deepEqual(r2.winners, ['A']);
  assert.deepEqual(r2.instantDrinkers, ['C']);
  assert.deepEqual(r2.drinkers, ['C']);

  // Tie for winner
  const r3 = computeHunterResults([make('A', 3, 5), make('B', 3, 2), make('C', 1, 0)]);
  assert.deepEqual(r3.winners.sort(), ['A', 'B']);
  assert.deepEqual(r3.drinkers, ['C']);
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

  // Initial rescue cooldown is shorter for the boosted player
  assert.ok(star.rescueCooldown < norm.rescueCooldown, `expected ${star.rescueCooldown} < ${norm.rescueCooldown}`);

  // Grazing bullet at 1.12x parentRadius + bulletRadius: blocked by Star (1.2x), missed by Normal (1.0x)
  const grazeDist = m.parentRadius * 1.12 + m.bulletRadius;
  s.bullets.push({ id: 7001, x: star.parent.x + grazeDist, y: star.parent.y, vx: 0, vy: 0, r: m.bulletRadius });
  s.bullets.push({ id: 7002, x: norm.parent.x + grazeDist, y: norm.parent.y, vx: 0, vy: 0, r: m.bulletRadius });
  // Move babies out of the way so we only test parent hitbox
  star.babies = [{ id: 1, x: 20, y: 20 }];
  norm.babies = [{ id: 2, x: 20, y: H - 20 }];
  stepGame(s, 0.016, () => 0.5);

  assert.equal(star.blocked, 1, 'quiet boosted player should absorb grazing bullet');
  assert.equal(norm.blocked, 0, 'normal player should not absorb grazing bullet');
});
