// Pure physics & rules engine for Hunter & Babies (麻鷹捉雞仔) — v18.2
// Features: configurable 15–120s duration (5s step, default 60s), road network separating
// 2P / 3P / 4P fields with center junction radial countdown hub, strict road clearance for
// parents & babies, patrolling Dual-Gun Hunter moving along roads at random fast/slow pace,
// alternating left/right shots in 0..50%, Frenzy announcement + steeper acceleration at 50%+,
// random weapon arsenal (dual, crossbow, shotgun, grenade, rocket), and multi-rescue spawns.
import { animalById, ZONE_PALETTES } from './animals.js';

export const ROUND_DURATION = 60;
export const MIN_DURATION = 15;
export const MAX_DURATION = 120;
export const DURATION_STEP = 5;

export const INITIAL_BABIES = 3;
export const MAX_BABIES = 8;
export const MAX_RESCUES_PER_ZONE = 3;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;
export const FRENZY_BANNER_DURATION = 1.9;

export const WEAPONS = ['dual', 'crossbow', 'shotgun', 'grenade', 'rocket'];

// Quiet special-player default advantage (never displayed to regular players)
export const QUIET_SHIELD_MULT = 1.2;  // +20% wider parent shield/block hitbox
export const QUIET_RESCUE_MULT = 1.35; // 1.35x faster rescue baby spawns in their zone

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function cleanDuration(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return ROUND_DURATION;
  const stepped = Math.round(n / DURATION_STEP) * DURATION_STEP;
  return clamp(stepped, MIN_DURATION, MAX_DURATION);
}

// 3-player equal 120° pie slices:
//   0 = Top        [-150°, -30°)   center -90°
//   1 = Bot-Right  [ -30°, +90°)   center +30°
//   2 = Bot-Left   [ +90°, +210°)  center +150°
export const PIE3_START = (-5 * Math.PI) / 6; // -150°
export const PIE3_STEP = (2 * Math.PI) / 3;   //  120°

function normalizeAngleFrom(a, start) {
  let d = (a - start) % (2 * Math.PI);
  if (d < 0) d += 2 * Math.PI;
  return start + d;
}

// Maximum ray length from (cx, cy) along angle `a` that stays inside [minX, maxX] x [minY, maxY]
export function maxRayInBox(cx, cy, a, minX, maxX, minY, maxY) {
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  let tMax = Infinity;
  if (ca > 1e-6) tMax = Math.min(tMax, (maxX - cx) / ca);
  else if (ca < -1e-6) tMax = Math.min(tMax, (minX - cx) / ca);
  if (sa > 1e-6) tMax = Math.min(tMax, (maxY - cy) / sa);
  else if (sa < -1e-6) tMax = Math.min(tMax, (minY - cy) / sa);
  return Number.isFinite(tMax) ? Math.max(0, tMax) : 0;
}

export function arenaMetrics(W, H) {
  const minDim = Math.min(W, H);
  const roadHalfWidth = Math.max(15, minDim * 0.055);
  // Generous roundabout hub so the center radial countdown clock is crisp & unobstructed
  const hubRadius = Math.max(27, roadHalfWidth * 1.56);
  return {
    W,
    H,
    cx: W / 2,
    cy: H / 2,
    minDim,
    roadHalfWidth,
    hubRadius,
    hunterRadius: Math.max(14, roadHalfWidth * 0.94),
    hunterSafeRadius: hubRadius,
    parentRadius: minDim * 0.055,
    babyRadius: minDim * 0.030,
    bulletRadius: minDim * 0.017,
    rescueRadius: minDim * 0.037,
    grenadeBlastRadius: minDim * 0.15,
    rocketSplashRadius: minDim * 0.115,
    edgePad: 10,
  };
}

// Road arms radiating from the center hub (cx, cy) that the Hunter patrols along.
export function roadArms(playerCount, W, H, margin = 24) {
  const cx = W / 2;
  const cy = H / 2;
  const m = Math.max(8, margin);
  if (playerCount === 2) {
    return [
      { angle: Math.PI, len: Math.max(10, cx - m) },
      { angle: 0, len: Math.max(10, W - cx - m) },
    ];
  }
  if (playerCount === 3) {
    return [0, 1, 2].map((k) => {
      const angle = PIE3_START + k * PIE3_STEP;
      const len = Math.max(10, maxRayInBox(cx, cy, angle, m, W - m, m, H - m));
      return { angle, len };
    });
  }
  // 4P crossroad (+)
  return [
    { angle: Math.PI, len: Math.max(10, cx - m) },
    { angle: 0, len: Math.max(10, W - cx - m) },
    { angle: -Math.PI / 2, len: Math.max(10, cy - m) },
    { angle: Math.PI / 2, len: Math.max(10, H - cy - m) },
  ];
}

// Shortest distance from point (x, y) to the road centerlines (0 = right on the road).
export function distanceToRoad(x, y, playerCount, W, H) {
  const cx = W / 2;
  const cy = H / 2;
  if (playerCount === 2) return Math.abs(y - cy);
  if (playerCount === 4) return Math.min(Math.abs(x - cx), Math.abs(y - cy));
  // 3P: minimum distance to the 3 rays at PIE3_START + k * PIE3_STEP
  let best = Infinity;
  const dx = x - cx;
  const dy = y - cy;
  for (let k = 0; k < 3; k++) {
    const a = PIE3_START + k * PIE3_STEP;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const proj = dx * ux + dy * uy;
    const d = proj >= 0 ? Math.abs(dx * -uy + dy * ux) : Math.hypot(dx, dy);
    if (d < best) best = d;
  }
  return best;
}

export function zoneOfPoint(x, y, playerCount, W, H) {
  const cx = W / 2;
  const cy = H / 2;
  if (playerCount === 2) return y < cy ? 0 : 1;
  if (playerCount === 3) {
    const a = normalizeAngleFrom(Math.atan2(y - cy, x - cx), PIE3_START);
    return Math.min(2, Math.floor((a - PIE3_START) / PIE3_STEP));
  }
  const right = x >= cx ? 1 : 0;
  const bottom = y >= cy ? 2 : 0;
  return right + bottom;
}

export function zoneCenterAngle(zoneIndex, playerCount) {
  if (playerCount === 2) return zoneIndex === 0 ? -Math.PI / 2 : Math.PI / 2;
  if (playerCount === 3) return PIE3_START + (zoneIndex + 0.5) * PIE3_STEP;
  const angles = [(-3 * Math.PI) / 4, -Math.PI / 4, (3 * Math.PI) / 4, Math.PI / 4];
  return angles[zoneIndex] ?? 0;
}

