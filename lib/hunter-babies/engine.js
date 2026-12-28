// Pure physics & rules engine for Hunter & Babies (麻鷹捉雞仔) — v18.1
// Features: configurable 15–120s duration (5s step, default 60s), road network separating
// 2P / 3P / 4P fields, strict road clearance for parents & babies, patrolling Hunter moving
// along roads at random fast/slow pace, and steeper firing-rate acceleration after 50% time.
import { animalById, ZONE_PALETTES } from './animals.js';

export const ROUND_DURATION = 60;
export const MIN_DURATION = 15;
export const MAX_DURATION = 120;
export const DURATION_STEP = 5;

export const INITIAL_BABIES = 3;
export const MAX_BABIES = 8;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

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
  const hubRadius = roadHalfWidth * 1.45;
  return {
    W,
    H,
    cx: W / 2,
    cy: H / 2,
    minDim,
    roadHalfWidth,
    hubRadius,
    hunterRadius: Math.max(14, roadHalfWidth * 0.96),
    hunterSafeRadius: hubRadius,
    parentRadius: minDim * 0.054,
    babyRadius: minDim * 0.030,
    bulletRadius: minDim * 0.017,
    rescueRadius: minDim * 0.036,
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

// Perpendicular distance from point (x, y) to the nearest road centerline.
export function distanceToRoad(x, y, playerCount, W, H) {
  const cx = W / 2;
  const cy = H / 2;
  if (playerCount === 2) return Math.abs(y - cy);
  if (playerCount === 4) return Math.min(Math.abs(x - cx), Math.abs(y - cy));
  // 3P: min distance to the 3 rays starting at (cx, cy)
  const dx = x - cx;
  const dy = y - cy;
  let best = Infinity;
  for (let k = 0; k < 3; k++) {
    const a = PIE3_START + k * PIE3_STEP;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const proj = Math.max(0, dx * ux + dy * uy);
    const px = proj * ux;
    const py = proj * uy;
    best = Math.min(best, Math.hypot(dx - px, dy - py));
  }
  return best;
}

export function zoneOfPoint(x, y, playerCount, W, H) {
  const cx = W / 2;
  const cy = H / 2;
  if (playerCount === 2) return y < cy ? 0 : 1;
  if (playerCount === 3) {
    const a = normalizeAngleFrom(Math.atan2(y - cy, x - cx), PIE3_START);
    const idx = Math.floor((a - PIE3_START) / PIE3_STEP);
    return clamp(idx, 0, 2);
  }
  const row = y < cy ? 0 : 1;
  const col = x < cx ? 0 : 1;
  return row * 2 + col;
}

export function zoneCenterAngle(zoneIndex, playerCount) {
  if (playerCount === 2) return zoneIndex === 0 ? -Math.PI / 2 : Math.PI / 2;
  if (playerCount === 3) return PIE3_START + (zoneIndex + 0.5) * PIE3_STEP;
  return [(-3 * Math.PI) / 4, -Math.PI / 4, (3 * Math.PI) / 4, Math.PI / 4][zoneIndex] ?? -Math.PI / 4;
}

// Strictly clamp a circle of `entityRadius` inside `zoneIndex`, completely off the road & center hub.
export function clampToZone(x, y, zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius) {
  const cx = W / 2;
  const cy = H / 2;
  const rhw = roadHalfWidth ?? arenaMetrics(W, H).roadHalfWidth;
  const hub = hubRadius ?? rhw * 1.45;
  const pad = 8 + entityRadius;
  const roadClear = rhw + entityRadius + 3;
  const hubClear = hub + entityRadius + 3;

  if (playerCount === 2) {
    let nx = clamp(x, pad, W - pad);
    let ny = zoneIndex === 0 ? clamp(y, pad, cy - roadClear) : clamp(y, cy + roadClear, H - pad);
    const dx = nx - cx;
    const dy = ny - cy;
    if (Math.hypot(dx, dy) < hubClear) {
      const needX = Math.sqrt(Math.max(0, hubClear * hubClear - dy * dy));
      // Push outward either vertically or horizontally while staying strictly off the road
      if (zoneIndex === 0 && cy - hubClear >= pad) {
        ny = Math.min(ny, cy - hubClear);
      } else if (zoneIndex === 1 && cy + hubClear <= H - pad) {
        ny = Math.max(ny, cy + hubClear);
      } else {
        nx = clamp(cx + (dx >= 0 ? needX : -needX), pad, W - pad);
      }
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
    if (Math.hypot(dx, dy) < hubClear) {
      const need = Math.sqrt(Math.max(0, hubClear * hubClear - dy * dy));
      nx = isLeft ? clamp(cx - need, pad, cx - roadClear) : clamp(cx + need, cx + roadClear, W - pad);
    }
    return { x: nx, y: ny };
  }

  // 3 players: 120° pie slices with full road clearance from both boundary rays
  const a0 = PIE3_START + zoneIndex * PIE3_STEP;
  const a1 = a0 + PIE3_STEP;
  const mid = (a0 + a1) / 2;
  const minRForRoads = roadClear / Math.sin(Math.PI / 3) + 2;
  const minR = Math.max(hubClear, minRForRoads);

  const dx = x - cx;
  const dy = y - cy;
  let r = Math.hypot(dx, dy);
  let a = r < 1e-4 ? mid : normalizeAngleFrom(Math.atan2(dy, dx), PIE3_START);

  if (a < a0 || a > a1) {
    const d0 = Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0)));
    const d1 = Math.abs(Math.atan2(Math.sin(a - a1), Math.cos(a - a1)));
    a = d0 <= d1 ? a0 : a1;
  }

  // Clamp r to box first, then compute angPad for the final r so road clearance ALWAYS holds
  r = Math.max(r, minR);
  for (let pass = 0; pass < 3; pass++) {
    const angPad = Math.min(Math.PI / 3 - 0.02, Math.asin(Math.min(0.866, roadClear / Math.max(r, minR))));
    a = clamp(a, a0 + angPad, a1 - angPad);
    const maxR = maxRayInBox(cx, cy, a, pad, W - pad, pad, H - pad);
    if (maxR >= minR) {
      r = clamp(r, minR, maxR);
    } else {
      a = mid;
      const midMax = maxRayInBox(cx, cy, a, pad, W - pad, pad, H - pad);
      r = Math.max(minR, Math.min(r, midMax));
      break;
    }
  }

  return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
}

