'use client';
import { useEffect, useRef } from 'react';
import { useI18n } from '@/components/i18n/LanguageProvider';
import {
  PIE3_START,
  PIE3_STEP,
  FRENZY_BANNER_DURATION,
  createGameState,
  stepGame,
  bindPointer,
  movePointer,
  releasePointer,
} from '@/lib/hunter-babies/engine';

export function formatClock(sec) {
  const s = Math.max(0, Math.ceil(sec));
  if (s < 60) return String(s);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

const WEAPON_ICON = {
  dual: '🔫',
  crossbow: '🏹',
  shotgun: '💥',
  grenade: '💣',
  rocket: '🚀',
};

function drawZonesAndRoads(ctx, state) {
  const { W, H, playerCount, players, metrics } = state;
  const { cx, cy, roadHalfWidth, hubRadius } = metrics;
  const roadW = roadHalfWidth * 2;
  const maxR = Math.hypot(W, H) + 40;

  // 1. Base field background + tinted player zones
  ctx.fillStyle = '#0d0919';
  ctx.fillRect(0, 0, W, H);

  if (playerCount === 2) {
    ctx.fillStyle = players[0].palette.tint;
    ctx.fillRect(0, 0, W, cy);
    ctx.fillStyle = players[1].palette.tint;
    ctx.fillRect(0, cy, W, H - cy);
  } else if (playerCount === 3) {
    for (let i = 0; i < 3; i++) {
      const a0 = PIE3_START + i * PIE3_STEP;
      ctx.fillStyle = players[i].palette.tint;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, a0, a0 + PIE3_STEP);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    const rects = [
      [0, 0, cx, cy],
      [cx, 0, W - cx, cy],
      [0, cy, cx, H - cy],
      [cx, cy, W - cx, H - cy],
    ];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = players[i].palette.tint;
      ctx.fillRect(...rects[i]);
    }
  }

  // Eliminated zone soft red dim
  for (const p of players) {
    if (!p.eliminated) continue;
    ctx.save();
    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    if (playerCount === 2) {
      ctx.fillRect(0, p.index === 0 ? 0 : cy, W, p.index === 0 ? cy : H - cy);
    } else if (playerCount === 3) {
      const a0 = PIE3_START + p.index * PIE3_STEP;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, a0, a0 + PIE3_STEP);
      ctx.closePath();
      ctx.fill();
    } else {
      const isLeft = p.index === 0 || p.index === 2;
      const isTop = p.index === 0 || p.index === 1;
      ctx.fillRect(isLeft ? 0 : cx, isTop ? 0 : cy, isLeft ? cx : W - cx, isTop ? cy : H - cy);
    }
    ctx.restore();
  }

  // 2. Styled Asphalt Roads separating player fields
  const strokeRoadArms = (width, color, dash = null) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'butt';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    if (playerCount === 2) {
      ctx.moveTo(0, cy);
      ctx.lineTo(W, cy);
    } else if (playerCount === 3) {
      for (let k = 0; k < 3; k++) {
        const a = PIE3_START + k * PIE3_STEP;
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
      }
    } else {
      ctx.moveTo(0, cy); ctx.lineTo(W, cy);
      ctx.moveTo(cx, 0); ctx.lineTo(cx, H);
    }
    ctx.stroke();
    ctx.restore();
  };

  // Curb outer edge
  strokeRoadArms(roadW + 4, '#64748b');
  // Central roundabout curb
  ctx.save();
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius + 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Dark asphalt surface
  strokeRoadArms(roadW, '#1e2433');
  ctx.save();
  ctx.fillStyle = '#1e2433';
  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Dashed yellow highway lane markings
  strokeRoadArms(2.2, 'rgba(251, 191, 36, 0.68)', [10, 9]);
}

