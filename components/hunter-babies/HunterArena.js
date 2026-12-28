'use client';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/i18n/LanguageProvider';
import FullscreenButton from '@/components/party/FullscreenButton';
import {
  PIE3_START,
  PIE3_STEP,
  createGameState,
  stepGame,
  bindPointer,
  movePointer,
  releasePointer,
  computeHunterResults,
} from '@/lib/hunter-babies/engine';

export function formatSec(sec) {
  const s = Math.max(0, Math.ceil(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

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
  // Central hub curb
  ctx.save();
  ctx.fillStyle = '#64748b';
  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius + 2, 0, Math.PI * 2);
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

  // Subtle center roundabout ring
  ctx.save();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.35)';
  ctx.lineWidth = 1.8;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(cx, cy, hubRadius * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Dashed yellow highway lane markings
  strokeRoadArms(2.2, 'rgba(251, 191, 36, 0.68)', [10, 9]);
}

function drawPlayerHUDs(ctx, state, labels) {
  const { W, H, playerCount, players } = state;

  const anchorFor = (idx) => {
    if (playerCount === 2) {
      return idx === 0
        ? { x: W / 2, y: 66, rot: Math.PI }
        : { x: W / 2, y: H - 24, rot: 0 };
    }
    if (playerCount === 3) {
      if (idx === 0) return { x: W / 2, y: 66, rot: Math.PI };
      if (idx === 1) return { x: W - 70, y: H - 26, rot: -0.18 };
      return { x: 70, y: H - 26, rot: 0.18 };
    }
    // 4P corners (keep top HUDs below floating timer pill)
    if (idx === 0) return { x: W * 0.24, y: 66, rot: Math.PI };
    if (idx === 1) return { x: W * 0.76, y: 66, rot: Math.PI };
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

// Stylized top-down Hunter (wide-brim safari/ranger hat, vest, rotating rifle barrel + muzzle flash)
function drawHunter(ctx, state) {
  const { hunterRadius } = state.metrics;
  const h = state.hunter;
  const progress = state.elapsed / Math.max(1, state.duration);
  const frenzy = progress >= 0.5;

  ctx.save();

  // Subtle frenzy aura pulsing after 50% time
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * (frenzy ? 12 : 4));
  ctx.fillStyle = frenzy
    ? `rgba(239, 68, 68, ${0.18 + 0.16 * pulse})`
    : `rgba(251, 191, 36, ${0.08 + 0.05 * pulse})`;
  ctx.beginPath();
  ctx.arc(h.x, h.y, hunterRadius * (frenzy ? 1.55 : 1.3), 0, Math.PI * 2);
  ctx.fill();

  // Aim telegraph laser line
  if (h.telegraphTimer > 0) {
    ctx.strokeStyle = frenzy ? 'rgba(248, 113, 113, 0.8)' : 'rgba(253, 224, 71, 0.72)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(h.x + Math.cos(h.targetAngle) * hunterRadius, h.y + Math.sin(h.targetAngle) * hunterRadius);
    ctx.lineTo(h.x + Math.cos(h.targetAngle) * (hunterRadius * 3.1), h.y + Math.sin(h.targetAngle) * (hunterRadius * 3.1));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.translate(h.x, h.y);
  ctx.rotate(h.angle);

  // Drop shadow on asphalt
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 3, hunterRadius * 0.95, hunterRadius * 1.05, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ranger vest / shoulders
  ctx.fillStyle = '#3f6212'; // olive tactical vest
  ctx.strokeStyle = '#1a2e05';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-2, 0, hunterRadius * 0.68, hunterRadius * 0.98, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rifle stock (wooden) + dark steel barrel extending forward
  ctx.fillStyle = '#92400e';
  ctx.beginPath();
  ctx.roundRect(2, 3, hunterRadius * 0.65, 5, 2);
  ctx.fill();

  ctx.fillStyle = '#cbd5e1';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(hunterRadius * 0.35, 3.2, hunterRadius * 1.05, 4.4, 2);
  ctx.fill();
  ctx.stroke();

  // Muzzle flash starburst
  if (h.muzzleFlash > 0) {
    const mx = hunterRadius * 1.52;
    const my = 5.4;
    ctx.fillStyle = 'rgba(254, 240, 138, 0.92)';
    ctx.beginPath();
    ctx.arc(mx, my, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(mx, my, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wide-brim safari / ranger hat
  ctx.fillStyle = '#d97706'; // warm tan brim
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, hunterRadius * 0.78, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dark leather hatband
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, hunterRadius * 0.48, 0, Math.PI * 2);
  ctx.stroke();

  // Raised hat crown with highlight
  const crownGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, hunterRadius * 0.46);
  crownGrad.addColorStop(0, '#fbbf24');
  crownGrad.addColorStop(1, '#b45309');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.arc(0, 0, hunterRadius * 0.44, 0, Math.PI * 2);
  ctx.fill();

  // Little front hat crease / badge dot
  ctx.fillStyle = frenzy ? '#ef4444' : '#fef08a';
  ctx.beginPath();
  ctx.arc(hunterRadius * 0.47, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawEntities(ctx, state) {
  const { parentRadius, babyRadius, rescueRadius } = state.metrics;

  for (const p of state.players) {
    if (p.eliminated) continue;

    // 1. Rescue babies (glowing pulsing ring)
    for (const r of p.rescues) {
      const pulse = 0.5 + 0.5 * Math.sin(r.pulse);
      const frac = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = frac < 0.25 ? 0.4 + 0.6 * (frac / 0.25) : 1;
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rescueRadius + 3 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rescueRadius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();

      ctx.fillStyle = 'rgba(74, 222, 128, 0.22)';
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
      const k = par.shieldFlash / 0.24;
      ctx.strokeStyle = `rgba(254, 240, 138, ${k})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(par.x, par.y, parentRadius + (1 - k) * 14, 0, Math.PI * 2);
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

  // 5. Bullets
  for (const b of state.bullets) {
    ctx.save();
    const sp = Math.hypot(b.vx, b.vy) || 1;
    const tx = b.x - (b.vx / sp) * 14;
    const ty = b.y - (b.vy / sp) * 14;
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.68)';
    ctx.lineWidth = b.r * 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 6. Particles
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

export default function HunterArena({ game, fs, onFinish }) {
  const { t } = useI18n();
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const stateRef = useRef(null);
  const finishedRef = useRef(false);
  const durationSec = game.durationSec || 60;
  const [timeLeft, setTimeLeft] = useState(durationSec);
  const [frenzy, setFrenzy] = useState(false);

  const labelsRef = useRef({
    instantDrink: t('hunter.instantDrink'),
    out: t('hunter.eliminated'),
  });
  labelsRef.current = {
    instantDrink: t('hunter.instantDrink'),
    out: t('hunter.eliminated'),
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
    let lastShownSec = durationSec;
    let lastFrenzy = false;
    let posTick = 0;

    function frame(now) {
      const dt = (now - last) / 1000;
      last = now;
      stepGame(state, dt);

      const left = Math.max(0, Math.ceil(state.duration - state.elapsed));
      if (left !== lastShownSec) {
        lastShownSec = left;
        setTimeLeft(left);
      }
      const isFrenzy = state.elapsed >= state.duration * 0.5;
      if (isFrenzy !== lastFrenzy) {
        lastFrenzy = isFrenzy;
        setFrenzy(isFrenzy);
      }

      posTick += dt;
      if (posTick >= 0.15 && stageRef.current) {
        posTick = 0;
        stageRef.current.setAttribute('data-hunter-pos', `${Math.round(state.hunter.x)},${Math.round(state.hunter.y)}`);
      }

      drawZonesAndRoads(ctx, state);
      drawEntities(ctx, state);
      drawHunter(ctx, state);
      drawPlayerHUDs(ctx, state, labelsRef.current);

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

  function endEarly() {
    const state = stateRef.current;
    if (!state || finishedRef.current) return;
    finishedRef.current = true;
    state.finished = true;
    state.results = computeHunterResults(state.players);
    onFinish(state.results);
  }

  return (
    <div
      ref={stageRef}
      className="hunter-fs-stage"
      data-hunter-arena
      data-players={game.players.length}
      data-time={timeLeft}
      data-frenzy={frenzy ? '1' : '0'}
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
      <div className="hunter-float-pill">
        <span className={`hunter-timer ${frenzy ? 'hot' : ''}`} data-hunter-timer>
          {frenzy ? '⚡' : '⏱'} {formatSec(timeLeft)}
          {frenzy ? ` · ${t('hunter.frenzy')}` : ''}
        </span>
        <FullscreenButton fs={fs} compact />
        <button type="button" className="icon-btn compact" data-act="end-now" onClick={endEarly}>
          {t('hunter.endNow')}
        </button>
      </div>
    </div>
  );
}
