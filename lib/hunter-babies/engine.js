// Pure physics & rules engine for Hunter & Babies (麻鷹捉雞仔).
// Zero DOM / Canvas dependencies so every rule is unit-tested in Node.
import { animalById, ZONE_PALETTES } from './animals.js';

export const ROUND_DURATION = 60; // seconds
export const INITIAL_BABIES = 3;
export const MAX_BABIES = 8;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

// Quiet special-player default advantage (never displayed to regular players)
export const QUIET_SHIELD_MULT = 1.2;  // +20% wider parent shield/block hitbox
export const QUIET_RESCUE_MULT = 1.35; // 1.35x faster rescue baby spawns in their zone

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function arenaMetrics(W, H) {
  const minDim = Math.min(W, H);
  return {
    W,
    H,
    cx: W / 2,
    cy: H / 2,
    minDim,
    hunterRadius: minDim * 0.082,
    hunterSafeRadius: minDim * 0.148,
    parentRadius: minDim * 0.056,
    babyRadius: minDim * 0.031,
    bulletRadius: minDim * 0.017,
    rescueRadius: minDim * 0.037,
    dividerPad: 4,
    edgePad: 10,
  };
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

export function zoneOfPoint(x, y, playerCount, W, H) {
  const cx = W / 2;
  const cy = H / 2;
  if (playerCount === 2) {
    return y < cy ? 0 : 1;
  }
  if (playerCount === 3) {
    const a = normalizeAngleFrom(Math.atan2(y - cy, x - cx), PIE3_START);
    const idx = Math.floor((a - PIE3_START) / PIE3_STEP);
    return clamp(idx, 0, 2);
  }
  // 4 players: 0=TL, 1=TR, 2=BL, 3=BR
  const row = y < cy ? 0 : 1;
  const col = x < cx ? 0 : 1;
  return row * 2 + col;
}

export function zoneCenterAngle(zoneIndex, playerCount) {
  if (playerCount === 2) return zoneIndex === 0 ? -Math.PI / 2 : Math.PI / 2;
  if (playerCount === 3) return PIE3_START + (zoneIndex + 0.5) * PIE3_STEP;
  return [(-3 * Math.PI) / 4, -Math.PI / 4, (3 * Math.PI) / 4, Math.PI / 4][zoneIndex] ?? -Math.PI / 4;
}

// Maximum ray length from (cx, cy) along angle `a` that stays inside [minX, maxX] x [minY, maxY]
function maxRayInBox(cx, cy, a, minX, maxX, minY, maxY) {
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  let tMax = Infinity;
  if (ca > 1e-6) tMax = Math.min(tMax, (maxX - cx) / ca);
  else if (ca < -1e-6) tMax = Math.min(tMax, (minX - cx) / ca);
  if (sa > 1e-6) tMax = Math.min(tMax, (maxY - cy) / sa);
  else if (sa < -1e-6) tMax = Math.min(tMax, (minY - cy) / sa);
  return Number.isFinite(tMax) ? Math.max(0, tMax) : 0;
}

// Strictly clamp a circle of `entityRadius` inside `zoneIndex` and outside the center hunter's safe ring.
export function clampToZone(x, y, zoneIndex, playerCount, W, H, entityRadius, hunterSafeRadius) {
  const cx = W / 2;
  const cy = H / 2;
  const pad = 8 + entityRadius;
  const div = 4 + entityRadius;
  const minR = hunterSafeRadius + entityRadius;

  if (playerCount === 2) {
    let nx = clamp(x, pad, W - pad);
    let ny = zoneIndex === 0 ? clamp(y, pad, cy - div) : clamp(y, cy + div, H - pad);
    const dx = nx - cx;
    const dy = ny - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < minR) {
      if (dist < 1e-4) {
        nx = cx;
        ny = zoneIndex === 0 ? cy - minR : cy + minR;
      } else {
        nx = cx + (dx / dist) * minR;
        ny = cy + (dy / dist) * minR;
      }
      // Ensure still in own half and inside box
      nx = clamp(nx, pad, W - pad);
      ny = zoneIndex === 0 ? Math.min(ny, cy - div) : Math.max(ny, cy + div);
      // If y-clamp pulled it slightly inside minR, push x outward so dist >= minR
      const ndy = ny - cy;
      if (Math.hypot(nx - cx, ndy) < minR) {
        const needX = Math.sqrt(Math.max(0, minR * minR - ndy * ndy));
        nx = clamp(cx + (dx >= 0 ? needX : -needX), pad, W - pad);
      }
    }
    return { x: nx, y: ny };
  }

  if (playerCount === 4) {
    const isLeft = zoneIndex === 0 || zoneIndex === 2;
    const isTop = zoneIndex === 0 || zoneIndex === 1;
    let nx = isLeft ? clamp(x, pad, cx - div) : clamp(x, cx + div, W - pad);
    let ny = isTop ? clamp(y, pad, cy - div) : clamp(y, cy + div, H - pad);
    const dx = nx - cx;
    const dy = ny - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < minR) {
      const fallbackA = zoneCenterAngle(zoneIndex, 4);
      const ux = dist < 1e-4 ? Math.cos(fallbackA) : dx / dist;
      const uy = dist < 1e-4 ? Math.sin(fallbackA) : dy / dist;
      nx = cx + ux * minR;
      ny = cy + uy * minR;
      // Keep strictly inside the quadrant
      nx = isLeft ? clamp(nx, pad, cx - div) : clamp(nx, cx + div, W - pad);
      ny = isTop ? clamp(ny, pad, cy - div) : clamp(ny, cy + div, H - pad);
      const ndx = nx - cx;
      const ndy = ny - cy;
      if (Math.hypot(ndx, ndy) < minR) {
        // Push along the axis with room
        const need = Math.sqrt(Math.max(0, minR * minR - ndy * ndy));
        nx = isLeft ? clamp(cx - need, pad, cx - div) : clamp(cx + need, cx + div, W - pad);
      }
    }
    return { x: nx, y: ny };
  }

  // 3 players: 120° pie slices
  const a0 = PIE3_START + zoneIndex * PIE3_STEP;
  const a1 = a0 + PIE3_STEP;
  const mid = (a0 + a1) / 2;
  const dx = x - cx;
  const dy = y - cy;
  let r = Math.hypot(dx, dy);
  let a = r < 1e-4 ? mid : normalizeAngleFrom(Math.atan2(dy, dx), PIE3_START);

  // If angle is in another slice, snap to the nearest edge of our slice
  if (a < a0 || a > a1) {
    // Compare angular distance to a0 and a1 (modulo 2π)
    const d0 = Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0)));
    const d1 = Math.abs(Math.atan2(Math.sin(a - a1), Math.cos(a - a1)));
    a = d0 <= d1 ? a0 : a1;
  }

  r = Math.max(r, minR);
  // Angular margin so the circle of radius `entityRadius` doesn't cross the divider ray
  const angPad = Math.min(0.45, Math.asin(Math.min(0.95, (entityRadius + 4) / Math.max(r, entityRadius + 5))));
  a = clamp(a, a0 + angPad, a1 - angPad);

  // Clamp r to stay inside the rectangular canvas bounds along ray `a`
  const maxR = maxRayInBox(cx, cy, a, pad, W - pad, pad, H - pad);
  if (maxR >= minR) {
    r = clamp(r, minR, maxR);
  } else {
    // Rare very narrow corner: pull angle slightly toward slice midpoint
    a = mid;
    const midMax = maxRayInBox(cx, cy, a, pad, W - pad, pad, H - pad);
    r = Math.max(minR, Math.min(r, midMax));
  }

  return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
}