export function randomPointInZone(zoneIndex, playerCount, W, H, entityRadius, roadHalfWidth, hubRadius, rng = Math.random) {
  const cx = W / 2;
  const cy = H / 2;
  const rhw = roadHalfWidth ?? arenaMetrics(W, H).roadHalfWidth;
  const hub = hubRadius ?? rhw * 1.45;
  const pad = 16 + entityRadius;
  const roadClear = rhw + entityRadius + 14;
  const minR = Math.max(hub + entityRadius + 18, roadClear / Math.sin(Math.PI / 3) + 10);

  if (playerCount === 3) {
    const a0 = PIE3_START + zoneIndex * PIE3_STEP;
    const a = a0 + (0.24 + 0.52 * rng()) * PIE3_STEP;
    const maxR = maxRayInBox(cx, cy, a, pad, W - pad, pad, H - pad);
    const hi = Math.max(minR + 8, maxR - 14);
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
    if (Math.hypot(rx - cx, ry - cy) >= hub + entityRadius + 12) {
      return clampToZone(rx, ry, zoneIndex, playerCount, W, H, entityRadius, rhw, hub);
    }
  }
  const a = zoneCenterAngle(zoneIndex, playerCount);
  return clampToZone(cx + Math.cos(a) * (minR + 24), cy + Math.sin(a) * (minR + 24), zoneIndex, playerCount, W, H, entityRadius, rhw, hub);
}

// Steeper firing-rate escalation after 50% of round time:
//   0%  -> 50%: modest warm-up ramp (1.1 -> 2.0 shots/sec)
//   50% -> 100%: steeper convex frenzy acceleration (2.0 -> 6.0 shots/sec)
export function fireRateAt(elapsedSec, duration = ROUND_DURATION) {
  const p = clamp(elapsedSec / Math.max(1, duration), 0, 1);
  if (p <= 0.5) {
    return 1.1 + 1.8 * p;
  }
  const k = (p - 0.5) / 0.5;
  return 2.0 + 4.0 * Math.pow(k, 1.5);
}

