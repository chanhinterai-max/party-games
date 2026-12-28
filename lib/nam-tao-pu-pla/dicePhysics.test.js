import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSim, resolvePair, stepSim, dragTray, beginShake, releaseShake, pairDistances, collisionDist, COLLISION_FACTOR,
} from './dicePhysics.js';

const TOP_ROT = { gourd: [-180, -180], crab: [0, 180], fish: [-180, 90], tiger: [-180, -90], chicken: [-90, -180], prawn: [90, -180] };

test('die-to-die collision separates overlap and reverses relative normal velocity (bounce, no pass-through)', () => {
  const S = createSim(360, 200);
  const size = S.size;
  assert.ok(COLLISION_FACTOR >= 1.05);
  const [A, B] = S.dice;
  A.settled = false; B.settled = false;
  A.x = 150; A.y = 100; B.x = 150 + size * 0.6; B.y = 100; // overlapping
  A.vx = 300; B.vx = -200; A.vy = 0; B.vy = 0;
  const hit = resolvePair(A, B, size);
  assert.equal(hit, true);
  const dist = Math.hypot(B.x - A.x, B.y - A.y);
  assert.ok(dist >= collisionDist(size) - 1e-6, `separated: ${dist} >= ${collisionDist(size)}`);
  const rel = B.vx - A.vx;
  assert.ok(rel > 0, `relative normal velocity reversed: ${rel}`);
  assert.ok(Math.abs(A.wz) + Math.abs(B.wz) + Math.abs(A.wx) + Math.abs(B.wx) + Math.abs(A.wy) + Math.abs(B.wy) > 0, 'spin kick transferred');
});

test('shaken dice never overlap or pass through each other while coasting, and settle on targets', () => {
  for (let trial = 0; trial < 12; trial++) {
    const S = createSim(370, 190);
    beginShake(S);
    let dir = 1;
    for (let k = 0; k < 14; k++) { dragTray(S, dir * 22, (k % 3 - 1) * 14, 0.016); dir = -dir; stepSim(S, 0.016, TOP_ROT); }
    assert.equal(releaseShake(S), true, 'real shake counts');
    const results = ['prawn', 'fish', 'tiger'];
    let minRatio = Infinity;
    for (let f = 0; f < 600 && S.mode !== 'done'; f++) {
      stepSim(S, 0.016, TOP_ROT, results);
      const ds = pairDistances(S);
      // ignore pairs where one die flies over the other
      [[0, 1], [0, 2], [1, 2]].forEach(([a, b], i) => {
        if (Math.abs(S.dice[a].z - S.dice[b].z) <= S.size * 0.9) minRatio = Math.min(minRatio, ds[i] / S.size);
      });
    }
    assert.equal(S.mode, 'done', 'all dice settled');
    assert.ok(minRatio >= COLLISION_FACTOR - 0.03, `min pair distance ratio ${minRatio}`);
    S.dice.forEach((d, i) => {
      assert.equal(d.target, results[i]);
      const rzm = ((d.rz % 360) + 360) % 360;
      assert.ok(rzm < 1e-6 || Math.abs(rzm - 360) < 1e-6, `rz ${d.rz}`);
    });
  }
});

test('tiny accidental drag does not count as a shake', () => {
  const S = createSim(370, 190);
  beginShake(S);
  dragTray(S, 4, 3, 0.05);
  assert.equal(releaseShake(S), false);
  assert.equal(S.mode, 'shake');
});

test('3D cube: every icon settles facing the camera straight on and upright (CSS transform chain)', async () => {
  const { SYMBOLS, FACE_OF, FACE_MATRIX, cubeMatrix, targetRotation, mul, mv, visibleFace } = await import('./cubeOrientation.js');
  const close = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
  for (const sym of SYMBOLS) {
    const [rx, ry, rz] = targetRotation(sym);
    assert.equal(((rz % 360) + 360) % 360, 0, 'rz settles to a multiple of 360');
    const M = mul(cubeMatrix(rx, ry, rz), FACE_MATRIX[FACE_OF[sym]]);
    const r = 32;
    assert.ok(close(mv(M, [0, 0, r]), [0, 0, r]), `${sym}: face centre maps to +Z (toward camera)`);
    assert.ok(close(mv(M, [0, -1, 0]), [0, -1, 0]), `${sym}: icon up maps to screen up`);
    const v = visibleFace(rx, ry, rz);
    assert.equal(v.face, sym);
    assert.equal(v.upright, true);
    // rz at any multiple of 360 keeps it upright
    assert.equal(visibleFace(rx, ry, rz + 720).face, sym);
    assert.equal(visibleFace(rx, ry, -360).upright, true);
  }
});

test('two settled dice that overlap are still pushed apart', async () => {
  const { resolvePair } = await import('./dicePhysics.js');
  const S = createSim(360, 200);
  const [A, B] = S.dice;
  A.settled = true; B.settled = true;
  A.x = 150; A.y = 100; B.x = 150 + S.size * 0.7; B.y = 100;
  resolvePair(A, B, S.size);
  assert.ok(Math.hypot(B.x - A.x, B.y - A.y) >= collisionDist(S.size) - 1e-6);
});

