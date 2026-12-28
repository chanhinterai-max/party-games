// v19.5 dice tray rigid-body physics (pure, unit-testable). Used by components/nam-tao-pu-pla/DiceTray3D.js.
// Units: px, seconds. Angles in degrees, angular velocity in deg/s.

export const DIE_RESTITUTION = 0.86; // die-to-die (v19.7: snappier elastic ricochet)
export const WALL_RESTITUTION = 0.62; // tray walls
export const COLLISION_FACTOR = 1.28; // v19.7: collision diameter = dieSize * factor (rotating cube diagonal ~1.41, wider margin avoids corner clipping)
export const WALL = 12;
export const GRAVITY = 1500;
export const SUBSTEPS = 2;
export const MIN_BOUNCE = 120; // px/s minimum separation speed for slow / tangential die-to-die contacts
export const FLOOR_RESTITUTION = 0.46;
// v19.7 anti-cheat final table bounce on finger release
export const LAUNCH_VZ = 640; // px/s upward impulse (apex ~135 px)
export const TABLE_BOUNCE_MS = 160;

export const collisionDist = (size) => size * COLLISION_FACTOR;

export function makeDie(i, W, H, size) {
  return {
    i,
    x: W * (0.25 + 0.25 * i),
    y: H * 0.55,
    z: 0,
    vx: 0, vy: 0, vz: 0,
    rx: -90, ry: -180, rz: i * 17 - 17, // chicken facing viewer
    wx: 0, wy: 0, wz: 0,
    size,
    target: null,
    settled: true,
    guiding: false,
    guide: null,
    guideT: 0,
  };
}