// Radial countdown clock rendered right inside the center road junction / roundabout hub
function drawCenterJunctionClock(ctx, state) {
  const { cx, cy, hubRadius } = state.metrics;
  const remaining = Math.max(0, state.duration - state.elapsed);
  const frac = Math.max(0, Math.min(1, remaining / Math.max(1, state.duration)));
  const frenzy = state.elapsed >= state.duration * 0.5;
  const pulse = frenzy ? 0.5 + 0.5 * Math.sin(state.elapsed * 11) : 0;
  const dialR = Math.max(22, hubRadius * 0.84);

  ctx.save();

  // Outer frenzy glow around junction dial
  if (frenzy) {
    ctx.fillStyle = `rgba(239, 68, 68, ${0.18 + 0.16 * pulse})`;
    ctx.beginPath();
    ctx.arc(cx, cy, hubRadius + 4 + pulse * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dark crisp dial backing so countdown stays 100% readable even when Hunter crosses hub
  ctx.fillStyle = 'rgba(11, 6, 20, 0.92)';
  ctx.beginPath();
  ctx.arc(cx, cy, dialR, 0, Math.PI * 2);
  ctx.fill();

  // Background track ring
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.arc(cx, cy, dialR - 3, 0, Math.PI * 2);
  ctx.stroke();

  // Clockwise depleting radial progress arc
  const ringColor = remaining <= 10
    ? '#ef4444'
    : frenzy
      ? '#f97316'
      : '#38bdf8';
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const startA = -Math.PI / 2;
  ctx.arc(cx, cy, dialR - 3, startA, startA + Math.PI * 2 * frac, false);
  ctx.stroke();

  // Crisp countdown label inside the junction circle
  const label = formatClock(remaining);
  const fontSize = label.length >= 4 ? Math.round(dialR * 0.56) : Math.round(dialR * 0.72);
  ctx.fillStyle = frenzy ? '#fef08a' : '#ffffff';
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + 1);

  ctx.restore();
}

function drawPlayerHUDs(ctx, state, labels) {
  const { W, H, playerCount, players } = state;

  // No top floating pill in v18.2 — top HUDs sit cleanly near the top edge!
  const anchorFor = (idx) => {
    if (playerCount === 2) {
      return idx === 0
        ? { x: W / 2, y: 26, rot: Math.PI }
        : { x: W / 2, y: H - 24, rot: 0 };
    }
    if (playerCount === 3) {
      if (idx === 0) return { x: W / 2, y: 26, rot: Math.PI };
      if (idx === 1) return { x: W - 70, y: H - 26, rot: -0.18 };
      return { x: 70, y: H - 26, rot: 0.18 };
    }
    if (idx === 0) return { x: W * 0.24, y: 26, rot: Math.PI };
    if (idx === 1) return { x: W * 0.76, y: 26, rot: Math.PI };
    if (idx === 2) return { x: W * 0.24, y: H - 24, rot: 0 };
    return { x: W * 0.76, y: H - 24, rot: 0 };
  };

  for (const p of players) {
    const pos = anchorFor(p.index);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(pos.rot);

    const shortName = p.name.length > 9 ? p.name.slice(0, 8) + '…' : p.name;
    const text = p.eliminated
      ? `${p.animal.emoji} ${shortName} · ${labels.out}`
      : `${p.animal.emoji} ${shortName} · ${p.animal.babyEmoji}×${p.babies.length}`;

    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    const tw = ctx.measureText(text).width;
    const pw = tw + 18;
    const ph = 24;

    ctx.fillStyle = p.eliminated ? 'rgba(185, 28, 28, 0.85)' : 'rgba(12, 8, 24, 0.78)';
    ctx.strokeStyle = p.eliminated ? '#fca5a5' : p.palette.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 1);
    ctx.restore();

    if (p.eliminated) {
      let bx = W / 2, by = H / 2, brot = 0;
      if (playerCount === 2) {
        bx = W / 2;
        by = p.index === 0 ? H * 0.26 : H * 0.74;
        brot = p.index === 0 ? Math.PI : 0;
      } else if (playerCount === 3) {
        const a = PIE3_START + (p.index + 0.5) * PIE3_STEP;
        const r = state.metrics.minDim * 0.34;
        bx = state.metrics.cx + Math.cos(a) * r;
        by = state.metrics.cy + Math.sin(a) * r;
        brot = p.index === 0 ? Math.PI : 0;
      } else {
        bx = (p.index === 0 || p.index === 2) ? W * 0.25 : W * 0.75;
        by = (p.index === 0 || p.index === 1) ? H * 0.27 : H * 0.73;
        brot = (p.index === 0 || p.index === 1) ? Math.PI : 0;
      }
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(brot);
      ctx.font = '900 14px system-ui, -apple-system, sans-serif';
      const label = labels.instantDrink;
      const lw = ctx.measureText(label).width + 22;
      ctx.fillStyle = 'rgba(220, 38, 38, 0.92)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-lw / 2, -16, lw, 32, 16);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 1);
      ctx.restore();
    }
  }
}

