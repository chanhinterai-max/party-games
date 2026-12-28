import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROUND_DURATION,
  MIN_DURATION,
  MAX_DURATION,
  INITIAL_BABIES,
  MAX_RESCUES_PER_ZONE,
  WEAPONS,
  fireWeaponVolley,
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
  rescueSafeInset,
  randomRescuePoint,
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

test('dual-gun hunter fires strictly alternating left -> right -> left in the first 50% of time', () => {
  const s = createGameState({ players: ['Mia', 'Leo'], W, H, duration: 60, rng: () => 0.5 });
  const fired = [];
  for (let i = 0; i < 4; i++) {
    fireWeaponVolley(s, 'dual', -Math.PI / 2, { x: W / 2, y: 100, player: s.players[0] }, 0.2, () => 0.5);
    fired.push(s.hunter.lastGun);
  }
  assert.deepEqual(fired, ['left', 'right', 'left', 'right']);
  assert.equal(s.bullets.length, 4);
});

test('frenzy announcement & center shockwave trigger cleanly at 50% time', () => {
  const s = createGameState({ players: ['Mia', 'Leo'], W, H, duration: 20, rng: () => 0.5 });
  assert.equal(s.frenzyTriggered, false);
  assert.equal(s.frenzyBannerTimer, 0);
  s.elapsed = 9.8;
  stepGame(s, 0.04, () => 0.5);
  assert.equal(s.frenzyTriggered, false);
  s.elapsed = 9.98;
  stepGame(s, 0.04, () => 0.5);
  assert.equal(s.frenzyTriggered, true);
  assert.ok(s.frenzyBannerTimer > 1.5, 'banner should stay active ~1.9s');
  assert.ok(s.shockwaves.length >= 1, 'should emit expanding center shockwave');
});

test('all 5 weapons (dual, crossbow, shotgun, grenade, rocket) spawn, block, and explode cleanly', () => {
  assert.deepEqual(WEAPONS, ['dual', 'crossbow', 'shotgun', 'grenade', 'rocket']);

  const s1 = createGameState({ players: ['Mia', 'Leo'], W, H, duration: 60, rng: () => 0.5 });
  fireWeaponVolley(s1, 'crossbow', -Math.PI / 2, { x: W / 2, y: 120, player: s1.players[0] }, 0.3, () => 0.5);
  assert.equal(s1.bullets.length, 1);
  assert.equal(s1.bullets[0].kind, 'bolt');

  fireWeaponVolley(s1, 'shotgun', -Math.PI / 2, { x: W / 2, y: 120, player: s1.players[0] }, 0.3, () => 0.5);
  assert.equal(s1.bullets.filter((b) => b.kind === 'pellet').length, 3);

  const s2 = createGameState({ players: ['Mia', 'Leo'], W, H, duration: 60, rng: () => 0.5 });
  const p0 = s2.players[0];
  fireWeaponVolley(s2, 'rocket', -Math.PI / 2, { x: p0.parent.x, y: p0.parent.y, player: p0 }, 0.6, () => 0.5);
  const rocket = s2.bullets.find((b) => b.kind === 'rocket');
  assert.ok(rocket, 'rocket should spawn');
  rocket.x = p0.parent.x;
  rocket.y = p0.parent.y;
  stepGame(s2, 0.016, () => 0.5);
  assert.equal(p0.blocked, 1);
  assert.equal(p0.babies.length, INITIAL_BABIES, 'blocking rocket prevents splash damage');

  const s3 = createGameState({ players: ['Mia', 'Leo'], W, H, duration: 60, rng: () => 0.5 });
  const q0 = s3.players[0];
  fireWeaponVolley(s3, 'grenade', -Math.PI / 2, { x: q0.parent.x, y: q0.parent.y, player: q0 }, 0.6, () => 0.5);
  assert.equal(s3.grenades.length, 1);
  s3.grenades[0].flightElapsed = s3.grenades[0].flightDuration;
  s3.grenades[0].targetX = q0.parent.x;
  s3.grenades[0].targetY = q0.parent.y;
  stepGame(s3, 0.016, () => 0.5);
  assert.equal(s3.grenades.length, 0);
  assert.equal(q0.blocked, 1);
  assert.equal(q0.babies.length, INITIAL_BABIES);

  fireWeaponVolley(s3, 'grenade', -Math.PI / 2, { x: q0.babies[0].x, y: q0.babies[0].y, player: q0 }, 0.6, () => 0.5);
  const g2 = s3.grenades[0];
  g2.flightElapsed = g2.flightDuration;
  g2.targetX = q0.babies[0].x;
  g2.targetY = q0.babies[0].y;
  g2.x = q0.babies[0].x;
  g2.y = q0.babies[0].y;
  q0.parent.x = 25; q0.parent.y = 25;
  q0.parent.targetX = 25; q0.parent.targetY = 25;
  g2.fuse = 0.01;
  stepGame(s3, 0.02, () => 0.5);
  assert.equal(s3.grenades.length, 0);
  assert.ok(q0.babies.length < INITIAL_BABIES, 'grenade blast should catch unshielded baby');
});