export function createSim(W, H) {
  const size = Math.round(Math.min(W / 4.3, H / 2.6, 74));
  return {
    W, H, size,
    dice: [0, 1, 2].map((i) => makeDie(i, W, H, size)),
    mode: 'idle', // idle | shake | coast | done
    t: 0,
    coastT: 0,
    trayX: 0, trayY: 0, trayVX: 0, trayVY: 0,
    travel: 0,
    minPairDist: Infinity,
    tableBounceT: null, // ms since the final table bounce started
    launches: 0,
    maxZ: 0,
  };
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Resolve one die-to-die contact. Returns true if the dice were touching.
export function resolvePair(A, B, size) {
  if (Math.abs(A.z - B.z) > size * 0.9) return false; // one is flying over the other
  let dx = B.x - A.x, dy = B.y - A.y;
  let dist = Math.hypot(dx, dy);
  const minD = collisionDist(size);
  if (dist >= minD) return false;
  if (dist < 1e-6) { dx = 1; dy = 0; dist = 1e-6; }
  const nx = dx / dist, ny = dy / dist;
  const aFixed = A.settled, bFixed = B.settled;
  const overlap = minD - dist;
  // Settled dice are only "fixed" against impulses; positions are always separated so dice never overlap.
  if (aFixed && bFixed) {
    A.x -= nx * overlap / 2; A.y -= ny * overlap / 2;
    B.x += nx * overlap / 2; B.y += ny * overlap / 2;
  } else if (!aFixed && !bFixed) {
    A.x -= nx * overlap / 2; A.y -= ny * overlap / 2;
    B.x += nx * overlap / 2; B.y += ny * overlap / 2;
  } else if (!aFixed) { A.x -= nx * overlap; A.y -= ny * overlap; }
  else if (!bFixed) { B.x += nx * overlap; B.y += ny * overlap; }

  const rel = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny; // < 0 → approaching
  const invA = aFixed ? 0 : 1, invB = bFixed ? 0 : 1;
  if (invA + invB > 0) {
    let sep = rel < 0 ? -DIE_RESTITUTION * rel : rel; // separation speed after an elastic bounce
    if (!aFixed && !bFixed) {
      // slow / tangential contact: minimum pop apart, tapering while dice are being guided onto their faces
      const taper = (A.guiding ? 0.45 : 1) * (B.guiding ? 0.45 : 1);
      const air = A.z > 1 || B.z > 1 ? 1.1 : 1;
      sep = Math.max(sep, MIN_BOUNCE * taper * air);
    } else if (rel >= 0) {
      sep = rel;
    }
    if (sep > rel) {
      const j = (sep - rel) / (invA + invB);
      if (!aFixed) { A.vx -= j * nx; A.vy -= j * ny; }
      if (!bFixed) { B.vx += j * nx; B.vy += j * ny; }
    }
    if (rel < 0) {
      const speed = -rel;
      // tangential component → spin kick
      const tx = -ny, ty = nx;
      const tang = (B.vx - A.vx) * tx + (B.vy - A.vy) * ty;
      const kick = clamp(speed * 0.9 + Math.abs(tang) * 0.4, 0, 900);
      for (const [D, sg] of [[A, -1], [B, 1]]) {
        if (D.settled || D.guiding) continue;
        D.wz += sg * (tang * 0.6) + sg * kick * 0.35;
        D.wx += sg * ny * kick * 0.6;
        D.wy += -sg * nx * kick * 0.6;
        if (speed > 140 && D.z <= 1) D.vz = Math.max(D.vz, Math.min(260, speed * 0.35)); // small hop
      }
    }
  }
  return true;
}

function walls(d, S) {
  const half = d.size / 2;
  const minX = WALL + half, maxX = S.W - WALL - half;
  const minY = WALL + half, maxY = S.H - WALL - half;
  const kick = (v) => clamp(Math.abs(v) * 0.45, 0, 700);
  if (d.x < minX) { d.x = minX; if (d.vx < 0) { d.vx = -d.vx * WALL_RESTITUTION; if (!d.guiding) { d.wz += d.vy * 0.25; d.wy += kick(d.vx + 200); } } }
  if (d.x > maxX) { d.x = maxX; if (d.vx > 0) { d.vx = -d.vx * WALL_RESTITUTION; if (!d.guiding) { d.wz -= d.vy * 0.25; d.wy -= kick(d.vx + 200); } } }
  if (d.y < minY) { d.y = minY; if (d.vy < 0) { d.vy = -d.vy * WALL_RESTITUTION; if (!d.guiding) { d.wz += d.vx * 0.25; d.wx -= kick(d.vy + 200); } } }
  if (d.y > maxY) { d.y = maxY; if (d.vy > 0) { d.vy = -d.vy * WALL_RESTITUTION; if (!d.guiding) { d.wz -= d.vx * 0.25; d.wx += kick(d.vy + 200); } } }
}

function integrate(d, S, h, shaking) {
  if (d.settled) return;
  d.x += d.vx * h;
  d.y += d.vy * h;
  d.z += d.vz * h;
  d.vz -= GRAVITY * h;
  if (d.z <= 0) {
    d.z = 0;
    if (d.vz < 0) {
      if (d.vz < -60) d.bounces = (d.bounces || 0) + 1;
      d.vz = -d.vz * FLOOR_RESTITUTION;
      if (d.vz < 50) d.vz = 0;
      d.wx *= 0.88; d.wy *= 0.88; d.wz *= 0.82;
      d.vx *= 0.92; d.vy *= 0.92;
    }
  }
  walls(d, S);
  const onFloor = d.z <= 0.5;
  const fr = Math.exp(-(onFloor ? (shaking ? 0.6 : 1.25) : 0.2) * h);
  d.vx *= fr; d.vy *= fr;
  if (!d.guiding) {
    d.rx += d.wx * h;
    d.ry += d.wy * h;
    d.rz += d.wz * h;
    const sd = Math.exp(-(onFloor ? 0.7 : 0.25) * h);
    d.wx *= sd; d.wy *= sd; d.wz *= sd;
  }
}

function clampInside(d, S) {
  const half = d.size / 2;
  d.x = clamp(d.x, WALL + half, S.W - WALL - half);
  d.y = clamp(d.y, WALL + half, S.H - WALL - half);
}

function collideAll(S) {
  const D = S.dice;
  for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) resolvePair(D[a], D[b], S.size);
  for (const d of D) if (!d.settled) walls(d, S);
  // walls may push dice back together: relax positions a few times, staying inside the tray
  for (let k = 0; k < 3; k++) {
    let touching = false;
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
      const A = D[a], B = D[b];
      if (Math.abs(A.z - B.z) > S.size * 0.9) continue;
      if (Math.hypot(B.x - A.x, B.y - A.y) < collisionDist(S.size) - 0.01) touching = true;
    }
    if (!touching) break;
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) separatePositions(D[a], D[b], S.size);
    for (const d of D) clampInside(d, S);
  }
}