// Clamp (x, y) strictly inside player `zoneIndex`'s own field — strictly outside the road
// surface and central hub intersection, and inside the viewport margins.
export function clampToZone(x, y, zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius) {
  const cx = W / 2;
  const cy = H / 2;
  const pad = entityRadius + 4;
  const rhw = roadHalfWidth ?? Math.max(15, Math.min(W, H) * 0.055);
  const hub = hubRadius ?? Math.max(27, rhw * 1.56);
  const roadClear = rhw + entityRadius + 2;
  const hubClear = hub + entityRadius + 2;

  if (playerCount === 2) {
    let nx = clamp(x, pad, W - pad);
    let ny = zoneIndex === 0
      ? clamp(y, pad, cy - roadClear)
      : clamp(y, cy + roadClear, H - pad);
    const dx = nx - cx;
    const dy = ny - cy;
    const d = Math.hypot(dx, dy);
    if (d < hubClear) {
      const signY = zoneIndex === 0 ? -1 : 1;
      const needY = Math.sqrt(Math.max(0, hubClear * hubClear - dx * dx));
      ny = cy + signY * Math.max(roadClear, needY);
      ny = zoneIndex === 0 ? clamp(ny, pad, cy - roadClear) : clamp(ny, cy + roadClear, H - pad);
    }
    return { x: nx, y: ny };
  }

  if (playerCount === 4) {
    const isLeft = zoneIndex === 0 || zoneIndex === 2;
    const isTop = zoneIndex === 0 || zoneIndex === 1;
    let nx = isLeft ? clamp(x, pad, cx - roadClear) : clamp(x, cx + roadClear, W - pad);
    let ny = isTop ? clamp(y, pad, cy - roadClear) : clamp(y, cy + roadClear, H - pad);
    const dx = nx - cx;
    const dy = ny - cy;
    const d = Math.hypot(dx, dy);
    if (d < hubClear) {
      const outA = d > 1e-4 ? Math.atan2(dy, dx) : zoneCenterAngle(zoneIndex, 4);
      nx = cx + Math.cos(outA) * hubClear;
      ny = cy + Math.sin(outA) * hubClear;
      nx = isLeft ? clamp(nx, pad, cx - roadClear) : clamp(nx, cx + roadClear, W - pad);
      ny = isTop ? clamp(ny, pad, cy - roadClear) : clamp(ny, cy + roadClear, H - pad);
    }
    return { x: nx, y: ny };
  }

  // 3-player pie slices with strict perpendicular clearance `roadClear` from both boundary rays
  const a0 = PIE3_START + zoneIndex * PIE3_STEP;
  const a1 = a0 + PIE3_STEP;
  const aMid = (a0 + a1) / 2;

  const n0x = -Math.sin(a0), n0y = Math.cos(a0);
  const n1x = Math.sin(a1), n1y = -Math.cos(a1);

  let dx = x - cx;
  let dy = y - cy;

  for (let pass = 0; pass < 4; pass++) {
    const s0 = dx * n0x + dy * n0y;
    if (s0 < roadClear) { dx += (roadClear - s0) * n0x; dy += (roadClear - s0) * n0y; }
    const s1 = dx * n1x + dy * n1y;
    if (s1 < roadClear) { dx += (roadClear - s1) * n1x; dy += (roadClear - s1) * n1y; }
    if (dx * n0x + dy * n0y < roadClear || dx * n1x + dy * n1y < roadClear) {
      const minApex = roadClear / Math.sin(PIE3_STEP / 2) + 1;
      dx = Math.cos(aMid) * minApex;
      dy = Math.sin(aMid) * minApex;
    }
    const dist = Math.hypot(dx, dy);
    if (dist < hubClear) {
      const outA = dist > 1e-4 ? Math.atan2(dy, dx) : aMid;
      dx = Math.cos(outA) * hubClear;
      dy = Math.sin(outA) * hubClear;
    }
    dx = clamp(cx + dx, pad, W - pad) - cx;
    dy = clamp(cy + dy, pad, H - pad) - cy;
  }
  // Final safety check on road & hub clearance
  const f0 = dx * n0x + dy * n0y;
  if (f0 < roadClear) { dx += (roadClear - f0) * n0x; dy += (roadClear - f0) * n0y; }
  const f1 = dx * n1x + dy * n1y;
  if (f1 < roadClear) { dx += (roadClear - f1) * n1x; dy += (roadClear - f1) * n1y; }
  const fDist = Math.hypot(dx, dy);
  if (fDist < hubClear) {
    const rSafe = Math.max(hubClear, roadClear / Math.sin(PIE3_STEP / 2) + 1);
    dx = Math.cos(aMid) * rSafe;
    dy = Math.sin(aMid) * rSafe;
  }

  return { x: clamp(cx + dx, pad, W - pad), y: clamp(cy + dy, pad, H - pad) };
}

// v18.3: generous safe inset from all 4 screen edges so rescue babies never spawn (or wander)
// near edges where fingers / edge-swipes struggle to reach them.
export function rescueSafeInset(W, H) {
  return Math.max(48, Math.min(W, H) * 0.13);
}

// Clamp a rescue baby strictly inside its own field AND inside the safe edge inset
// (away from screen edges, roads, and the center hub).
export function clampRescuePoint(x, y, zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius) {
  const inset = Math.max(rescueSafeInset(W, H), entityRadius + 4);
  const lo = (v, a, b) => (a > b ? (a + b) / 2 : clamp(v, a, b));
  let pt = clampToZone(x, y, zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius);
  for (let i = 0; i < 3; i++) {
    const nx = lo(pt.x, inset, W - inset);
    const ny = lo(pt.y, inset, H - inset);
    pt = clampToZone(nx, ny, zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius);
    if (pt.x >= inset - 0.01 && pt.x <= W - inset + 0.01 && pt.y >= inset - 0.01 && pt.y <= H - inset + 0.01) break;
  }
  // Fallback: walk along the zone's center ray until the point is safely inset.
  if (pt.x < inset - 0.01 || pt.x > W - inset + 0.01 || pt.y < inset - 0.01 || pt.y > H - inset + 0.01) {
    const a = zoneCenterAngle(zoneIndex, playerCount);
    for (let r = 60; r < Math.hypot(W, H); r += 8) {
      const c = clampToZone(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r, zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius);
      if (c.x >= inset && c.x <= W - inset && c.y >= inset && c.y <= H - inset) { pt = c; break; }
    }
  }
  return pt;
}

