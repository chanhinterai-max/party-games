// Automated Hunter & Babies v18.2 balance simulator
// Runs 120 simulated 60s rounds across 2P, 3P, and 4P with Passive, Average, and Skilled AI profiles.
import {
  createGameState,
  stepGame,
  setParentTarget,
  zoneOfPoint,
} from '../lib/hunter-babies/engine.js';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

// Profiles:
// - passive: rarely moves, never chases rescues
// - average: ~280ms human-like reaction cadence, blocks incoming bullets/grenades, grabs nearby rescues
// - skilled: ~140ms quick reaction cadence, actively intercepts threats & chains rescues
const PROFILES = {
  passive: { reactSec: 1.5, blockChance: 0.08, rescueRange: 0, jitter: 35 },
  average: { reactSec: 0.30, blockChance: 0.66, rescueRange: 155, jitter: 20 },
  skilled: { reactSec: 0.14, blockChance: 0.95, rescueRange: 280, jitter: 5 },
};

function decideTarget(state, p, profile, rng) {
  const m = state.metrics;
  const par = p.parent;

  // 1. Check incoming projectiles heading into this player's zone
  let bestThreat = null;
  let bestTime = Infinity;
  for (const b of state.bullets) {
    const sp = Math.hypot(b.vx, b.vy);
    if (sp < 1) continue;
    // Predict position 0.15..0.55s ahead
    for (const lead of [0.12, 0.25, 0.40]) {
      const fx = b.x + b.vx * lead;
      const fy = b.y + b.vy * lead;
      if (zoneOfPoint(fx, fy, state.playerCount, state.W, state.H) !== p.index) continue;
      // Check if it threatens any baby or is close to parent
      let minBabyD = Infinity;
      for (const baby of p.babies) {
        const d = Math.hypot(fx - baby.x, fy - baby.y);
        if (d < minBabyD) minBabyD = d;
      }
      if (minBabyD < 95 && lead < bestTime) {
        bestTime = lead;
        // Intercept slightly closer to hunter than the baby
        bestThreat = {
          x: b.x + b.vx * (lead * 0.72),
          y: b.y + b.vy * (lead * 0.72),
        };
      }
    }
  }

  // 2. Check grenades landing in this player's zone
  if (!bestThreat) {
    for (const g of state.grenades) {
      if (g.playerIndex !== p.index) continue;
      if (g.flightElapsed / Math.max(0.01, g.flightDuration) >= 0.45) {
        bestThreat = { x: g.targetX, y: g.targetY };
        break;
      }
    }
  }

  if (bestThreat && rng() < profile.blockChance) {
    return {
      x: bestThreat.x + (rng() - 0.5) * profile.jitter,
      y: bestThreat.y + (rng() - 0.5) * profile.jitter,
    };
  }

  // 3. Otherwise grab nearest rescue baby within profile.rescueRange
  if (profile.rescueRange > 0 && p.rescues.length > 0) {
    let bestR = null;
    let bestD = Infinity;
    for (const r of p.rescues) {
      const d = Math.hypot(r.x - par.x, r.y - par.y);
      if (d < bestD && d <= profile.rescueRange) {
        bestD = d;
        bestR = r;
      }
    }
    if (bestR) {
      return {
        x: bestR.x + (rng() - 0.5) * profile.jitter * 0.6,
        y: bestR.y + (rng() - 0.5) * profile.jitter * 0.6,
      };
    }
  }

  // 4. Default defensive stance: guard between hunter and first baby
  if (profile.blockChance > 0.3 && p.babies.length > 0) {
    const b0 = p.babies[0];
    const hx = state.hunter.x;
    const hy = state.hunter.y;
    const ang = Math.atan2(hy - b0.y, hx - b0.x);
    return {
      x: b0.x + Math.cos(ang) * (m.parentRadius + m.babyRadius + 16),
      y: b0.y + Math.sin(ang) * (m.parentRadius + m.babyRadius + 16),
    };
  }

  return null;
}

function runBatch(profileName, roundsPerCount = 40) {
  const profile = PROFILES[profileName];
  const W = 390, H = 844;
  const dt = 1 / 30;
  let totalPlayers = 0;
  let survived = 0;
  let totalBabies = 0;
  let totalBlocked = 0;
  let totalRescued = 0;
  const byCount = {};

  for (const count of [2, 3, 4]) {
    let cTotal = 0, cSurv = 0, cBabies = 0;
    for (let r = 0; r < roundsPerCount; r++) {
      const rng = makeRng(1000 * count + r * 97 + profileName.charCodeAt(0) * 13);
      const names = Array.from({ length: count }, (_, i) => `P${i + 1}`);
      const state = createGameState({ players: names, W, H, duration: 60, rng });
      const timers = names.map(() => rng() * profile.reactSec);

      while (!state.finished) {
        for (let i = 0; i < count; i++) {
          const p = state.players[i];
          if (p.eliminated) continue;
          timers[i] -= dt;
          if (timers[i] <= 0) {
            timers[i] = profile.reactSec * (0.8 + rng() * 0.4);
            const tgt = decideTarget(state, p, profile, rng);
            if (tgt) setParentTarget(state, i, tgt.x, tgt.y);
          }
        }
        stepGame(state, dt, rng);
      }

      for (const p of state.players) {
        totalPlayers++;
        cTotal++;
        if (!p.eliminated && p.babies.length > 0) {
          survived++;
          cSurv++;
        }
        totalBabies += p.babies.length;
        cBabies += p.babies.length;
        totalBlocked += p.blocked;
        totalRescued += p.rescued;
      }
    }
    byCount[`${count}P`] = {
      survivalPct: Number(((cSurv / cTotal) * 100).toFixed(1)),
      avgBabies: Number((cBabies / cTotal).toFixed(2)),
    };
  }

  return {
    profile: profileName,
    rounds: roundsPerCount * 3,
    playerSamples: totalPlayers,
    survivalPct: Number(((survived / totalPlayers) * 100).toFixed(1)),
    avgEndBabies: Number((totalBabies / totalPlayers).toFixed(2)),
    avgBlocked: Number((totalBlocked / totalPlayers).toFixed(1)),
    avgRescued: Number((totalRescued / totalPlayers).toFixed(1)),
    byCount,
  };
}

const results = ['passive', 'average', 'skilled'].map((p) => runBatch(p, 40));
console.log(JSON.stringify(results, null, 2));