export function randomPointInZone(zoneIndex, playerCount, W, H, entityRadius, hunterSafeRadius, rng = Math.random) {
  const cx = W / 2;
  const cy = H / 2;
  const pad = 16 + entityRadius;
  const minR = hunterSafeRadius + entityRadius + 24;

  if (playerCount === 3) {
    const a0 = PIE3_START + zoneIndex * PIE3_STEP;
    const a = a0 + (0.2 + 0.6 * rng()) * PIE3_STEP;
    const maxR = maxRayInBox(cx, cy, a, pad, W - pad, pad, H - pad);
    const hi = Math.max(minR + 8, maxR - 12);
    const r = minR + rng() * Math.max(0, hi - minR);
    return clampToZone(cx + Math.cos(a) * r, cy + Math.sin(a) * r, zoneIndex, 3, W, H, entityRadius, hunterSafeRadius);
  }

  // 2P or 4P: sample inside the zone rectangle and clamp
  for (let tries = 0; tries < 16; tries++) {
    let rx, ry;
    if (playerCount === 2) {
      rx = pad + rng() * (W - 2 * pad);
      ry = zoneIndex === 0
        ? pad + rng() * Math.max(10, cy - pad - 14)
        : cy + 14 + rng() * Math.max(10, H - cy - pad - 14);
    } else {
      const isLeft = zoneIndex === 0 || zoneIndex === 2;
      const isTop = zoneIndex === 0 || zoneIndex === 1;
      rx = isLeft
        ? pad + rng() * Math.max(10, cx - pad - 14)
        : cx + 14 + rng() * Math.max(10, W - cx - pad - 14);
      ry = isTop
        ? pad + rng() * Math.max(10, cy - pad - 14)
        : cy + 14 + rng() * Math.max(10, H - cy - pad - 14);
    }
    if (Math.hypot(rx - cx, ry - cy) >= minR) {
      return clampToZone(rx, ry, zoneIndex, playerCount, W, H, entityRadius, hunterSafeRadius);
    }
  }
  const a = zoneCenterAngle(zoneIndex, playerCount);
  return clampToZone(cx + Math.cos(a) * (minR + 30), cy + Math.sin(a) * (minR + 30), zoneIndex, playerCount, W, H, entityRadius, hunterSafeRadius);
}

