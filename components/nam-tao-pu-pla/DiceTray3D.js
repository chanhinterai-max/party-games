'use client';
import { useEffect, useRef, useState } from 'react';
import SymbolIcon from './SymbolIcon';
import { SYMBOLS } from '@/lib/nam-tao-pu-pla/engine';
import {
  separateAll,
  createSim, stepSim, dragTray, beginShake, releaseShake, pairDistances, collisionDist, nearestAngle,
} from '@/lib/nam-tao-pu-pla/dicePhysics';
import { targetRotation, visibleFace } from '@/lib/nam-tao-pu-pla/cubeOrientation';

// v19.5 🎲 Finger-drag shake tray with real rigid-body dice physics.
// Face layout on the cube (opposites chosen for readability):
//   front: gourd | back: crab | right: fish | left: tiger | top: chicken | bottom: prawn
const FACE_OF = { gourd: 'front', crab: 'back', fish: 'right', tiger: 'left', chicken: 'top', prawn: 'bottom' };

// v19.5 fix: settled dice show the result face straight toward the camera, 100% upright (no viewing tilt).
const TOP_ROT = Object.fromEntries(SYMBOLS.map((sym) => { const [rx, ry, rz] = targetRotation(sym); return [sym, [rx, ry]]; }));

// armed: roller picked an icon and may drag the tray. rolling: result decided, dice coast & settle.
export default function DiceTray3D({ rollId = 0, dice = null, rolling = false, armed = false, onShakeRoll, onSettled, highlight = null, prompt = '', moreHint = '' }) {
  const trayRef = useRef(null);
  const dieRefs = useRef([]);
  const shadowRefs = useRef([]);
  const sim = useRef(null);
  const raf = useRef(0);
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;
  const onShakeRollRef = useRef(onShakeRoll);
  onShakeRollRef.current = onShakeRoll;
  const armedRef = useRef(armed);
  armedRef.current = armed;
  const diceRef = useRef(dice);
  diceRef.current = dice;
  const rollingRef = useRef(rolling);
  rollingRef.current = rolling;
  const ptr = useRef(null);
  const [hint, setHint] = useState('');
  const hintRef = useRef(setHint);

  useEffect(() => {
    const tray = trayRef.current;
    if (!tray) return undefined;
    const W = tray.clientWidth;
    const H = tray.clientHeight;
    if (!sim.current) sim.current = createSim(W, H);
    const S = sim.current;
    S.W = W; S.H = H;
    let last = performance.now();
    let reported = false;

    const paint = () => {
      // v19.7 final table bounce: tray pops up 10px and springs back over ~160ms
      let pop = 0;
      if (S.tableBounceT !== null && S.tableBounceT !== undefined) {
        const u = Math.min(1, S.tableBounceT / 160);
        pop = -10 * Math.sin(Math.PI * u) * (1 - 0.25 * u);
      }
      tray.style.transform = `translate3d(${S.trayX.toFixed(2)}px, ${(S.trayY + pop).toFixed(2)}px, 0) rotate(${(S.trayX * 0.12).toFixed(2)}deg)`;
      tray.setAttribute('data-tray-pop', pop.toFixed(2));
      let maxZ = 0, maxScale = 1;
      S.dice.forEach((d, i) => {
        const el = dieRefs.current[i];
        const sh = shadowRefs.current[i];
        if (!el) return;
        const lift = Math.min(d.z, 150);
        if (d.z > maxZ) maxZ = d.z;
        el.style.width = `${d.size}px`;
        el.style.height = `${d.size}px`;
        el.style.setProperty('--s', `${d.size}px`);
        el.style.transform = `translate3d(${d.x - d.size / 2}px, ${d.y - d.size / 2 - lift * 0.42}px, 0)`;
        el.setAttribute('data-die-z', d.z.toFixed(1));
        const cube = el.firstChild;
        if (cube) {
          // airborne dice grow toward the camera: ~1.35× at the apex of the final table bounce
          const scale = 1 + Math.min(0.35, lift / 400); // ≈1.35× at the apex
          if (scale > maxScale) maxScale = scale;
          el.setAttribute('data-die-scale', scale.toFixed(3));
          cube.style.transform = `scale(${scale}) rotateZ(${d.rz}deg) rotateX(${d.rx}deg) rotateY(${d.ry}deg)`;
        }
        if (sh) {
          const k = Math.max(0, 1 - lift / 170);
          // higher dice cast a wider, softer shadow
          sh.style.width = `${d.size * (0.9 + 0.55 * (1 - k))}px`;
          sh.style.height = `${d.size * (0.32 + 0.2 * (1 - k))}px`;
          sh.style.opacity = String(0.12 + 0.48 * k);
          sh.style.filter = `blur(${2 + (1 - k) * 9}px)`;
          sh.style.transform = `translate3d(${d.x - d.size * 0.5}px, ${d.y + d.size * 0.36}px, 0)`;
        }
      });
      const ds = pairDistances(S);
      tray.setAttribute('data-tray-min-pair', Math.min(...ds).toFixed(2));
      tray.setAttribute('data-tray-min-dist', collisionDist(S.size).toFixed(2));
      tray.setAttribute('data-tray-mode', S.mode);
      tray.setAttribute('data-tray-travel', S.travel.toFixed(1));
      tray.setAttribute('data-tray-max-z', maxZ.toFixed(1));
      tray.setAttribute('data-tray-max-scale', maxScale.toFixed(3));
      tray.setAttribute('data-tray-launches', String(S.launches || 0));
      tray.setAttribute('data-tray-size', String(S.size));
    };

    // v19.5: the tray flexes (result panel appears, rotation, viewport changes) — keep physics bounds in sync
    // and pull dice back inside so they are never clipped by the tray edge.
    const syncSize = () => {
      const w = tray.clientWidth, h = tray.clientHeight;
      if (!w || !h) return;
      if (w === S.W && h === S.H) return;
      S.W = w; S.H = h;
      const size = Math.round(Math.min(w / 4.3, h / 2.6, 74));
      S.size = size;
      const half = size / 2;
      for (const d of S.dice) {
        d.size = size;
        d.x = Math.max(12 + half, Math.min(w - 12 - half, d.x));
        d.y = Math.max(12 + half, Math.min(h - 12 - half, d.y));
      }
      // re-separate any dice the clamp pushed together (keeps >= 1.28 × size, inside the walls)
      separateAll(S, 12);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(tray);

    const loop = (now) => {
      const dt = Math.min(0.034, (now - last) / 1000);
      last = now;
      syncSize();
      const results = rollingRef.current ? diceRef.current : null;
      if (results && S.pendingRoll && S.mode !== 'coast' && S.mode !== 'done') {
        S.pendingRoll = false;
        if (S.mode !== 'shake') S.mode = 'coast';
        S.coastT = 0;
      }
      if (S.mode === 'shake' || S.mode === 'coast' || Math.abs(S.trayX) > 0.05 || Math.abs(S.trayY) > 0.05) {
        stepSim(S, dt, TOP_ROT, S.mode === 'coast' ? (diceRef.current || null) : null);
      }
      if (S.mode === 'done' && !reported) {
        reported = true;
        tray.setAttribute('data-tray-rolling', '0');
        tray.setAttribute('data-tray-top', S.dice.map((d) => visibleFace(d.rx, d.ry, d.rz).face).join(','));
        tray.setAttribute('data-tray-upright', S.dice.map((d) => (visibleFace(d.rx, d.ry, d.rz).upright ? '1' : '0')).join(','));
        tray.setAttribute('data-tray-settle-ms', String(Math.round(S.coastT * 1000)));
        onSettledRef.current?.();
      }
      if (S.mode !== 'done') reported = false;
      paint();
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf.current); ro?.disconnect(); };
  }, []);

  // Static display of a finished roll / reset for next pick
  useEffect(() => {
    const S = sim.current;
    if (!S) return;
    if (!rolling && dice && S.mode !== 'coast' && S.mode !== 'shake') {
      S.dice.forEach((d, i) => {
        if (d.target !== dice[i]) {
          const [tx, ty] = TOP_ROT[dice[i]] || [0, 0];
          d.rx = tx; d.ry = ty; d.rz = nearestAngle(d.rz, 0);
          d.target = dice[i];
        }
        d.settled = true;
        d.z = 0;
      });
      S.mode = 'idle';
    }
    if (!rolling && !dice && S.mode === 'done') S.mode = 'idle';
  }, [rolling, dice, rollId]);

  const local = (e) => ({ x: e.clientX, y: e.clientY, t: performance.now() });

  function onPointerDown(e) {
    const S = sim.current;
    if (!armedRef.current || !S || S.mode === 'coast') return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
    ptr.current = { ...local(e), id: e.pointerId };
    if (S.mode !== 'shake') beginShake(S);
    setHint('');
    trayRef.current?.setAttribute('data-tray-rolling', '1');
  }
  function onPointerMove(e) {
    const S = sim.current;
    const p = ptr.current;
    if (!p || !S || p.id !== e.pointerId) return;
    const n = local(e);
    dragTray(S, n.x - p.x, n.y - p.y, (n.t - p.t) / 1000);
    ptr.current = { ...n, id: e.pointerId };
  }
  function onPointerUp(e) {
    const S = sim.current;
    const p = ptr.current;
    if (!p || !S || (e && p.id !== e.pointerId)) return;
    ptr.current = null;
    if (releaseShake(S)) {
      S.pendingRoll = true;
      setHint('');
      onShakeRollRef.current?.();
    } else {
      setHint('more');
    }
  }

  const showPrompt = armed && !rolling;
  return (
    <div
      ref={trayRef}
      className={`ntp-tray ntp-tray-drag ${armed ? 'armed' : ''}`}
      data-dice-tray
      data-tray-rolling="0"
      data-tray-armed={armed ? '1' : '0'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div className="ntp-tray-felt" aria-hidden="true" />
      {[0, 1, 2].map((i) => (
        <div key={`s${i}`} ref={(el) => { shadowRefs.current[i] = el; }} className="ntp-die-shadow" aria-hidden="true" />
      ))}
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          ref={(el) => { dieRefs.current[i] = el; }}
          className={`ntp-die3d ${highlight && dice && dice[i] === highlight ? 'hit' : ''}`}
          data-die3d={i}
          data-die-face={dice?.[i] || ''}
        >
          <div className="ntp-cube">
            {SYMBOLS.map((sym) => (
              <div key={sym} className={`ntp-face f-${FACE_OF[sym]}`} data-face={sym}>
                <SymbolIcon symbol={sym} size={44} />
              </div>
            ))}
          </div>
        </div>
      ))}
      {showPrompt && (
        <div className={`ntp-tray-prompt ${hint === 'more' ? 'more' : ''}`} data-tray-prompt={hint === 'more' ? 'more' : 'drag'} aria-live="polite">
          👆 {hint === 'more' ? moreHint : prompt}
        </div>
      )}
    </div>
  );
}