export function randomRescuePoint(zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius, rng = Math.random) {
  const pt = randomPointInZone(zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius, rng);
  return clampRescuePoint(pt.x, pt.y, zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius);
}

// Gentle wandering for a rescue baby inside its own safe zone.
export function wanderRescue(state, p, r, dt, rng = Math.random) {
  const m = state.metrics;
  const speed = m.minDim * 0.062;
  if (!Number.isFinite(r.vx) || !Number.isFinite(r.vy)) {
    const a0 = rng() * Math.PI * 2;
    r.vx = Math.cos(a0) * speed;
    r.vy = Math.sin(a0) * speed;
    r.turnTimer = 0.6 + rng() * 1.2;
    r.heading = a0;
  }
  r.turnTimer = (r.turnTimer ?? 0) - dt;
  if (r.turnTimer <= 0) {
    r.heading = (r.heading ?? Math.atan2(r.vy, r.vx)) + (rng() - 0.5) * 1.7;
    r.turnTimer = 0.7 + rng() * 1.4;
  }
  // Smoothly steer current velocity toward the chosen heading (cute, lively curves)
  const cur = Math.atan2(r.vy, r.vx);
  const diff = Math.atan2(Math.sin(r.heading - cur), Math.cos(r.heading - cur));
  const na = cur + diff * (1 - Math.exp(-3.2 * dt));
  const wobble = 1 + 0.18 * Math.sin((r.pulse || 0) * 0.9);
  r.vx = Math.cos(na) * speed * wobble;
  r.vy = Math.sin(na) * speed * wobble;

  const nx = r.x + r.vx * dt;
  const ny = r.y + r.vy * dt;
  const c = clampRescuePoint(nx, ny, p.index, state.playerCount, state.W, state.H, m.rescueRadius, m.roadHalfWidth, m.hubRadius);
  if (Math.hypot(c.x - nx, c.y - ny) > 0.05) {
    // Hit a boundary: bounce and steer smoothly inward toward the zone's safe interior
    const a = zoneCenterAngle(p.index, state.playerCount);
    const ix = m.cx + Math.cos(a) * m.minDim * 0.3;
    const iy = m.cy + Math.sin(a) * m.minDim * 0.3;
    const inA = Math.atan2(iy - c.y, ix - c.x) + (rng() - 0.5) * 0.9;
    r.heading = inA;
    r.vx = Math.cos(inA) * speed;
    r.vy = Math.sin(inA) * speed;
    r.turnTimer = 0.8 + rng() * 1.0;
  }
  r.x = c.x;
  r.y = c.y;
}

export function randomPointInZone(zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius, rng = Math.random) {
  const cx = W / 2;
  const cy = H / 2;
  const pad = entityRadius + 16;
  const rhw = roadHalfWidth ?? Math.max(15, Math.min(W, H) * 0.055);
  const hub = hubRadius ?? Math.max(27, rhw * 1.56);
  const roadClear = rhw + entityRadius + 14;
  const minR = hub + entityRadius + 24;

  if (playerCount === 3) {
    const a0 = PIE3_START + zoneIndex * PIE3_STEP + 0.24;
    const a1 = PIE3_START + (zoneIndex + 1) * PIE3_STEP - 0.24;
    const a = a0 + rng() * (a1 - a0);
    const maxR = maxRayInBox(cx, cy, a, pad, W - pad, pad, H - pad);
    const hi = Math.max(minR + 8, maxR - 10);
    const r = minR + rng() * Math.max(0, hi - minR);
    return clampToZone(cx + Math.cos(a) * r, cy + Math.sin(a) * r, zoneIndex, 3, W, H, entityRadius, rhw, hub);
  }

  for (let tries = 0; tries < 16; tries++) {
    let rx, ry;
    if (playerCount === 2) {
      rx = pad + rng() * (W - 2 * pad);
      ry = zoneIndex === 0
        ? pad + rng() * Math.max(10, cy - roadClear - pad)
        : cy + roadClear + rng() * Math.max(10, H - cy - roadClear - pad);
    } else {
      const isLeft = zoneIndex === 0 || zoneIndex === 2;
      const isTop = zoneIndex === 0 || zoneIndex === 1;
      rx = isLeft
        ? pad + rng() * Math.max(10, cx - roadClear - pad)
        : cx + roadClear + rng() * Math.max(10, W - cx - roadClear - pad);
      ry = isTop
        ? pad + rng() * Math.max(10, cy - roadClear - pad)
        : cy + roadClear + rng() * Math.max(10, H - cy - roadClear - pad);
    }
    if (Math.hypot(rx - cx, ry - cy) >= hub + entityRadius + 14) {
      return clampToZone(rx, ry, zoneIndex, playerCount, W, H, entityRadius, rhw, hub);
    }
  }
  const a = zoneCenterAngle(zoneIndex, playerCount);
  return clampToZone(cx + Math.cos(a) * (minR + 24), cy + Math.sin(a) * (minR + 24), zoneIndex, playerCount, W, H, entityRadius, rhw, hub);
}

// Steeper firing-rate escalation after 50% of round time:
//   0%  -> 50%: modest warm-up ramp (1.1 -> 1.9 shots/sec)
//   50% -> 100%: steeper convex frenzy acceleration (1.9 -> 5.6 shots/sec)
export function fireRateAt(elapsedSec, duration = ROUND_DURATION) {
  const p = clamp(elapsedSec / Math.max(1, duration), 0, 1);
  if (p <= 0.5) {
    return 1.2 + 1.8 * p;
  }
  const k = (p - 0.5) / 0.5;
  return 2.1 + 4.2 * Math.pow(k, 1.45);
}

// Bullet speed scales with arena size and accelerates steeper after 50% time.
export function bulletSpeedAt(elapsedSec, minDim, duration = ROUND_DURATION) {
  const p = clamp(elapsedSec / Math.max(1, duration), 0, 1);
  if (p <= 0.5) {
    return minDim * (0.44 + 0.16 * (p / 0.5));
  }
  const k = (p - 0.5) / 0.5;
  return minDim * (0.60 + 0.34 * Math.pow(k, 1.3));
}