// Position-only separation (no velocity change).
function separatePositions(A, B, size) {
  if (Math.abs(A.z - B.z) > size * 0.9) return;
  let dx = B.x - A.x, dy = B.y - A.y;
  let dist = Math.hypot(dx, dy);
  const minD = collisionDist(size);
  if (dist >= minD) return;
  if (dist < 1e-6) { dx = 1; dy = 0; dist = 1e-6; }
  const nx = dx / dist, ny = dy / dist;
  const overlap = minD - dist;
  const aFixed = A.settled, bFixed = B.settled;
  if (aFixed !== bFixed) {
    if (!aFixed) { A.x -= nx * overlap; A.y -= ny * overlap; } else { B.x += nx * overlap; B.y += ny * overlap; }
  } else {
    A.x -= nx * overlap / 2; A.y -= ny * overlap / 2;
    B.x += nx * overlap / 2; B.y += ny * overlap / 2;
  }
}

// After a tray resize: separate all pairs and keep dice inside the walls.
export function separateAll(S, iterations = 12) {
  for (let k = 0; k < iterations; k++) {
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) separatePositions(S.dice[a], S.dice[b], S.size);
    for (const d of S.dice) clampInside(d, S);
  }
}

export function pairDistances(S) {
  const D = S.dice;
  return [[0, 1], [0, 2], [1, 2]].map(([a, b]) => Math.hypot(D[b].x - D[a].x, D[b].y - D[a].y));
}

// Tray spring back to centre.
function traySpring(S, dt) {
  const k = 140, c = 16;
  S.trayVX += (-k * S.trayX - c * S.trayVX) * dt;
  S.trayVY += (-k * S.trayY - c * S.trayVY) * dt;
  S.trayX += S.trayVX * dt;
  S.trayY += S.trayVY * dt;
}

// Finger drag: offset (dx, dy) in px since last move, dt seconds.
export function dragTray(S, dx, dy, dt) {
  if (S.mode !== 'shake') return;
  S.trayX = clamp(S.trayX + dx * 0.6, -14, 14);
  S.trayY = clamp(S.trayY + dy * 0.6, -14, 14);
  S.travel += Math.hypot(dx, dy);
  const inv = 1 / Math.max(0.008, dt);
  const ax = clamp(-dx * inv * 9, -9000, 9000); // inertia: dice lag behind the tray
  const ay = clamp(-dy * inv * 9, -9000, 9000);
  for (const d of S.dice) {
    d.settled = false;
    d.vx = clamp(d.vx + ax * 0.016, -1400, 1400);
    d.vy = clamp(d.vy + ay * 0.016, -1400, 1400);
    const sp = Math.hypot(dx, dy);
    if (sp > 2) {
      d.wx += (Math.random() - 0.5) * sp * 40;
      d.wy += (Math.random() - 0.5) * sp * 40;
      d.wz += (Math.random() - 0.5) * sp * 30;
      if (d.z <= 1 && sp > 9) d.vz = Math.max(d.vz, 120 + Math.random() * 160);
    }
  }
}

export const MIN_SHAKE_TRAVEL = 36;

export function beginShake(S) {
  S.mode = 'shake';
  S.travel = 0;
  S.t = 0;
  for (const d of S.dice) { d.settled = false; d.guiding = false; d.guide = null; }
}

// Release finger. Returns true if the shake was strong enough to roll.
export function releaseShake(S) {
  if (S.mode !== 'shake') return false;
  const fast = S.dice.some((d) => Math.hypot(d.vx, d.vy) > 260);
  if (S.travel >= MIN_SHAKE_TRAVEL || (S.travel >= 20 && fast)) {
    S.mode = 'coast';
    S.coastT = 0;
    finalTableBounce(S);
    return true;
  }
  return false;
}