// Stylized top-down Dual-Gun Hunter with independent left/right barrel recoil, muzzle flashes & weapon badge
function drawHunter(ctx, state) {
  const { hunterRadius } = state.metrics;
  const h = state.hunter;
  const progress = state.elapsed / Math.max(1, state.duration);
  const frenzy = progress >= 0.5;

  ctx.save();

  // Subtle frenzy aura pulsing after 50% time
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * (frenzy ? 12 : 4));
  ctx.fillStyle = frenzy
    ? `rgba(239, 68, 68, ${0.20 + 0.16 * pulse})`
    : `rgba(251, 191, 36, ${0.08 + 0.05 * pulse})`;
  ctx.beginPath();
  ctx.arc(h.x, h.y, hunterRadius * (frenzy ? 1.55 : 1.3), 0, Math.PI * 2);
  ctx.fill();

  // Weapon-specific aim telegraph
  if (h.telegraphTimer > 0) {
    if (h.weapon === 'crossbow') {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.88)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      ctx.moveTo(h.x + Math.cos(h.targetAngle) * hunterRadius, h.y + Math.sin(h.targetAngle) * hunterRadius);
      ctx.lineTo(h.x + Math.cos(h.targetAngle) * (hunterRadius * 5.2), h.y + Math.sin(h.targetAngle) * (hunterRadius * 5.2));
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (h.weapon === 'shotgun') {
      ctx.fillStyle = 'rgba(251, 146, 60, 0.22)';
      ctx.beginPath();
      ctx.moveTo(h.x, h.y);
      ctx.arc(h.x, h.y, hunterRadius * 3.8, h.targetAngle - 0.2, h.targetAngle + 0.2);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.strokeStyle = h.weapon === 'rocket'
        ? 'rgba(249, 115, 22, 0.9)'
        : frenzy ? 'rgba(248, 113, 113, 0.82)' : 'rgba(253, 224, 71, 0.72)';
      ctx.lineWidth = h.weapon === 'rocket' ? 3 : 2.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(h.x + Math.cos(h.targetAngle) * hunterRadius, h.y + Math.sin(h.targetAngle) * hunterRadius);
      ctx.lineTo(h.x + Math.cos(h.targetAngle) * (hunterRadius * 3.2), h.y + Math.sin(h.targetAngle) * (hunterRadius * 3.2));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  ctx.translate(h.x, h.y);
  ctx.rotate(h.angle);

  // Drop shadow on asphalt
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 3, hunterRadius * 0.95, hunterRadius * 1.08, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ranger vest / shoulders
  ctx.fillStyle = '#3f6212';
  ctx.strokeStyle = '#1a2e05';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-2, 0, hunterRadius * 0.68, hunterRadius * 1.02, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Left & Right dual guns (or special weapon barrel)
  const drawBarrel = (yOff, recoil, flash, color = '#cbd5e1', lenMult = 1.0) => {
    const rx = recoil * 4;
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.roundRect(1 - rx, yOff - 2.3, hunterRadius * 0.55, 4.6, 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(hunterRadius * 0.3 - rx, yOff - 2.1, hunterRadius * 0.98 * lenMult, 4.2, 2);
    ctx.fill();
    ctx.stroke();

    if (flash > 0) {
      const mx = hunterRadius * (1.35 * lenMult) - rx;
      ctx.fillStyle = 'rgba(254, 240, 138, 0.94)';
      ctx.beginPath();
      ctx.arc(mx, yOff, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f97316';
      ctx.beginPath();
      ctx.arc(mx, yOff, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  if (h.weapon === 'rocket') {
    // Shoulder rocket launcher tube
    drawBarrel(6.5, h.recoilRight, h.muzzleFlashRight, '#f97316', 1.15);
    drawBarrel(-6.5, h.recoilLeft * 0.4, 0, '#94a3b8', 0.8);
  } else if (h.weapon === 'crossbow') {
    // Crossbow bow arms + center rail
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(hunterRadius * 0.95, -13);
    ctx.quadraticCurveTo(hunterRadius * 1.32, 0, hunterRadius * 0.95, 13);
    ctx.stroke();
    drawBarrel(0, h.recoilRight, h.muzzleFlashRight, '#e0f2fe', 1.05);
  } else {
    // Dual guns: left barrel (-6.8) and right barrel (+6.8)
    const barrelCol = h.weapon === 'shotgun' ? '#fb923c' : '#cbd5e1';
    drawBarrel(-6.8, h.recoilLeft, h.muzzleFlashLeft, barrelCol, 1.0);
    drawBarrel(6.8, h.recoilRight, h.muzzleFlashRight, barrelCol, 1.0);
  }

  // Wide-brim safari / ranger hat
  ctx.fillStyle = '#d97706';
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, hunterRadius * 0.76, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dark leather hatband
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, hunterRadius * 0.47, 0, Math.PI * 2);
  ctx.stroke();

  // Raised hat crown with highlight
  const crownGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, hunterRadius * 0.45);
  crownGrad.addColorStop(0, '#fbbf24');
  crownGrad.addColorStop(1, '#b45309');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.arc(0, 0, hunterRadius * 0.43, 0, Math.PI * 2);
  ctx.fill();

  // Front badge dot
  ctx.fillStyle = frenzy ? '#ef4444' : '#fef08a';
  ctx.beginPath();
  ctx.arc(hunterRadius * 0.46, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Compact floating weapon badge above Hunter when using a special weapon
  if (h.weapon !== 'dual') {
    ctx.save();
    const by = h.y - hunterRadius - 14;
    ctx.fillStyle = 'rgba(11, 6, 20, 0.85)';
    ctx.strokeStyle = frenzy ? '#ef4444' : '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(h.x, by, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.font = '13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(WEAPON_ICON[h.weapon] || '🎯', h.x, by + 1);
    ctx.restore();
  }
}

function drawEntities(ctx, state) {
  const { parentRadius, babyRadius, rescueRadius } = state.metrics;

  // 0. Shockwaves (Frenzy start + grenade/rocket blasts)
  for (const sw of state.shockwaves) {
    const alpha = Math.max(0, sw.life / sw.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha * 0.78;
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = 4 * alpha + 1.5;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  for (const p of state.players) {
    if (p.eliminated) continue;

    // 1. Rescue babies (glowing pulsing beacons — up to 3 simultaneous!)
    for (const r of p.rescues) {
      const pulse = 0.5 + 0.5 * Math.sin(r.pulse);
      const frac = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = frac < 0.25 ? 0.4 + 0.6 * (frac / 0.25) : 1;
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rescueRadius + 3 + pulse * 4.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rescueRadius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();

      ctx.fillStyle = 'rgba(74, 222, 128, 0.24)';
      ctx.beginPath();
      ctx.arc(r.x, r.y, rescueRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = `${Math.round(rescueRadius * 1.25)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.animal.babyEmoji, r.x, r.y + 1);
      ctx.restore();
    }

    // 2. Dotted chain tether connecting parent -> babies
    if (p.babies.length) {
      ctx.save();
      ctx.strokeStyle = p.palette.border;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(p.parent.x, p.parent.y);
      for (const b of p.babies) ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3. Babies (full-brightness emoji)
    for (const b of p.babies) {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.strokeStyle = p.palette.accent;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(b.x, b.y, babyRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = `${Math.round(babyRadius * 1.35)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.animal.babyEmoji, b.x, b.y + 1);
      ctx.restore();
    }

    // 4. Parent (invincible shield)
    const par = p.parent;
    const flash = par.shieldFlash > 0;
    ctx.save();
    if (flash) {
      const k = par.shieldFlash / 0.26;
      ctx.strokeStyle = `rgba(254, 240, 138, ${k})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(par.x, par.y, parentRadius + (1 - k) * 15, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = flash ? 'rgba(254, 240, 138, 0.45)' : 'rgba(18, 12, 34, 0.84)';
    ctx.strokeStyle = flash ? '#fef08a' : p.palette.accent;
    ctx.lineWidth = flash ? 4 : 3;
    ctx.beginPath();
    ctx.arc(par.x, par.y, parentRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = `${Math.round(parentRadius * 1.25)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.animal.emoji, par.x, par.y + 1);
    ctx.restore();
  }

  // 5. Grenades (danger landing ring + fuse countdown arc + parabolic flying bomb)
  for (const g of state.grenades) {
    const ft = g.flightDuration > 0 ? Math.min(1, g.flightElapsed / g.flightDuration) : 1;
    const fuseFrac = Math.max(0, g.fuse / Math.max(0.01, g.maxFuse));
    const urgent = fuseFrac < 0.35;
    const arcLift = Math.sin(ft * Math.PI) * 34;

    ctx.save();
    // Glowing landing danger zone
    ctx.fillStyle = urgent ? 'rgba(239, 68, 68, 0.28)' : 'rgba(249, 115, 22, 0.16)';
    ctx.beginPath();
    ctx.arc(g.targetX, g.targetY, g.blastR, 0, Math.PI * 2);
    ctx.fill();

    // Dashed outer danger ring
    ctx.strokeStyle = urgent ? '#ef4444' : '#fb923c';
    ctx.lineWidth = urgent ? 2.6 : 1.8;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(g.targetX, g.targetY, g.blastR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Fuse countdown arc
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(g.targetX, g.targetY, g.blastR * 0.72, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fuseFrac);
    ctx.stroke();

    // Bomb sprite (elevated by parabolic arc during flight)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(g.x, g.y + 4, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `${Math.round(16 + (arcLift / 34) * 5)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('💣', g.x, g.y - arcLift);
    ctx.restore();
  }

  // 6. Projectiles (bullets, bolts, pellets, rockets)
  for (const b of state.bullets) {
    ctx.save();
    const ang = Math.atan2(b.vy, b.vx);
    const sp = Math.hypot(b.vx, b.vy) || 1;

    if (b.kind === 'bolt') {
      // Sleek cyan crossbow bolt
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(2, -4);
      ctx.lineTo(4, 0);
      ctx.lineTo(2, 4);
      ctx.closePath();
      ctx.fill();
    } else if (b.kind === 'rocket') {
      // Rocket with fiery exhaust
      ctx.translate(b.x, b.y);
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(249, 115, 22, 0.85)';
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.lineTo(-7, -4.5);
      ctx.lineTo(-7, 4.5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(-8, -4.2, 15, 8.4, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(5, -4.5);
      ctx.lineTo(5, 4.5);
      ctx.closePath();
      ctx.fill();
    } else {
      // Standard bullet or shotgun pellet
      const isPellet = b.kind === 'pellet';
      const tx = b.x - (b.vx / sp) * (isPellet ? 10 : 14);
      const ty = b.y - (b.vy / sp) * (isPellet ? 10 : 14);
      ctx.strokeStyle = isPellet ? 'rgba(239, 68, 68, 0.7)' : 'rgba(251, 146, 60, 0.68)';
      ctx.lineWidth = b.r * 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.fillStyle = isPellet ? '#fde047' : '#fef08a';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. Particles
  for (const pt of state.particles) {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size * (pt.kind === 'puff' ? 1.3 - alpha * 0.4 : alpha), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// Non-blocking Frenzy Announcement banner when crossing 50% time
function drawFrenzyBanner(ctx, state, label) {
  if (state.frenzyBannerTimer <= 0) return;
  const { W, H } = state;
  const t = 1 - state.frenzyBannerTimer / FRENZY_BANNER_DURATION;
  const alpha = t < 0.15 ? t / 0.15 : t > 0.72 ? (1 - t) / 0.28 : 1;
  const scale = t < 0.15 ? 0.72 + 0.34 * (t / 0.15) : 1.0 + 0.04 * Math.sin(t * Math.PI * 4);

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.translate(W / 2, H * 0.36);
  ctx.scale(scale, scale);

  ctx.font = '900 20px system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(label).width;
  const pw = Math.min(W - 28, tw + 34);
  const ph = 46;

  const grad = ctx.createLinearGradient(-pw / 2, 0, pw / 2, 0);
  grad.addColorStop(0, 'rgba(220, 38, 38, 0.94)');
  grad.addColorStop(0.5, 'rgba(234, 88, 12, 0.96)');
  grad.addColorStop(1, 'rgba(220, 38, 38, 0.94)');

  ctx.fillStyle = grad;
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 23);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 1);
  ctx.restore();
}

export default function HunterArena({ game, onFinish }) {
  const { t } = useI18n();
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const stateRef = useRef(null);
  const finishedRef = useRef(false);
  const durationSec = game.durationSec || 60;

  const labelsRef = useRef({
    instantDrink: t('hunter.instantDrink'),
    out: t('hunter.eliminated'),
    frenzyStart: t('hunter.frenzyStart'),
  });
  labelsRef.current = {
    instantDrink: t('hunter.instantDrink'),
    out: t('hunter.eliminated'),
    frenzyStart: t('hunter.frenzyStart'),
  };

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return undefined;

    const W = Math.max(300, Math.round(stage.clientWidth || window.innerWidth || 390));
    const H = Math.max(460, Math.round(stage.clientHeight || window.innerHeight || 760));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    finishedRef.current = false;
    const state = createGameState({
      players: game.players,
      animals: game.animals,
      boost: game.boost,
      duration: durationSec,
      W,
      H,
    });
    stateRef.current = state;

    let rafId = 0;
    let last = performance.now();
    let attrTick = 0;

    function frame(now) {
      const dt = (now - last) / 1000;
      last = now;
      stepGame(state, dt);

      attrTick += dt;
      if (attrTick >= 0.12 && stageRef.current) {
        attrTick = 0;
        const left = Math.max(0, Math.ceil(state.duration - state.elapsed));
        const totalRescues = state.players.reduce((acc, p) => acc + p.rescues.length, 0);
        stageRef.current.setAttribute('data-time', String(left));
        stageRef.current.setAttribute('data-frenzy', state.frenzyTriggered ? '1' : '0');
        stageRef.current.setAttribute('data-frenzy-banner', state.frenzyBannerTimer > 0 ? '1' : '0');
        stageRef.current.setAttribute('data-weapon', state.hunter.weapon);
        stageRef.current.setAttribute('data-rescues', String(totalRescues));
        const rescuePos = state.players.flatMap((p) => p.rescues.map((r) => `${p.index}:${Math.round(r.x)},${Math.round(r.y)}`)).join(';');
        stageRef.current.setAttribute('data-rescue-pos', rescuePos);
        stageRef.current.setAttribute('data-hunter-pos', `${Math.round(state.hunter.x)},${Math.round(state.hunter.y)}`);
      }

      drawZonesAndRoads(ctx, state);
      drawEntities(ctx, state);
      drawHunter(ctx, state);
      // Draw center road-junction countdown clock cleanly over the roundabout hub so it's always readable
      drawCenterJunctionClock(ctx, state);
      drawPlayerHUDs(ctx, state, labelsRef.current);
      drawFrenzyBanner(ctx, state, labelsRef.current.frenzyStart);

      if (state.finished) {
        if (!finishedRef.current) {
          finishedRef.current = true;
          onFinish(state.results);
        }
        return;
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [game, durationSec, onFinish]);

  function toCanvasCoords(e) {
    const canvas = canvasRef.current;
    const state = stateRef.current;
    if (!canvas || !state) return null;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * state.W;
    const y = ((e.clientY - rect.top) / rect.height) * state.H;
    return { x, y };
  }

  function handlePointerDown(e) {
    const state = stateRef.current;
    const pt = toCanvasCoords(e);
    if (!state || !pt) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    bindPointer(state, e.pointerId, pt.x, pt.y);
  }

  function handlePointerMove(e) {
    const state = stateRef.current;
    const pt = toCanvasCoords(e);
    if (!state || !pt) return;
    movePointer(state, e.pointerId, pt.x, pt.y);
  }

  function handlePointerUp(e) {
    const state = stateRef.current;
    if (!state) return;
    releasePointer(state, e.pointerId);
  }

  return (
    <div
      ref={stageRef}
      className="hunter-fs-stage"
      data-hunter-arena
      data-players={game.players.length}
      data-time={durationSec}
      data-frenzy="0"
      data-frenzy-banner="0"
      data-weapon="dual"
      data-rescues="0"
    >
      <canvas
        ref={canvasRef}
        className="hunter-fs-canvas"
        data-hunter-canvas
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
    </div>
  );
}