// Random fast/slow pace regimes for the patrolling Hunter along the roads.
export function pickHunterPace(minDim, rng = Math.random) {
  const roll = rng();
  if (roll < 0.30) {
    return { speed: minDim * (0.11 + rng() * 0.05), duration: 1.3 + rng() * 1.6, mode: 'slow' };
  }
  if (roll < 0.68) {
    return { speed: minDim * (0.24 + rng() * 0.08), duration: 1.2 + rng() * 1.6, mode: 'medium' };
  }
  return { speed: minDim * (0.46 + rng() * 0.14), duration: 0.9 + rng() * 1.2, mode: 'fast' };
}

export function pickNextWeapon(progress, rng = Math.random) {
  const r = rng();
  if (progress < 0.5) {
    if (r < 0.56) return { weapon: 'dual', shots: 3 + Math.floor(rng() * 3) };
    if (r < 0.71) return { weapon: 'crossbow', shots: 2 };
    if (r < 0.83) return { weapon: 'shotgun', shots: 1 + Math.floor(rng() * 2) };
    if (r < 0.92) return { weapon: 'grenade', shots: 1 };
    return { weapon: 'rocket', shots: 1 };
  }
  // Frenzy (50%+): richer special weapon mix
  if (r < 0.34) return { weapon: 'dual', shots: 4 + Math.floor(rng() * 3) };
  if (r < 0.52) return { weapon: 'crossbow', shots: 2 + Math.floor(rng() * 2) };
  if (r < 0.69) return { weapon: 'shotgun', shots: 2 };
  if (r < 0.85) return { weapon: 'grenade', shots: 1 + Math.floor(rng() * 2) };
  return { weapon: 'rocket', shots: 1 + Math.floor(rng() * 2) };
}

let nextEntityId = 1;
const uid = () => nextEntityId++;

export function createGameState({ players, animals = {}, boost = {}, W = 390, H = 700, duration = ROUND_DURATION, rng = Math.random }) {
  const count = clamp(players.length, MIN_PLAYERS, MAX_PLAYERS);
  const dur = cleanDuration(duration);
  const m = arenaMetrics(W, H);
  const arms = roadArms(count, W, H, m.hunterRadius + 10);

  const pStates = players.slice(0, count).map((name, idx) => {
    const a = zoneCenterAngle(idx, count);
    const parentDist = Math.max(m.hubRadius + m.parentRadius + m.minDim * 0.12, (m.roadHalfWidth + m.parentRadius + 18) / Math.sin(Math.PI / 3));
    const pPos = clampToZone(m.cx + Math.cos(a) * parentDist, m.cy + Math.sin(a) * parentDist, idx, count, W, H, m.parentRadius, m.roadHalfWidth, m.hubRadius);
    const bCfg = boost?.[name] || {};
    const shieldMult = Number(bCfg.shieldMult) > 0 ? Number(bCfg.shieldMult) : 1;
    const rescueMult = Number(bCfg.rescueMult) > 0 ? Number(bCfg.rescueMult) : 1;

    const babies = [];
    for (let i = 0; i < INITIAL_BABIES; i++) {
      const dist = parentDist + m.parentRadius + m.babyRadius * (1.9 + i * 2.15);
      const bPos = clampToZone(m.cx + Math.cos(a) * dist, m.cy + Math.sin(a) * dist, idx, count, W, H, m.babyRadius, m.roadHalfWidth, m.hubRadius);
      babies.push({ id: uid(), x: bPos.x, y: bPos.y });
    }

    const anim = animals?.[name]?.id ? animalById(animals[name].id, idx) : animalById(null, idx);
    return {
      index: idx,
      name,
      animal: anim,
      palette: ZONE_PALETTES[idx % ZONE_PALETTES.length],
      parent: {
        x: pPos.x,
        y: pPos.y,
        targetX: pPos.x,
        targetY: pPos.y,
        pointerId: null,
        shieldFlash: 0,
        knockX: 0,
        knockY: 0,
      },
      babies,
      rescues: [],
      rescueCooldown: (3.8 + rng() * 2.2) / rescueMult,
      blocked: 0,
      rescued: 0,
      eliminated: false,
      eliminatedAt: null,
      instantDrink: false,
      instantDrinkTimer: 0,
      boost: { shieldMult, rescueMult },
    };
  });

  const pace = pickHunterPace(m.minDim, rng);
  const startArm = Math.floor(rng() * arms.length);
  const startDist = Math.min(arms[startArm].len * 0.5, m.hubRadius + m.hunterRadius + 10);
  const hx = m.cx + Math.cos(arms[startArm].angle) * startDist;
  const hy = m.cy + Math.sin(arms[startArm].angle) * startDist;

  return {
    W,
    H,
    metrics: m,
    arms,
    playerCount: count,
    players: pStates,
    hunter: {
      x: hx,
      y: hy,
      armIndex: startArm,
      dist: startDist,
      dir: 1,
      speed: pace.speed,
      targetSpeed: pace.speed,
      paceMode: pace.mode,
      paceTimer: pace.duration,
      angle: -Math.PI / 2,
      targetAngle: -Math.PI / 2,
      fireCooldown: 0.85,
      telegraphTimer: 0,
      weapon: 'dual',
      weaponShotsLeft: 4,
      nextGun: 'left',
      lastGun: null,
      muzzleFlash: 0,
      muzzleFlashLeft: 0,
      muzzleFlashRight: 0,
      recoilLeft: 0,
      recoilRight: 0,
      pendingTarget: null,
    },
    bullets: [],
    grenades: [],
    shockwaves: [],
    particles: [],
    frenzyTriggered: false,
    frenzyBannerTimer: 0,
    elapsed: 0,
    duration: dur,
    finished: false,
    endDelay: null,
    results: null,
  };
}

export function spawnParticles(state, x, y, color, count = 8, kind = 'spark', rng = Math.random) {
  for (let i = 0; i < count; i++) {
    const a = (Math.PI * 2 * i) / count + (rng() - 0.5) * 0.5;
    const sp = (45 + rng() * 115) * (kind === 'puff' ? 0.85 : 1);
    state.particles.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: kind === 'puff' ? 0.55 : 0.32,
      maxLife: kind === 'puff' ? 0.55 : 0.32,
      size: kind === 'puff' ? 6 + rng() * 5 : 3 + rng() * 3,
      color,
      kind,
    });
  }
}