// Bullet speed scales with arena size and accelerates steeper after 50% time.
export function bulletSpeedAt(elapsedSec, minDim, duration = ROUND_DURATION) {
  const p = clamp(elapsedSec / Math.max(1, duration), 0, 1);
  if (p <= 0.5) {
    return minDim * (0.42 + 0.16 * (p / 0.5));
  }
  const k = (p - 0.5) / 0.5;
  return minDim * (0.58 + 0.30 * Math.pow(k, 1.3));
}

// Random fast/slow pace regimes for the patrolling Hunter along the roads.
export function pickHunterPace(minDim, rng = Math.random) {
  const roll = rng();
  if (roll < 0.30) {
    // Slow stalk
    return { speed: minDim * (0.11 + rng() * 0.05), duration: 1.3 + rng() * 1.6, mode: 'slow' };
  }
  if (roll < 0.68) {
    // Steady patrol
    return { speed: minDim * (0.24 + rng() * 0.08), duration: 1.2 + rng() * 1.6, mode: 'medium' };
  }
  // Fast sprint dash
  return { speed: minDim * (0.46 + rng() * 0.14), duration: 0.9 + rng() * 1.2, mode: 'fast' };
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
      rescueCooldown: (4.5 + rng() * 3.0) / rescueMult,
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

  return {
    W,
    H,
    metrics: m,
    arms,
    playerCount: count,
    players: pStates,
    hunter: {
      x: m.cx,
      y: m.cy,
      armIndex: startArm,
      dist: 0,
      dir: 1,
      speed: pace.speed,
      targetSpeed: pace.speed,
      paceMode: pace.mode,
      paceTimer: pace.duration,
      angle: -Math.PI / 2,
      targetAngle: -Math.PI / 2,
      fireCooldown: 0.85,
      telegraphTimer: 0,
      muzzleFlash: 0,
    },
    bullets: [],
    particles: [],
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
    const sp = (45 + rng() * 110) * (kind === 'puff' ? 0.85 : 1);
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

function pickHunterTargetAngle(state, rng) {
  const active = state.players.filter((p) => !p.eliminated);
  if (!active.length) return state.hunter.angle;
  const targetPlayer = active[Math.floor(rng() * active.length)];
  const hx = state.hunter.x;
  const hy = state.hunter.y;

  let tx = targetPlayer.parent.x;
  let ty = targetPlayer.parent.y;
  if (targetPlayer.babies.length && rng() < 0.68) {
    const b = targetPlayer.babies[Math.floor(rng() * targetPlayer.babies.length)];
    tx = b.x;
    ty = b.y;
  }
  const baseAngle = Math.atan2(ty - hy, tx - hx);
  const jitter = (rng() - 0.5) * 0.22;
  return baseAngle + jitter;
}

function fireBullet(state, angle, speed) {
  const { hunterRadius, bulletRadius } = state.metrics;
  const muzzle = hunterRadius * 1.1;
  state.bullets.push({
    id: uid(),
    x: state.hunter.x + Math.cos(angle) * muzzle,
    y: state.hunter.y + Math.sin(angle) * muzzle,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r: bulletRadius,
  });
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
    updateParticles(state, dt);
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

    // 2. Rescue babies spawning & pickup
    const rescueMult = p.boost?.rescueMult || 1;
    p.rescueCooldown -= dt * rescueMult;
    if (p.rescueCooldown <= 0) {
      if (p.rescues.length === 0 && p.babies.length < MAX_BABIES) {
        const pt = randomPointInZone(p.index, state.playerCount, state.W, state.H, m.rescueRadius, m.roadHalfWidth, m.hubRadius, rng);
        p.rescues.push({
          id: uid(),
          x: pt.x,
          y: pt.y,
          life: 7.5 * (rescueMult > 1 ? 1.1 : 1),
          maxLife: 7.5 * (rescueMult > 1 ? 1.1 : 1),
          pulse: 0,
        });
      }
      const baseCd = 8.0 - progress * 2.2;
      p.rescueCooldown = baseCd + rng() * 3.0;
    }

    for (let i = p.rescues.length - 1; i >= 0; i--) {
      const r = p.rescues[i];
      r.life -= dt;
      r.pulse += dt * 4;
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
    // Slightly peppier overall after 50% frenzy
    h.targetSpeed = nextPace.speed * (progress >= 0.5 ? 1.2 : 1.0);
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

  // 4. Hunter aiming, telegraph & escalating shooting from live road position
  if (h.muzzleFlash > 0) h.muzzleFlash = Math.max(0, h.muzzleFlash - dt);
  const angleDiff = Math.atan2(Math.sin(h.targetAngle - h.angle), Math.cos(h.targetAngle - h.angle));
  h.angle += angleDiff * (1 - Math.exp(-18 * dt));

  if (h.telegraphTimer > 0) {
    h.telegraphTimer -= dt;
    if (h.telegraphTimer <= 0) {
      const speed = bulletSpeedAt(state.elapsed, m.minDim, state.duration);
      const aim = h.targetAngle;
      fireBullet(state, aim, speed);
      // Rapid double/triple shots in the second half (50%+)
      if (progress >= 0.75 && rng() < 0.34) {
        fireBullet(state, aim - 0.17, speed * 0.96);
        fireBullet(state, aim + 0.17, speed * 0.96);
      } else if (progress >= 0.50 && rng() < 0.28) {
        fireBullet(state, aim + (rng() < 0.5 ? 0.14 : -0.14), speed * 0.98);
      }
      h.muzzleFlash = 0.16;
      const rate = fireRateAt(state.elapsed, state.duration);
      h.fireCooldown = Math.max(0.12, (1 / rate) * (0.82 + rng() * 0.36));
    }
  } else {
    h.fireCooldown -= dt;
    if (h.fireCooldown <= 0) {
      h.targetAngle = pickHunterTargetAngle(state, rng);
      h.telegraphTimer = 0.20 - progress * 0.09;
    }
  }

  // 5. Bullets movement & collision (parent shield checked BEFORE babies)
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    if (b.x < -30 || b.x > state.W + 30 || b.y < -30 || b.y > state.H + 30) {
      state.bullets.splice(i, 1);
      continue;
    }

    let consumed = false;
    for (const p of state.players) {
      if (p.eliminated) continue;
      const blockR = m.parentRadius * (p.boost?.shieldMult || 1) + b.r;
      if (Math.hypot(b.x - p.parent.x, b.y - p.parent.y) <= blockR) {
        p.blocked += 1;
        p.parent.shieldFlash = 0.24;
        const bSp = Math.hypot(b.vx, b.vy) || 1;
        p.parent.knockX += (b.vx / bSp) * 140;
        p.parent.knockY += (b.vy / bSp) * 140;
        spawnParticles(state, b.x, b.y, p.palette.accent, 8, 'spark', rng);
        state.bullets.splice(i, 1);
        consumed = true;
        break;
      }
    }
    if (consumed) continue;

    for (const p of state.players) {
      if (p.eliminated) continue;
      const hitR = m.babyRadius + b.r;
      for (let j = p.babies.length - 1; j >= 0; j--) {
        const baby = p.babies[j];
        if (Math.hypot(b.x - baby.x, b.y - baby.y) <= hitR) {
          p.babies.splice(j, 1);
          spawnParticles(state, baby.x, baby.y, '#fda4af', 12, 'puff', rng);
          state.bullets.splice(i, 1);
          consumed = true;
          if (p.babies.length === 0) {
            p.eliminated = true;
            p.eliminatedAt = state.elapsed;
            p.instantDrink = true;
            p.instantDrinkTimer = 4.0;
            p.rescues = [];
            p.parent.pointerId = null;
          }
          break;
        }
      }
      if (consumed) break;
    }
  }

  // 6. Early end if ≤1 active player remains
  const activeCount = state.players.filter((p) => !p.eliminated).length;
  if (activeCount <= 1 && state.endDelay == null) {
    state.endDelay = 1.1;
  }

  updateParticles(state, dt);
  return state;
}

function updateParticles(state, dt) {
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const pt = state.particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.vx *= Math.exp(-5 * dt);
    pt.vy *= Math.exp(-5 * dt);
    pt.life -= dt;
    if (pt.life <= 0) state.particles.splice(i, 1);
  }
}
