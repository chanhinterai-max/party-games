'use client';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/i18n/LanguageProvider';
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

function drawZones(ctx, state) {
  const { W, H, playerCount, players, metrics } = state;
  const { cx, cy, hunterSafeRadius } = metrics;

  // Base dark arena background
  ctx.fillStyle = '#0e081a';
  ctx.fillRect(0, 0, W, H);

  if (playerCount === 2) {
    ctx.fillStyle = players[0].palette.tint;
    ctx.fillRect(0, 0, W, cy);
    ctx.fillStyle = players[1].palette.tint;
    ctx.fillRect(0, cy, W, H - cy);

    // Crisp horizontal divider broken around hunter ring
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(Math.max(0, cx - hunterSafeRadius), cy);
    ctx.moveTo(Math.min(W, cx + hunterSafeRadius), cy);
    ctx.lineTo(W, cy);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (playerCount === 3) {
    const maxR = Math.hypot(W, H);
    for (let i = 0; i < 3; i++) {
      const a0 = PIE3_START + i * PIE3_STEP;
      const a1 = a0 + PIE3_STEP;
      ctx.fillStyle = players[i].palette.tint;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, maxR, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    for (let i = 0; i < 3; i++) {
      const a = PIE3_START + i * PIE3_STEP;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * hunterSafeRadius, cy + Math.sin(a) * hunterSafeRadius);
      ctx.lineTo(cx + Math.cos(a) * maxR, cy + Math.sin(a) * maxR);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  } else {
    // 4 quadrants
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
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(0, cy); ctx.lineTo(cx - hunterSafeRadius, cy);
    ctx.moveTo(cx + hunterSafeRadius, cy); ctx.lineTo(W, cy);
    ctx.moveTo(cx, 0); ctx.lineTo(cx, cy - hunterSafeRadius);
    ctx.moveTo(cx, cy + hunterSafeRadius); ctx.lineTo(cx, H);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Eliminated zone red dim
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
      ctx.arc(cx, cy, Math.hypot(W, H), a0, a0 + PIE3_STEP);
      ctx.closePath();
      ctx.fill();
    } else {
      const isLeft = p.index === 0 || p.index === 2;
      const isTop = p.index === 0 || p.index === 1;
      ctx.fillRect(isLeft ? 0 : cx, isTop ? 0 : cy, isLeft ? cx : W - cx, isTop ? cy : H - cy);
    }
    ctx.restore();
  }
}

function drawPlayerHUDs(ctx, state, labels) {
  const { W, H, playerCount, players } = state;

  const anchorFor = (idx) => {
    if (playerCount === 2) {
      return idx === 0
        ? { x: W / 2, y: 20, rot: Math.PI }
        : { x: W / 2, y: H - 20, rot: 0 };
    }
    if (playerCount === 3) {
      if (idx === 0) return { x: W / 2, y: 20, rot: Math.PI };
      if (idx === 1) return { x: W - 64, y: H - 22, rot: -0.22 };
      return { x: 64, y: H - 22, rot: 0.22 };
    }
    // 4P corners
    if (idx === 0) return { x: W * 0.25, y: 20, rot: Math.PI };
    if (idx === 1) return { x: W * 0.75, y: 20, rot: Math.PI };
    if (idx === 2) return { x: W * 0.25, y: H - 20, rot: 0 };
    return { x: W * 0.75, y: H - 20, rot: 0 };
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

    ctx.fillStyle = p.eliminated ? 'rgba(185, 28, 28, 0.85)' : 'rgba(12, 8, 24, 0.76)';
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

    // Big INSTANT DRINK callout in eliminated player's zone
    if (p.eliminated) {
      let bx = W / 2, by = H / 2, brot = 0;
      if (playerCount === 2) {
        bx = W / 2;
        by = p.index === 0 ? H * 0.24 : H * 0.76;
        brot = p.index === 0 ? Math.PI : 0;
      } else if (playerCount === 3) {
        const a = PIE3_START + (p.index + 0.5) * PIE3_STEP;
        const r = state.metrics.minDim * 0.34;
        bx = state.metrics.cx + Math.cos(a) * r;
        by = state.metrics.cy + Math.sin(a) * r;
        brot = p.index === 0 ? Math.PI : 0;
      } else {
        bx = (p.index === 0 || p.index === 2) ? W * 0.25 : W * 0.75;
        by = (p.index === 0 || p.index === 1) ? H * 0.25 : H * 0.75;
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

function drawHunter(ctx, state) {
  const { cx, cy, hunterRadius, hunterSafeRadius } = state.metrics;
  const h = state.hunter;
  const progress = state.elapsed / state.duration;

  // Safe ring around center hunter
  const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * (4 + progress * 6));
  ctx.save();
  ctx.fillStyle = `rgba(239, 68, 68, ${0.09 + 0.06 * pulse})`;
  ctx.beginPath();
  ctx.arc(cx, cy, hunterSafeRadius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(248, 113, 113, ${0.42 + 0.35 * progress})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(cx, cy, hunterSafeRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Telegraph aim line
  if (h.telegraphTimer > 0) {
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(h.targetAngle) * hunterRadius, cy + Math.sin(h.targetAngle) * hunterRadius);
    ctx.lineTo(cx + Math.cos(h.targetAngle) * (hunterSafeRadius * 1.45), cy + Math.sin(h.targetAngle) * (hunterSafeRadius * 1.45));
    ctx.stroke();
  }

  // Rotating hunter disc + aim nozzle
  ctx.translate(cx, cy);
  ctx.rotate(h.angle);

  // Muzzle cone
  ctx.fillStyle = h.muzzleFlash > 0 ? '#fef08a' : '#f97316';
  ctx.beginPath();
  ctx.moveTo(hunterRadius + 10, 0);
  ctx.lineTo(hunterRadius - 4, -7);
  ctx.lineTo(hunterRadius - 4, 7);
  ctx.closePath();
  ctx.fill();

  if (h.muzzleFlash > 0) {
    ctx.fillStyle = 'rgba(254, 240, 138, 0.75)';
    ctx.beginPath();
    ctx.arc(hunterRadius + 8, 0, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hunter body circle
  const grad = ctx.createRadialGradient(-4, -4, 4, 0, 0, hunterRadius);
  grad.addColorStop(0, '#991b1b');
  grad.addColorStop(1, '#450a0a');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, hunterRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Eagle icon upright-ish along aim
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = `${Math.round(hunterRadius * 1.15)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🦅', 0, 1);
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
      // Outer glow
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, rescueRadius + 3 + pulse * 4, 0, Math.PI * 2);
      ctx.stroke();

      // Remaining life arc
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

    // 3. Babies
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

    ctx.fillStyle = flash ? 'rgba(254, 240, 138, 0.45)' : 'rgba(18, 12, 34, 0.82)';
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
    // Motion tail
    const sp = Math.hypot(b.vx, b.vy) || 1;
    const tx = b.x - (b.vx / sp) * 14;
    const ty = b.y - (b.vy / sp) * 14;
    ctx.strokeStyle = 'rgba(251, 146, 60, 0.65)';
    ctx.lineWidth = b.r * 1.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    // Glowing core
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

export default function HunterArena({ game, onFinish }) {
  const { t } = useI18n();
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const stateRef = useRef(null);
  const finishedRef = useRef(false);
  const [timeLeft, setTimeLeft] = useState(60);

  const labelsRef = useRef({
    instantDrink: t('hunter.instantDrink'),
    out: t('hunter.eliminated'),
  });
  labelsRef.current = {
    instantDrink: t('hunter.instantDrink'),
    out: t('hunter.eliminated'),
  };

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return undefined;

    const W = Math.max(300, Math.min(500, Math.round(wrap.clientWidth || 366)));
    const availH = typeof window !== 'undefined' ? window.innerHeight - 150 : 540;
    const H = Math.max(400, Math.min(600, Math.round(Math.min(W * 1.34, availH))));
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
      W,
      H,
    });
    stateRef.current = state;

    let rafId = 0;
    let last = performance.now();
    let lastShownSec = 60;

    function frame(now) {
      const dt = (now - last) / 1000;
      last = now;
      stepGame(state, dt);

      const left = Math.max(0, Math.ceil(state.duration - state.elapsed));
      if (left !== lastShownSec) {
        lastShownSec = left;
        setTimeLeft(left);
      }

      drawZones(ctx, state);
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
  }, [game, onFinish]);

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
    <div className="hunter-stage" data-hunter-arena data-players={game.players.length} data-time={timeLeft}>
      <div className="hunter-bar">
        <span className="hunter-hint">👆 {t('hunter.dragHint')}</span>
        <span className={`hunter-timer ${timeLeft <= 15 ? 'hot' : ''}`} data-hunter-timer>⏱ {timeLeft}s</span>
        <button type="button" className="icon-btn" data-act="end-now" onClick={endEarly}>{t('hunter.endNow')}</button>
      </div>
      <div className="hunter-canvas-wrap" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="hunter-canvas"
          data-hunter-canvas
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>
    </div>
  );
}