export function spawnShockwave(state, x, y, maxR, color = '#fbbf24', duration = 0.55) {
  state.shockwaves.push({
    x,
    y,
    r: 6,
    maxR,
    life: duration,
    maxLife: duration,
    color,
  });
}

export function setParentTarget(state, playerIndex, x, y, pointerId = null) {
  const p = state.players[playerIndex];
  if (!p || p.eliminated) return;
  const m = state.metrics;
  const clamped = clampToZone(x, y, playerIndex, state.playerCount, state.W, state.H, m.parentRadius, m.roadHalfWidth, m.hubRadius);
  p.parent.targetX = clamped.x;
  p.parent.targetY = clamped.y;
  if (pointerId !== null) p.parent.pointerId = pointerId;
}

export function releasePointer(state, pointerId) {
  for (const p of state.players) {
    if (p.parent.pointerId === pointerId) p.parent.pointerId = null;
  }
}

export function bindPointer(state, pointerId, x, y) {
  const idx = zoneOfPoint(x, y, state.playerCount, state.W, state.H);
  const p = state.players[idx];
  if (!p || p.eliminated) return -1;
  setParentTarget(state, idx, x, y, pointerId);
  return idx;
}

export function movePointer(state, pointerId, x, y) {
  for (const p of state.players) {
    if (p.parent.pointerId === pointerId && !p.eliminated) {
      setParentTarget(state, p.index, x, y, pointerId);
      return p.index;
    }
  }
  return -1;
}

function pickHunterTarget(state, rng) {
  const active = state.players.filter((p) => !p.eliminated);
  if (!active.length) return { angle: state.hunter.angle, x: state.metrics.cx, y: state.metrics.cy, player: null };
  const targetPlayer = active[Math.floor(rng() * active.length)];
  const hx = state.hunter.x;
  const hy = state.hunter.y;

  let tx = targetPlayer.parent.x;
  let ty = targetPlayer.parent.y;
  if (targetPlayer.babies.length && rng() < 0.78) {
    const b = targetPlayer.babies[Math.floor(rng() * targetPlayer.babies.length)];
    tx = b.x;
    ty = b.y;
  }
  const baseAngle = Math.atan2(ty - hy, tx - hx);
  const jitter = (rng() - 0.5) * 0.14;
  return { angle: baseAngle + jitter, x: tx, y: ty, player: targetPlayer };
}

function fireProjectile(state, { angle, speed, kind = 'bullet', gunSide = null, r = null, accel = 0, maxSpeed = null, splashR = 0 }) {
  const m = state.metrics;
  const muzzle = m.hunterRadius * 1.15;
  const sideOffset = gunSide === 'left' ? -6.5 : gunSide === 'right' ? 6.5 : 0;
  const perpX = -Math.sin(angle) * sideOffset;
  const perpY = Math.cos(angle) * sideOffset;
  state.bullets.push({
    id: uid(),
    kind,
    x: state.hunter.x + Math.cos(angle) * muzzle + perpX,
    y: state.hunter.y + Math.sin(angle) * muzzle + perpY,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: r ?? m.bulletRadius,
    accel,
    maxSpeed: maxSpeed ?? speed,
    splashR,
    smokeTick: 0,
  });
}

export function fireWeaponVolley(state, weapon, aim, targetPt, progress, rng = Math.random) {
  const m = state.metrics;
  const h = state.hunter;
  const baseSpeed = bulletSpeedAt(state.elapsed, m.minDim, state.duration);

  if (weapon === 'crossbow') {
    fireProjectile(state, {
      angle: aim,
      speed: baseSpeed * 1.42,
      kind: 'bolt',
      r: m.bulletRadius * 0.92,
    });
    h.muzzleFlash = 0.14;
    h.muzzleFlashRight = 0.14;
    h.recoilRight = 1;
    return 1.02; // cooldown multiplier
  }

  if (weapon === 'shotgun') {
    const spread = 0.16;
    for (const da of [-spread, 0, spread]) {
      fireProjectile(state, {
        angle: aim + da,
        speed: baseSpeed * 0.86,
        kind: 'pellet',
        r: m.bulletRadius * 0.82,
      });
    }
    h.muzzleFlash = 0.20;
    h.muzzleFlashLeft = 0.20;
    h.muzzleFlashRight = 0.20;
    h.recoilLeft = 1;
    h.recoilRight = 1;
    return 1.12;
  }

  if (weapon === 'grenade') {
    const p = targetPt?.player || state.players.find((pl) => !pl.eliminated);
    if (p) {
      const land = clampToZone(
        (targetPt?.x ?? p.parent.x) + (rng() - 0.5) * 34,
        (targetPt?.y ?? p.parent.y) + (rng() - 0.5) * 34,
        p.index,
        state.playerCount,
        state.W,
        state.H,
        m.babyRadius * 1.2,
        m.roadHalfWidth,
        m.hubRadius
      );
      const flight = 0.45;
      const fuse = progress >= 0.5 ? 1.0 : 1.15;
      state.grenades.push({
        id: uid(),
        playerIndex: p.index,
        startX: h.x,
        startY: h.y,
        x: h.x,
        y: h.y,
        targetX: land.x,
        targetY: land.y,
        flightElapsed: 0,
        flightDuration: flight,
        fuse,
        maxFuse: fuse,
        blastR: m.grenadeBlastRadius,
      });
      h.muzzleFlash = 0.12;
      h.recoilRight = 0.8;
    }
    return 1.15;
  }

  if (weapon === 'rocket') {
    fireProjectile(state, {
      angle: aim,
      speed: baseSpeed * 0.52,
      kind: 'rocket',
      r: m.bulletRadius * 1.35,
      accel: m.minDim * 0.78,
      maxSpeed: baseSpeed * 1.35,
      splashR: m.rocketSplashRadius,
    });
    h.muzzleFlash = 0.22;
    h.muzzleFlashLeft = 0.22;
    h.muzzleFlashRight = 0.22;
    h.recoilLeft = 1;
    h.recoilRight = 1;
    return 1.18;
  }

  // Default: 'dual' — alternating one-by-one in 0..50%, fast alternating + occasional dual bursts in 50%+
  const activeOthers = state.players.filter((pl) => !pl.eliminated && pl !== targetPt?.player);
  const dualBurst = progress >= 0.50 && rng() < (progress >= 0.75 ? 0.45 : 0.30);
  if (dualBurst) {
    fireProjectile(state, { angle: aim - 0.10, speed: baseSpeed * 0.98, kind: 'bullet', gunSide: 'left' });
    fireProjectile(state, { angle: aim + 0.10, speed: baseSpeed * 0.98, kind: 'bullet', gunSide: 'right' });
    h.lastGun = 'both';
    h.muzzleFlash = 0.16;
    h.muzzleFlashLeft = 0.16;
    h.muzzleFlashRight = 0.16;
    h.recoilLeft = 1;
    h.recoilRight = 1;
    return 1.08;
  }

  const side = h.nextGun === 'right' ? 'right' : 'left';
  fireProjectile(state, { angle: aim, speed: baseSpeed, kind: 'bullet', gunSide: side });
  h.lastGun = side;
  h.nextGun = side === 'left' ? 'right' : 'left';
  h.muzzleFlash = 0.15;
  if (side === 'left') {
    h.muzzleFlashLeft = 0.15;
    h.recoilLeft = 1;
  } else {
    h.muzzleFlashRight = 0.15;
    h.recoilRight = 1;
  }
  return 1.0;
}