test('multiple simultaneous rescue babies can spawn in a player field (up to MAX_RESCUES_PER_ZONE)', () => {
  let seed = 77;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const s = createGameState({ players: ['Mia', 'Leo'], W, H, duration: 60, rng });
  s.elapsed = 32;
  s.hunter.fireCooldown = 999;
  let maxSeen = 0;
  for (let i = 0; i < 450; i++) {
    stepGame(s, 0.04, rng);
    for (const p of s.players) {
      if (p.rescues.length > maxSeen) maxSeen = p.rescues.length;
    }
  }
  assert.ok(maxSeen >= 2 && maxSeen <= MAX_RESCUES_PER_ZONE, `expected 2..3 simultaneous rescues, saw ${maxSeen}`);
});

test('v18.3 rescue babies always spawn with a safe inset margin away from all screen edges', () => {
  let seed = 2026;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const inset = rescueSafeInset(W, H);
  assert.ok(inset >= 48, `inset ${inset}`);
  for (const count of [2, 3, 4]) {
    for (let z = 0; z < count; z++) {
      for (let i = 0; i < 400; i++) {
        const pt = randomRescuePoint(z, count, W, H, m.rescueRadius, m.roadHalfWidth, m.hubRadius, rng);
        assert.ok(pt.x >= inset - 0.01 && pt.x <= W - inset + 0.01, `${count}P z${z} x near edge: ${pt.x}`);
        assert.ok(pt.y >= inset - 0.01 && pt.y <= H - inset + 0.01, `${count}P z${z} y near edge: ${pt.y}`);
        assert.equal(zoneOfPoint(pt.x, pt.y, count, W, H), z, `${count}P z${z} rescue leaked zone`);
        assert.ok(distanceToRoad(pt.x, pt.y, count, W, H) >= m.roadHalfWidth + m.rescueRadius - 0.5, `${count}P z${z} rescue on road`);
      }
    }
  }

  // Full game: every rescue that appears is safely inset
  for (const players of [['A', 'B'], ['A', 'B', 'C'], ['A', 'B', 'C', 'D']]) {
    const s = createGameState({ players, W, H, duration: 60, rng });
    s.hunter.fireCooldown = 999;
    let seen = 0;
    for (let i = 0; i < 1500 && !s.finished; i++) {
      stepGame(s, 0.04, rng);
      for (const p of s.players) {
        for (const r of p.rescues) {
          seen++;
          assert.ok(r.x >= inset - 0.01 && r.x <= W - inset + 0.01 && r.y >= inset - 0.01 && r.y <= H - inset + 0.01,
            `${players.length}P rescue near edge at (${r.x.toFixed(1)}, ${r.y.toFixed(1)})`);
        }
      }
    }
    assert.ok(seen > 0, `${players.length}P should spawn rescues`);
  }
});

test('v18.3 rescue babies wander over time while staying strictly within safe inset bounds of their own field', () => {
  let seed = 99;
  const rng = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const inset = rescueSafeInset(W, H);
  for (const players of [['A', 'B'], ['A', 'B', 'C'], ['A', 'B', 'C', 'D']]) {
    const count = players.length;
    const s = createGameState({ players, W, H, duration: 120, rng });
    s.hunter.fireCooldown = 999;
    const tracked = new Map(); // id -> { start, maxMove, zone }
    for (let i = 0; i < 2200 && !s.finished; i++) {
      stepGame(s, 0.04, rng);
      for (const p of s.players) {
        for (const r of p.rescues) {
          if (!tracked.has(r.id)) tracked.set(r.id, { x: r.x, y: r.y, maxMove: 0, zone: p.index, steps: 0 });
          const t = tracked.get(r.id);
          t.steps++;
          t.maxMove = Math.max(t.maxMove, Math.hypot(r.x - t.x, r.y - t.y));
          assert.ok(r.x >= inset - 0.01 && r.x <= W - inset + 0.01 && r.y >= inset - 0.01 && r.y <= H - inset + 0.01,
            `${count}P wandering rescue near edge (${r.x.toFixed(1)}, ${r.y.toFixed(1)})`);
          assert.equal(zoneOfPoint(r.x, r.y, count, W, H), p.index, `${count}P wandering rescue left its field`);
          assert.ok(distanceToRoad(r.x, r.y, count, W, H) >= m.roadHalfWidth + m.rescueRadius - 0.5, `${count}P wandering rescue on road`);
        }
      }
    }
    const longLived = [...tracked.values()].filter((t) => t.steps >= 50);
    assert.ok(longLived.length > 0, `${count}P should have rescues alive for a while`);
    assert.ok(longLived.some((t) => t.maxMove > 20), `${count}P rescues should visibly wander (max moves: ${longLived.map((t) => t.maxMove.toFixed(1))})`);
  }
});