// Escalating shooting rate (shots/second) over the 60s round:
// Starts friendly (~1.3 shots/sec), ramps steadily up to ~5.2 shots/sec by 60s.
export function fireRateAt(elapsedSec, duration = ROUND_DURATION) {
  const t = clamp(elapsedSec / Math.max(1, duration), 0, 1);
  return 1.3 + 3.9 * Math.pow(t, 1.35);
}

// Bullet speed scales with arena size and ramps up over the 60s round.
export function bulletSpeedAt(elapsedSec, minDim, duration = ROUND_DURATION) {
  const t = clamp(elapsedSec / Math.max(1, duration), 0, 1);
  return minDim * (0.44 + 0.36 * t);
}

let nextEntityId = 1;
const uid = () => nextEntityId++;

export function createGameState({ players, animals = {}, boost = {}, W = 390, H = 520, duration = ROUND_DURATION, rng = Math.random }) {
  const count = clamp(players.length, MIN_PLAYERS, MAX_PLAYERS);
  const m = arenaMetrics(W, H);
  const pStates = players.slice(0, count).map((name, idx) => {
    const a = zoneCenterAngle(idx, count);
    const parentDist = m.hunterSafeRadius + m.parentRadius + m.minDim * 0.11;
    const pPos = clampToZone(m.cx + Math.cos(a) * parentDist, m.cy + Math.sin(a) * parentDist, idx, count, W, H, m.parentRadius, m.hunterSafeRadius);
    const bCfg = boost?.[name] || {};
    const shieldMult = Number(bCfg.shieldMult) > 0 ? Number(bCfg.shieldMult) : 1;
    const rescueMult = Number(bCfg.rescueMult) > 0 ? Number(bCfg.rescueMult) : 1;

    // Place initial 3 babies in a neat trailing line behind the parent (away from center hunter)
    const babies = [];
    for (let i = 0; i < INITIAL_BABIES; i++) {
      const dist = parentDist + m.parentRadius + m.babyRadius * (1.8 + i * 2.15);
      const bPos = clampToZone(m.cx + Math.cos(a) * dist, m.cy + Math.sin(a) * dist, idx, count, W, H, m.babyRadius, m.hunterSafeRadius);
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

  return {
    W,
    H,
    metrics: m,
    playerCount: count,
    players: pStates,
    hunter: {
      angle: -Math.PI / 2,
      targetAngle: -Math.PI / 2,
      fireCooldown: 0.9,
      telegraphTimer: 0,
      pendingTarget: null,
      muzzleFlash: 0,
    },
    bullets: [],
    particles: [],
    elapsed: 0,
    duration,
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
  const clamped = clampToZone(x, y, playerIndex, state.playerCount, state.W, state.H, state.metrics.parentRadius, state.metrics.hunterSafeRadius);
  p.parent.targetX = clamped.x;
  p.parent.targetY = clamped.y;
  if (pointerId !== null) p.parent.pointerId = pointerId;
}

export function releasePointer(state, pointerId) {
  for (const p of state.players) {
    if (p.parent.pointerId === pointerId) {
      p.parent.pointerId = null;
    }
  }
}

export function bindPointer(state, pointerId, x, y) {
  const idx = zoneOfPoint(x, y, state.playerCount, state.W, state.H);
  const p = state.players[idx];
  if (!p || p.eliminated) return -1;
  // Don't steal if another finger is already controlling this player? Actually rebinding to the newest touch in their zone feels responsive.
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
  const { cx, cy } = state.metrics;

  // Aim at a random baby 65% of the time, or near the parent/zone 35% of the time
  let tx = targetPlayer.parent.x;
  let ty = targetPlayer.parent.y;
  if (targetPlayer.babies.length && rng() < 0.65) {
    const b = targetPlayer.babies[Math.floor(rng() * targetPlayer.babies.length)];
    tx = b.x;
    ty = b.y;
  }
  const baseAngle = Math.atan2(ty - cy, tx - cx);
  // Slight angular spread so shots feel dynamic
  const jitter = (rng() - 0.5) * 0.24;
  return baseAngle + jitter;
}

function fireBullet(state, angle, speed) {
  const { cx, cy, hunterRadius, bulletRadius } = state.metrics;
  const muzzle = hunterRadius * 0.95;
  state.bullets.push({
    id: uid(),
    x: cx + Math.cos(angle) * muzzle,
    y: cy + Math.sin(angle) * muzzle,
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

  // Handle brief celebration / callout delay after ≤1 active player remains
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

  // 1. Update parents & baby chains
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
    const clampedParent = clampToZone(nextX, nextY, p.index, state.playerCount, state.W, state.H, m.parentRadius, m.hunterSafeRadius);
    p.parent.x = clampedParent.x;
    p.parent.y = clampedParent.y;

    // Follow-the-leader babies chain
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
        // Pull smoothly behind leader at exact spacing
        const targetX = leader.x + (dx / dist) * spacing;
        const targetY = leader.y + (dy / dist) * spacing;
        tx = b.x + (targetX - b.x) * babyFollow;
        ty = b.y + (targetY - b.y) * babyFollow;
      } else if (dist < spacing * 0.72) {
        // Gently push away from center hunter so babies don't stack on top of parent
        const outA = dist > 1e-3 ? Math.atan2(dy, dx) : zoneCenterAngle(p.index, state.playerCount);
        const targetX = leader.x + Math.cos(outA) * spacing;
        const targetY = leader.y + Math.sin(outA) * spacing;
        tx = b.x + (targetX - b.x) * babyFollow * 0.65;
        ty = b.y + (targetY - b.y) * babyFollow * 0.65;
      }

      const clampedBaby = clampToZone(tx, ty, p.index, state.playerCount, state.W, state.H, m.babyRadius, m.hunterSafeRadius);
      b.x = clampedBaby.x;
      b.y = clampedBaby.y;
    }

    // 2. Rescue babies spawning & pickup
    const rescueMult = p.boost?.rescueMult || 1;
    p.rescueCooldown -= dt * rescueMult;
    if (p.rescueCooldown <= 0) {
      if (p.rescues.length === 0 && p.babies.length < MAX_BABIES) {
        const pt = randomPointInZone(p.index, state.playerCount, state.W, state.H, m.rescueRadius, m.hunterSafeRadius, rng);
        p.rescues.push({
          id: uid(),
          x: pt.x,
          y: pt.y,
          life: 7.5 * (rescueMult > 1 ? 1.1 : 1),
          maxLife: 7.5 * (rescueMult > 1 ? 1.1 : 1),
          pulse: 0,
        });
      }
      // Slightly faster rescues in second half of round
      const progress = state.elapsed / state.duration;
      const baseCd = 8.2 - progress * 2.2;
      p.rescueCooldown = baseCd + rng() * 3.0;
    }

    for (let i = p.rescues.length - 1; i >= 0; i--) {
      const r = p.rescues[i];
      r.life -= dt;
      r.pulse += dt * 4;
      const d = Math.hypot(p.parent.x - r.x, p.parent.y - r.y);
      if (d <= m.parentRadius + m.rescueRadius) {
        // Rescued! Add +1 baby to the back of the chain
        const tail = p.babies.length ? p.babies[p.babies.length - 1] : p.parent;
        const a = zoneCenterAngle(p.index, state.playerCount);
        const pos = clampToZone(tail.x + Math.cos(a) * chainSpacing * 0.7, tail.y + Math.sin(a) * chainSpacing * 0.7, p.index, state.playerCount, state.W, state.H, m.babyRadius, m.hunterSafeRadius);
        p.babies.push({ id: uid(), x: pos.x, y: pos.y });
        p.rescued += 1;
        spawnParticles(state, r.x, r.y, '#4ade80', 10, 'spark', rng);
        p.rescues.splice(i, 1);
      } else if (r.life <= 0) {
        p.rescues.splice(i, 1);
      }
    }
  }

  // 3. Hunter rotation, telegraph & escalating shooting
  const h = state.hunter;
  if (h.muzzleFlash > 0) h.muzzleFlash = Math.max(0, h.muzzleFlash - dt);

  // Smoothly turn hunter toward targetAngle
  const angleDiff = Math.atan2(Math.sin(h.targetAngle - h.angle), Math.cos(h.targetAngle - h.angle));
  h.angle += angleDiff * (1 - Math.exp(-16 * dt));

  if (h.telegraphTimer > 0) {
    h.telegraphTimer -= dt;
    if (h.telegraphTimer <= 0) {
      const speed = bulletSpeedAt(state.elapsed, m.minDim, state.duration);
      const aim = h.targetAngle;
      fireBullet(state, aim, speed);
      // Occasional mini-bursts in the final 18 seconds
      if (state.elapsed >= state.duration - 18 && rng() < 0.32) {
        const spread = 0.19;
        fireBullet(state, aim - spread, speed * 0.96);
        fireBullet(state, aim + spread, speed * 0.96);
      }
      h.muzzleFlash = 0.16;
      const rate = fireRateAt(state.elapsed, state.duration);
      h.fireCooldown = Math.max(0.14, (1 / rate) * (0.82 + rng() * 0.36));
    }
  } else {
    h.fireCooldown -= dt;
    if (h.fireCooldown <= 0) {
      h.targetAngle = pickHunterTargetAngle(state, rng);
      // Brief telegraph before firing (shorter at high intensity)
      const progress = state.elapsed / state.duration;
      h.telegraphTimer = 0.20 - progress * 0.08;
    }
  }

  // 4. Bullets movement & collision (check parent shield BEFORE babies)
  for (let i = state.bullets.length - 1; i >= 0; i--) {
    const b = state.bullets[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    // Out of bounds
    if (b.x < -30 || b.x > state.W + 30 || b.y < -30 || b.y > state.H + 30) {
      state.bullets.splice(i, 1);
      continue;
    }

    let consumed = false;
    for (const p of state.players) {
      if (p.eliminated) continue;
      // Parent absorption (invincible)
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

    // Baby 1-shot kill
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

  // 5. Check early end (all eliminated or sole survivor left)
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