function eliminateBaby(state, p, babyIdx, rng) {
  const baby = p.babies[babyIdx];
  if (!baby) return;
  p.babies.splice(babyIdx, 1);
  spawnParticles(state, baby.x, baby.y, '#fda4af', 12, 'puff', rng);
  if (p.babies.length === 0) {
    p.eliminated = true;
    p.eliminatedAt = state.elapsed;
    p.instantDrink = true;
    p.instantDrinkTimer = 4.0;
    p.rescues = [];
    p.parent.pointerId = null;
  }
}

export function computeHunterResults(players) {
  const rows = players.map((p) => ({
    name: p.name,
    animal: p.animal,
    palette: p.palette,
    babies: p.babies.length,
    blocked: p.blocked,
    rescued: p.rescued,
    eliminated: p.eliminated,
    eliminatedAt: p.eliminatedAt,
    instantDrink: p.instantDrink || p.babies.length === 0,
  }));

  rows.sort((a, b) => {
    if (b.babies !== a.babies) return b.babies - a.babies;
    const ta = a.eliminatedAt == null ? Infinity : a.eliminatedAt;
    const tb = b.eliminatedAt == null ? Infinity : b.eliminatedAt;
    if (tb !== ta) return tb - ta;
    if (b.blocked !== a.blocked) return b.blocked - a.blocked;
    return b.rescued - a.rescued;
  });

  const maxBabies = Math.max(...rows.map((r) => r.babies));
  const minBabies = Math.min(...rows.map((r) => r.babies));

  const winners = maxBabies > 0 ? rows.filter((r) => r.babies === maxBabies).map((r) => r.name) : [];
  const instantDrinkers = rows.filter((r) => r.instantDrink).map((r) => r.name);
  const drinkers = [...new Set([
    ...instantDrinkers,
    ...rows.filter((r) => r.babies === minBabies).map((r) => r.name),
  ])];

  return {
    rows,
    winners,
    winner: winners[0] || null,
    drinkers,
    instantDrinkers,
    order: rows.map((r) => r.name),
    maxBabies,
    minBabies,
  };
}