// v19.7 anti-cheat: on finger release the table gives a final bounce — all 3 dice are thrown up into the air
// with a strong upward impulse, a fresh random horizontal scatter and strong 3D spin, so a gently slid die
// cannot keep its face. Gravity brings them back with decreasing bounces.
export function finalTableBounce(S, rng = Math.random) {
  S.tableBounceT = 0;
  S.launches = (S.launches || 0) + 1;
  S.maxZ = 0;
  S.dice.forEach((d, i) => {
    d.settled = false;
    d.guiding = false;
    d.guide = null;
    d.vz = LAUNCH_VZ * (0.9 + rng() * 0.25);
    const ang = (i / 3) * Math.PI * 2 + rng() * 1.4;
    const sp = 260 + rng() * 260;
    d.vx = Math.cos(ang) * sp;
    d.vy = Math.sin(ang) * sp * 0.8;
    const spin = () => (rng() < 0.5 ? -1 : 1) * (720 + rng() * 900);
    d.wx = spin(); d.wy = spin(); d.wz = spin() * 0.7;
    d.bounces = 0;
  });
}

const mod360 = (a) => ((a % 360) + 360) % 360;
export function nearestAngle(cur, target) {
  const d = mod360(target - cur);
  return cur + (d > 180 ? d - 360 : d);
}

// Start smoothly steering a die onto its target orientation (Hermite curve carrying current spin).
export function startGuide(d, topRot) {
  const [tx0, ty0] = topRot[d.target] || [0, 0];
  const T = 0.75;
  d.guiding = true;
  d.guideT = 0;
  d.guide = {
    T,
    rx0: d.rx, ry0: d.ry, rz0: d.rz,
    tx: nearestAngle(d.rx, tx0), ty: nearestAngle(d.ry, ty0), tz: nearestAngle(d.rz, 0),
    mx: clamp(d.wx * T, -140, 140), my: clamp(d.wy * T, -140, 140), mz: clamp(d.wz * T, -90, 90),
  };
}

function guideStep(d, h, topRot) {
  const g = d.guide;
  d.guideT += h;
  const u = Math.min(1, d.guideT / g.T);
  const h10 = u * u * u - 2 * u * u + u;
  const h01 = -2 * u * u * u + 3 * u * u;
  d.rx = g.rx0 + h10 * g.mx + h01 * (g.tx - g.rx0);
  d.ry = g.ry0 + h10 * g.my + h01 * (g.ty - g.ry0);
  d.rz = g.rz0 + h10 * g.mz + h01 * (g.tz - g.rz0);
  if (u > 0.55 && u < 1) d.rz += Math.sin(((u - 0.55) / 0.45) * Math.PI * 2) * (1 - u) * 7;
  d.vx *= Math.exp(-5 * h);
  d.vy *= Math.exp(-5 * h);
  if (u >= 1 && d.z <= 0.5) {
    d.rx = g.tx; d.ry = g.ty; d.rz = g.tz;
    d.wx = d.wy = d.wz = 0;
    d.vx = d.vy = 0;
    d.settled = true;
    d.guiding = false;
  }
}

// Advance the simulation by dt. `results` = [3 symbols] once the roll outcome is known (coast).
export function stepSim(S, dt, topRot, results = null) {
  const steps = SUBSTEPS;
  const h = Math.min(dt, 0.034) / steps;
  for (let s = 0; s < steps; s++) {
    S.t += h;
    if (S.mode === 'coast') S.coastT += h;
    if (S.tableBounceT !== null && S.tableBounceT !== undefined) {
      S.tableBounceT += h * 1000;
      if (S.tableBounceT > TABLE_BOUNCE_MS) S.tableBounceT = null;
    }
    if (S.mode !== 'shake') traySpring(S, h);
    const shaking = S.mode === 'shake';
    for (const d of S.dice) {
      if (d.settled) continue;
      integrate(d, S, h, shaking);
      if (d.z > (S.maxZ || 0)) S.maxZ = d.z;
      if (d.guiding) guideStep(d, h, topRot);
    }
    if (S.mode === 'shake' || S.mode === 'coast') collideAll(S);

    if (S.mode === 'coast' && results) {
      S.dice.forEach((d, i) => {
        if (d.settled || d.guiding) return;
        d.target = results[i];
        const slow = Math.hypot(d.vx, d.vy) < 70 && d.z <= 1;
        const minCoast = 0.45 + i * 0.12;
        if ((S.coastT > minCoast && slow) || S.coastT > 2.2 + i * 0.15) startGuide(d, topRot);
      });
      if (S.dice.every((d) => d.settled)) { separateAll(S, 6); S.mode = 'done'; }
    }
    for (const dist of pairDistances(S)) {
      // record closest approach while airborne overlap is possible
      if (dist < S.minPairDist) S.minPairDist = dist;
    }
  }
}