test('v19.7 final table bounce on finger release: dice launched up (vz > 0, airborne z > 0) with fresh spin', () => {
  const S = createSim(366, 240);
  beginShake(S);
  let dir = 1;
  for (let k = 0; k < 10; k++) { dragTray(S, dir * 18, (k % 2) * 8, 0.016); dir = -dir; stepSim(S, 0.016, TOP_ROT); }
  // gently slide: damp motion before release to mimic a careful player
  for (const d of S.dice) { d.vx *= 0.05; d.vy *= 0.05; d.vz = 0; d.z = 0; }
  assert.equal(releaseShake(S), true);
  assert.equal(S.launches, 1);
  assert.notEqual(S.tableBounceT, null, 'tray table-bounce animation starts');
  for (const d of S.dice) {
    assert.ok(d.vz > 500, `upward launch vz ${d.vz}`);
    assert.ok(Math.hypot(d.vx, d.vy) > 200, 'fresh horizontal scatter');
    assert.ok(Math.hypot(d.wx, d.wy, d.wz) > 900, 'strong 3D spin');
  }
  let apex = 0;
  for (let f = 0; f < 40; f++) { stepSim(S, 0.016, TOP_ROT, ['prawn', 'fish', 'tiger']); apex = Math.max(apex, ...S.dice.map((d) => d.z)); }
  assert.ok(apex > 100, `dice soar up, apex ${apex}`);
  assert.ok(1 + Math.min(150, apex) / 380 > 1.25, 'apex scale clearly above 1.15');
});

test('v19.7 tiny drag does not trigger the final table bounce', () => {
  const S = createSim(366, 240);
  beginShake(S);
  dragTray(S, 3, 2, 0.05);
  assert.equal(releaseShake(S), false);
  assert.equal(S.launches || 0, 0);
});

test('v19.7 wider 1.28 × size collision margin and strong elastic velocity reversal', async () => {
  const { DIE_RESTITUTION } = await import('./dicePhysics.js');
  assert.equal(COLLISION_FACTOR, 1.28);
  assert.equal(DIE_RESTITUTION, 0.86);
  const S = createSim(366, 240);
  const size = S.size;
  const [A, B] = S.dice;
  A.settled = false; B.settled = false;
  // gap of 1.15 × size: would not touch at the old 1.08 margin, touches now
  A.x = 120; A.y = 120; B.x = 120 + size * 1.15; B.y = 120;
  A.vx = 300; B.vx = -300; A.vy = B.vy = 0;
  assert.equal(resolvePair(A, B, size), true);
  assert.ok(Math.hypot(B.x - A.x, B.y - A.y) >= size * 1.28 - 1e-6);
  const rel = B.vx - A.vx;
  assert.ok(rel >= 600 * 0.86 - 1e-6, `elastic reversal: ${rel}`);
  assert.ok(A.vx < 0 && B.vx > 0, 'both dice bounce apart');

  // slow tangential contact pops apart with at least the minimum bounce
  const T = createSim(366, 240);
  const [C, D] = T.dice;
  C.settled = false; D.settled = false;
  C.x = 120; C.y = 120; D.x = 120; D.y = 120 + size * 1.1;
  C.vx = 20; D.vx = 20; C.vy = 0; D.vy = 0;
  resolvePair(C, D, size);
  assert.ok(D.vy - C.vy >= 90, `min separation kick ${D.vy - C.vy}`);
});

test('v19.7 settled dice stay >= 1.28 × size apart and inside the tray, including small 375×667 trays', () => {
  for (const [W, H] of [[366, 250], [351, 200], [351, 150], [351, 125]]) {
    for (let trial = 0; trial < 15; trial++) {
      const S = createSim(W, H);
      beginShake(S);
      let dir = 1;
      for (let k = 0; k < 12; k++) { dragTray(S, dir * 20, (k % 3 - 1) * 12, 0.016); dir = -dir; stepSim(S, 0.016, TOP_ROT); }
      assert.equal(releaseShake(S), true);
      for (let f = 0; f < 700 && S.mode !== 'done'; f++) stepSim(S, 0.016, TOP_ROT, ['gourd', 'crab', 'prawn']);
      assert.equal(S.mode, 'done');
      for (const dist of pairDistances(S)) assert.ok(dist >= S.size * 1.28 - 0.01, `${W}x${H} pair ${dist / S.size}`);
      for (const d of S.dice) {
        const half = d.size / 2;
        assert.ok(d.x - half >= 12 - 0.01 && d.x + half <= W - 12 + 0.01, 'inside horizontal walls');
        assert.ok(d.y - half >= 12 - 0.01 && d.y + half <= H - 12 + 0.01, 'inside vertical walls');
      }
    }
  }
});