export function stepGame(state, rawDt, rng = Math.random) {
  if (state.finished) return state;
  const dt = clamp(rawDt, 0, 0.05);
  const m = state.metrics;

  if (state.endDelay != null) {
    state.endDelay -= dt;
    updateEffects(state, dt);
    if (state.endDelay <= 0) {
      state.finished = true;
      state.results = computeHunterResults(state.players);
    }
    return state;
  }

  state.elapsed = Math.min(state.duration, state.elapsed + dt);
  if (state.elapsed >= state.duration) {
    state.finished = true;
    state.results = computeHunterResults(state.players);
    return state;
  }

  const progress = state.elapsed / Math.max(1, state.duration);

  // 0. Frenzy announcement trigger at 50% time
  if (progress >= 0.5 && !state.frenzyTriggered) {
    state.frenzyTriggered = true;
    state.frenzyBannerTimer = FRENZY_BANNER_DURATION;
    spawnShockwave(state, m.cx, m.cy, Math.hypot(state.W, state.H) * 0.62, '#ef4444', 1.1);
  }
  if (state.frenzyBannerTimer > 0) {
    state.frenzyBannerTimer = Math.max(0, state.frenzyBannerTimer - dt);
  }

  // 1. Update parents & baby chains (strictly off roads)
  const parentFollow = 1 - Math.exp(-26 * dt);
  const babyFollow = 1 - Math.exp(-13 * dt);
  const leadSpacing = m.parentRadius + m.babyRadius * 1.25;
  const chainSpacing = m.babyRadius * 2.15;

  for (const p of state.players) {
    if (p.instantDrinkTimer > 0) p.instantDrinkTimer = Math.max(0, p.instantDrinkTimer - dt);
    if (p.eliminated) continue;

    if (p.parent.shieldFlash > 0) p.parent.shieldFlash = Math.max(0, p.parent.shieldFlash - dt);
    p.parent.knockX *= Math.exp(-14 * dt);
    p.parent.knockY *= Math.exp(-14 * dt);

    const nextX = p.parent.x + (p.parent.targetX - p.parent.x) * parentFollow + p.parent.knockX * dt;
    const nextY = p.parent.y + (p.parent.targetY - p.parent.y) * parentFollow + p.parent.knockY * dt;
    const clampedParent = clampToZone(nextX, nextY, p.index, state.playerCount, state.W, state.H, m.parentRadius, m.roadHalfWidth, m.hubRadius);
    p.parent.x = clampedParent.x;
    p.parent.y = clampedParent.y;

    for (let i = 0; i < p.babies.length; i++) {
      const b = p.babies[i];
      const leader = i === 0 ? p.parent : p.babies[i - 1];
      const spacing = i === 0 ? leadSpacing : chainSpacing;
      const dx = b.x - leader.x;
      const dy = b.y - leader.y;
      const dist = Math.hypot(dx, dy);

      let tx = b.x;
      let ty = b.y;
      if (dist > spacing) {
        const targetX = leader.x + (dx / dist) * spacing;
        const targetY = leader.y + (dy / dist) * spacing;
        tx = b.x + (targetX - b.x) * babyFollow;
        ty = b.y + (targetY - b.y) * babyFollow;
      } else if (dist < spacing * 0.72) {
        const outA = dist > 1e-3 ? Math.atan2(dy, dx) : zoneCenterAngle(p.index, state.playerCount);
        const targetX = leader.x + Math.cos(outA) * spacing;
        const targetY = leader.y + Math.sin(outA) * spacing;
        tx = b.x + (targetX - b.x) * babyFollow * 0.65;
        ty = b.y + (targetY - b.y) * babyFollow * 0.65;
      }

      const clampedBaby = clampToZone(tx, ty, p.index, state.playerCount, state.W, state.H, m.babyRadius, m.roadHalfWidth, m.hubRadius);
      b.x = clampedBaby.x;
      b.y = clampedBaby.y;
    }

    // 2. Rescue babies spawning & pickup (up to MAX_RESCUES_PER_ZONE simultaneous!)
    const rescueMult = p.boost?.rescueMult || 1;
    p.rescueCooldown -= dt * rescueMult;
    if (p.rescueCooldown <= 0) {
      const maxSimultaneous = progress >= 0.5 ? MAX_RESCUES_PER_ZONE : Math.min(2, MAX_RESCUES_PER_ZONE);
      if (p.rescues.length < maxSimultaneous && p.babies.length < MAX_BABIES) {
        const pt = randomRescuePoint(p.index, state.playerCount, state.W, state.H, m.rescueRadius, m.roadHalfWidth, m.hubRadius, rng);
        const life = 10.5 * (rescueMult > 1 ? 1.12 : 1);
        p.rescues.push({
          id: uid(),
          x: pt.x,
          y: pt.y,
          life,
          maxLife: life,
          pulse: 0,
        });
      }
      const baseCd = progress >= 0.5 ? 5.6 : 7.4;
      p.rescueCooldown = baseCd + rng() * 2.2;
    }

    for (let i = p.rescues.length - 1; i >= 0; i--) {
      const r = p.rescues[i];
      r.life -= dt;
      r.pulse += dt * 4.5;
      wanderRescue(state, p, r, dt, rng);
      if (Math.hypot(p.parent.x - r.x, p.parent.y - r.y) <= m.parentRadius + m.rescueRadius) {
        const tail = p.babies.length ? p.babies[p.babies.length - 1] : p.parent;
        const a = zoneCenterAngle(p.index, state.playerCount);
        const pos = clampToZone(tail.x + Math.cos(a) * chainSpacing * 0.7, tail.y + Math.sin(a) * chainSpacing * 0.7, p.index, state.playerCount, state.W, state.H, m.babyRadius, m.roadHalfWidth, m.hubRadius);
        p.babies.push({ id: uid(), x: pos.x, y: pos.y });
        p.rescued += 1;
        spawnParticles(state, r.x, r.y, '#4ade80', 10, 'spark', rng);
        p.rescues.splice(i, 1);
      } else if (r.life <= 0) {
        p.rescues.splice(i, 1);
      }
    }
  }

  // 3. Patrolling Hunter movement along roads at random fast/slow pace
  const h = state.hunter;
  h.paceTimer -= dt;
  if (h.paceTimer <= 0) {
    const nextPace = pickHunterPace(m.minDim, rng);
    h.targetSpeed = nextPace.speed * (progress >= 0.5 ? 1.18 : 1.0);
    h.paceMode = nextPace.mode;
    h.paceTimer = nextPace.duration;
  }
  h.speed += (h.targetSpeed - h.speed) * (1 - Math.exp(-5.5 * dt));

  const arm = state.arms[h.armIndex] || state.arms[0];
  h.dist += h.dir * h.speed * dt;
  if (h.dist >= arm.len) {
    h.dist = arm.len;
    h.dir = -1;
  } else if (h.dist <= 0) {
    h.dist = 0;
    h.dir = 1;
    if (state.arms.length > 1) {
      const others = state.arms.map((_, idx) => idx).filter((idx) => idx !== h.armIndex);
      h.armIndex = others[Math.floor(rng() * others.length)];
    }
  }
  const curArm = state.arms[h.armIndex] || state.arms[0];
  h.x = m.cx + Math.cos(curArm.angle) * h.dist;
  h.y = m.cy + Math.sin(curArm.angle) * h.dist;

  // 4. Hunter aiming, weapon switching, telegraph & escalating shooting
  if (h.muzzleFlash > 0) h.muzzleFlash = Math.max(0, h.muzzleFlash - dt);
  if (h.muzzleFlashLeft > 0) h.muzzleFlashLeft = Math.max(0, h.muzzleFlashLeft - dt);
  if (h.muzzleFlashRight > 0) h.muzzleFlashRight = Math.max(0, h.muzzleFlashRight - dt);
  if (h.recoilLeft > 0) h.recoilLeft = Math.max(0, h.recoilLeft - dt * 7);
  if (h.recoilRight > 0) h.recoilRight = Math.max(0, h.recoilRight - dt * 7);

  const angleDiff = Math.atan2(Math.sin(h.targetAngle - h.angle), Math.cos(h.targetAngle - h.angle));
  h.angle += angleDiff * (1 - Math.exp(-18 * dt));

  if (h.telegraphTimer > 0) {
    h.telegraphTimer -= dt;
    if (h.telegraphTimer <= 0) {
      const cdMult = fireWeaponVolley(state, h.weapon, h.targetAngle, h.pendingTarget, progress, rng);
      h.weaponShotsLeft -= 1;
      if (h.weaponShotsLeft <= 0) {
        const nextW = pickNextWeapon(progress, rng);
        h.weapon = nextW.weapon;
        h.weaponShotsLeft = nextW.shots;
      }
      const activePlayers = state.players.filter((pl) => !pl.eliminated).length;
      const crowdMult = 1 + Math.max(0, activePlayers - 2) * 0.55;
      const rate = fireRateAt(state.elapsed, state.duration) * crowdMult;
      h.fireCooldown = Math.max(0.06, (1 / rate) * cdMult * (0.82 + rng() * 0.28));
    }
  } else {
    h.fireCooldown -= dt;
    if (h.fireCooldown <= 0) {
      const tgt = pickHunterTarget(state, rng);
      h.targetAngle = tgt.angle;
      h.pendingTarget = tgt;
      const baseTele = h.weapon === 'crossbow' ? 0.34
        : h.weapon === 'rocket' ? 0.32
        : h.weapon === 'shotgun' ? 0.28
        : h.weapon === 'grenade' ? 0.24
        : 0.20;
      const activePl = state.players.filter((pl) => !pl.eliminated).length;
      const cScale = 1 + Math.max(0, activePl - 2) * 0.35;
      h.telegraphTimer = Math.max(0.08, (baseTele - progress * 0.08) / cScale);
    }
  }

  // 5. Projectiles (bullets, bolts, pellets, rockets) movement & collision
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    if (b.accel > 0) {
      const sp = Math.hypot(b.vx, b.vy) || 1;
      const nextSp = Math.min(b.maxSpeed || sp, sp + b.accel * dt);
      b.vx = (b.vx / sp) * nextSp;
      b.vy = (b.vy / sp) * nextSp;
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    if (b.kind === 'rocket') {
      b.smokeTick = (b.smokeTick || 0) + dt;
      if (b.smokeTick >= 0.04) {
        b.smokeTick = 0;
        state.particles.push({
          x: b.x,
          y: b.y,
          vx: (rng() - 0.5) * 18,
          vy: (rng() - 0.5) * 18,
          life: 0.26,
          maxLife: 0.26,
          size: 4.5,
          color: '#cbd5e1',
          kind: 'puff',
        });
      }
    }

    if (b.x < -36 || b.x > state.W + 36 || b.y < -36 || b.y > state.H + 36) {
      state.bullets.splice(i, 1);
      continue;
    }

    // Parent shield checked BEFORE babies (blocking a rocket prevents ALL splash!)
    let consumed = false;
    for (const p of state.players) {
      if (p.eliminated) continue;
      const blockR = m.parentRadius * (p.boost?.shieldMult || 1) + b.r;
      if (Math.hypot(b.x - p.parent.x, b.y - p.parent.y) <= blockR) {
        p.blocked += 1;
        p.parent.shieldFlash = 0.26;
        const bSp = Math.hypot(b.vx, b.vy) || 1;
        const knock = b.kind === 'rocket' ? 190 : 135;
        p.parent.knockX += (b.vx / bSp) * knock;
        p.parent.knockY += (b.vy / bSp) * knock;
        spawnParticles(state, b.x, b.y, p.palette.accent, b.kind === 'rocket' ? 14 : 8, 'spark', rng);
        if (b.kind === 'rocket') {
          spawnShockwave(state, b.x, b.y, m.parentRadius * 1.9, '#fef08a', 0.35);
        }
        state.bullets.splice(i, 1);
        consumed = true;
        break;
      }
    }
    if (consumed) continue;

    // Babies hit check
    for (const p of state.players) {
      if (p.eliminated) continue;
      const hitR = m.babyRadius + b.r;
      let hitIdx = -1;
      for (let j = p.babies.length - 1; j >= 0; j--) {
        const baby = p.babies[j];
        if (Math.hypot(b.x - baby.x, b.y - baby.y) <= hitR) {
          hitIdx = j;
          break;
        }
      }
      if (hitIdx >= 0) {
        const impactX = b.x;
        const impactY = b.y;
        eliminateBaby(state, p, hitIdx, rng);
        if (b.kind === 'rocket' && b.splashR > 0 && !p.eliminated) {
          spawnShockwave(state, impactX, impactY, b.splashR, '#f97316', 0.42);
          spawnParticles(state, impactX, impactY, '#fb923c', 14, 'puff', rng);
          // Splash hits at most 1 additional nearby baby to keep it dramatic yet fair
          let splashHits = 0;
          for (let j = p.babies.length - 1; j >= 0 && splashHits < 1; j--) {
            const baby = p.babies[j];
            if (Math.hypot(impactX - baby.x, impactY - baby.y) <= b.splashR) {
              eliminateBaby(state, p, j, rng);
              splashHits += 1;
            }
          }
        }
        state.bullets.splice(i, 1);
        consumed = true;
        break;
      }
    }
  }

  // 6. Grenades: parabolic flight, parent defuse/block, and timed blast
  for (let i = state.grenades.length - 1; i >= 0; i--) {
    const g = state.grenades[i];
    g.flightElapsed = Math.min(g.flightDuration, g.flightElapsed + dt);
    const ft = g.flightDuration > 0 ? g.flightElapsed / g.flightDuration : 1;
    g.x = g.startX + (g.targetX - g.startX) * ft;
    g.y = g.startY + (g.targetY - g.startY) * ft;
    g.fuse -= dt;

    // Parent can intercept/defuse the grenade once it's near landing (ft >= 0.65)
    let defused = false;
    if (ft >= 0.65) {
      for (const p of state.players) {
        if (p.eliminated) continue;
        const defuseR = m.parentRadius * (p.boost?.shieldMult || 1) + m.bulletRadius * 1.5;
        if (Math.hypot(g.x - p.parent.x, g.y - p.parent.y) <= defuseR) {
          p.blocked += 1;
          p.parent.shieldFlash = 0.28;
          spawnParticles(state, g.x, g.y, '#4ade80', 12, 'spark', rng);
          spawnShockwave(state, g.x, g.y, m.parentRadius * 1.7, '#4ade80', 0.3);
          state.grenades.splice(i, 1);
          defused = true;
          break;
        }
      }
    }
    if (defused) continue;

    if (g.fuse <= 0) {
      spawnShockwave(state, g.targetX, g.targetY, g.blastR, '#ef4444', 0.45);
      spawnParticles(state, g.targetX, g.targetY, '#fb923c', 16, 'puff', rng);
      for (const p of state.players) {
        if (p.eliminated) continue;
        for (let j = p.babies.length - 1; j >= 0; j--) {
          const baby = p.babies[j];
          if (Math.hypot(g.targetX - baby.x, g.targetY - baby.y) <= g.blastR + m.babyRadius * 0.5) {
            eliminateBaby(state, p, j, rng);
          }
        }
      }
      state.grenades.splice(i, 1);
    }
  }

  // 7. Early end if ≤1 active player remains
  const activeCount = state.players.filter((p) => !p.eliminated).length;
  if (activeCount <= 1 && state.endDelay == null) {
    state.endDelay = 1.1;
  }

  updateEffects(state, dt);
  return state;
}

function updateEffects(state, dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= Math.exp(-5 * dt);
    pt.vy *= Math.exp(-5 * dt);
    pt.life -= dt;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }
  for (let i = state.shockwaves.length - 1; i >= 0; i--) {
    const sw = state.shockwaves[i];
    sw.life -= dt;
    const t = 1 - Math.max(0, sw.life / sw.maxLife);
    sw.r = sw.maxR * (0.12 + 0.88 * t);
    if (sw.life <= 0) state.shockwaves.splice(i, 1);
  }
}
