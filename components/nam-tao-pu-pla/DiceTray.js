'use client';
import { useEffect, useRef } from 'react';
import SymbolIcon from './SymbolIcon';
import { SYMBOLS } from '@/lib/nam-tao-pu-pla/engine';

// v19 🎲 True 3D dice in an open felt tray.
// Each die is a CSS 3D cube (preserve-3d) with 6 faces = the 6 Nam Tao Pu Pla symbols.
// A requestAnimationFrame physics loop drives tray position (x, y), bounce height (z), gravity,
// tray-wall bounces, die-to-die collisions, and continuous 3D angular velocity that decelerates
// with friction and is smoothly steered onto the exact target orientation of the fair result face.

// Face layout on the cube (opposites chosen for readability):
//   front: gourd | back: crab | right: fish | left: tiger | top: chicken | bottom: prawn
const FACE_OF = { gourd: 'front', crab: 'back', fish: 'right', tiger: 'left', chicken: 'top', prawn: 'bottom' };

// Cube rotation (rx, ry) that brings each face to the FRONT
// (camera looks down the +z axis, so the result face is the one facing the viewer)
// Fixed viewing tilt so settled dice read as real 3D cubes (result face in front + two side faces visible).
export const VIEW_RX = -24;
export const VIEW_RY = 30;

// Cube rotation (rx, ry) that brings each result face to the viewer THROUGH the viewing tilt.
const TOP_ROT = {
  gourd: [-180, -180],
  crab: [0, 180],
  fish: [-180, 90],
  tiger: [-180, -90],
  chicken: [-90, -180],
  prawn: [90, -180],
};

const D2R = Math.PI / 180;
const mod360 = (a) => ((a % 360) + 360) % 360;
const clampNum = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// Rotate vector by CSS transform rotateX(rx) rotateY(ry) rotateZ(rz) (applied right-to-left).
const NORMAL = { front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], top: [0, -1, 0], bottom: [0, 1, 0] };

function mul(A, B) { return A.map((r, i) => B[0].map((_, j) => r.reduce((acc, _, k) => acc + A[i][k] * B[k][j], 0))); }
const RX = (a) => { a *= D2R; return [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]]; };
const RY = (a) => { a *= D2R; return [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]]; };
const RZ = (a) => { a *= D2R; return [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]]; };
const mv = (M, [x, y, z]) => [M[0][0] * x + M[0][1] * y + M[0][2] * z, M[1][0] * x + M[1][1] * y + M[1][2] * z, M[2][0] * x + M[2][1] * y + M[2][2] * z];

// Face most toward the camera after the viewing tilt + cube rotation (CSS applies transforms right-to-left).
export function topFaceFor(rx, ry, rz) {
  const M = [RX(VIEW_RX), RY(VIEW_RY), RX(rx), RY(ry), RZ(rz)].reduce((acc, m) => mul(acc, m), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  let best = null, bestZ = -Infinity;
  for (const sym of SYMBOLS) {
    const v = mv(M, NORMAL[FACE_OF[sym]]);
    if (v[2] > bestZ) { bestZ = v[2]; best = sym; }
  }
  return best;
}

// Closest equivalent angle (mod 360) to `cur`.
function nearestAngle(cur, target) {
  const d = mod360(target - cur);
  return cur + (d > 180 ? d - 360 : d);
}

function makeDie(i, W, H, size) {
  return {
    i,
    x: W * (0.25 + 0.25 * i),
    y: H * 0.55,
    z: 0,
    vx: 0, vy: 0, vz: 0,
    rx: TOP_ROT.chicken[0], ry: TOP_ROT.chicken[1], rz: i * 17 - 17,
    wx: 0, wy: 0, wz: 0,
    size,
    target: null,
    settleAt: 0,
    settled: true,
    rest: 0,
  };
}

export default function DiceTray({ rollId = 0, dice = null, rolling = false, onSettled, highlight = null }) {
  const trayRef = useRef(null);
  const dieRefs = useRef([]);
  const shadowRefs = useRef([]);
  const sim = useRef(null);
  const raf = useRef(0);
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;

  useEffect(() => {
    const tray = trayRef.current;
    if (!tray) return undefined;
    const W = tray.clientWidth;
    const H = tray.clientHeight;
    const size = Math.round(Math.min(W / 4.3, H / 2.6, 74));
    if (!sim.current) {
      sim.current = { W, H, size, dice: [0, 1, 2].map((i) => makeDie(i, W, H, size)), active: false, done: true, t: 0 };
    } else {
      sim.current.W = W; sim.current.H = H; sim.current.size = size;
    }
    const S = sim.current;

    const paint = () => {
      S.dice.forEach((d, i) => {
        const el = dieRefs.current[i];
        const sh = shadowRefs.current[i];
        if (!el) return;
        const lift = Math.min(d.z, 70);
        el.style.width = `${d.size}px`;
        el.style.height = `${d.size}px`;
        el.style.setProperty('--s', `${d.size}px`);
        el.style.transform = `translate3d(${d.x - d.size / 2}px, ${d.y - d.size / 2 - lift * 0.38}px, 0)`;
        const cube = el.firstChild;
        if (cube) {
          const scale = 1 + lift / 420;
          cube.style.transform = `scale(${scale}) rotateX(${d.rx}deg) rotateY(${d.ry}deg) rotateZ(${d.rz}deg)`;
        }
        if (sh) {
          const k = Math.max(0, 1 - lift / 160);
          sh.style.width = `${d.size * (0.9 + 0.25 * (1 - k))}px`;
          sh.style.height = `${d.size * (0.32 + 0.1 * (1 - k))}px`;
          sh.style.opacity = String(0.18 + 0.42 * k);
          sh.style.filter = `blur(${2 + (1 - k) * 7}px)`;
          sh.style.transform = `translate3d(${d.x - d.size * 0.5}px, ${d.y + d.size * 0.36}px, 0)`;
        }
      });
    };

    if (rolling && dice && S.rollId !== rollId) {
      S.rollId = rollId;
      S.active = true;
      S.done = false;
      S.t = 0;
      S.allSettledAt = null;
      const r = () => Math.random();
      S.dice.forEach((d, i) => {
        d.size = size;
        // Launch from the near edge of the tray, tossed toward the middle with a lively arc
        d.x = W * (0.22 + 0.28 * i) + (r() - 0.5) * 14;
        d.y = H * 0.86;
        d.z = 30 + r() * 20;
        d.vx = (r() - 0.5) * W * 1.1;
        d.vy = -(H * (1.25 + r() * 0.5));
        d.vz = 200 + r() * 90;
        d.wx = (r() < 0.5 ? -1 : 1) * (620 + r() * 520);
        d.wy = (r() < 0.5 ? -1 : 1) * (560 + r() * 520);
        d.wz = (r() - 0.5) * 520;
        d.target = dice[i];
        d.settleAt = 0.5 + i * 0.15; // staggered settle ~1.4–1.9s total
        d.settled = false;
        d.rest = 0;
      });
      tray.setAttribute('data-tray-rolling', '1');
    } else if (!rolling && !S.active && dice) {
      // Static display of a finished roll (e.g. result phase re-render)
      S.dice.forEach((d, i) => {
        if (d.target !== dice[i] || !d.settled) {
          const [tx, ty] = TOP_ROT[dice[i]] || [0, 0];
          d.rx = tx; d.ry = ty; d.rz = nearestAngle(d.rz, 0);
          d.target = dice[i];
        }
        d.settled = true;
        d.z = 0;
      });
    }

    let last = performance.now();
    const G = 1500;

    const step = (dt) => {
      const half = size / 2;
      const wall = 12;
      const minX = wall + half, maxX = S.W - wall - half;
      const minY = wall + half, maxY = S.H - wall - half;
      S.t += dt;

      for (const d of S.dice) {
        if (d.settled) continue;
        // translation
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.vz -= G * dt;

        // floor bounce
        if (d.z <= 0) {
          d.z = 0;
          if (d.vz < 0) {
            d.vz = -d.vz * 0.46;
            if (d.vz < 55) d.vz = 0;
            // impact kicks spin a little and adds friction
            d.wx *= 0.86; d.wy *= 0.86; d.wz *= 0.8;
            d.vx *= 0.9; d.vy *= 0.9;
          }
        }
        // tray wall bounces
        if (d.x < minX) { d.x = minX; d.vx = Math.abs(d.vx) * 0.62; d.wz += d.vy * 0.25; d.wy += 120; }
        if (d.x > maxX) { d.x = maxX; d.vx = -Math.abs(d.vx) * 0.62; d.wz -= d.vy * 0.25; d.wy -= 120; }
        if (d.y < minY) { d.y = minY; d.vy = Math.abs(d.vy) * 0.62; d.wz += d.vx * 0.25; d.wx -= 120; }
        if (d.y > maxY) { d.y = maxY; d.vy = -Math.abs(d.vy) * 0.62; d.wz -= d.vx * 0.25; d.wx += 120; }

        // friction
        const onFloor = d.z <= 0.5;
        const f = Math.exp(-(onFloor ? 1.35 : 0.25) * dt);
        d.vx *= f; d.vy *= f;
        const spinDamp = Math.exp(-(S.t < d.settleAt ? 0.55 : 0.2) * dt);
        if (S.t < d.settleAt) {
          d.wx *= spinDamp; d.wy *= spinDamp; d.wz *= spinDamp;
        }

        // rotation integration
        d.rx += d.wx * dt;
        d.ry += d.wy * dt;
        d.rz += d.wz * dt;

        // Settle guidance: capture the live orientation + angular velocity when settling begins,
        // then ease onto the exact target orientation of the fair result face along a Hermite curve
        // (starts with the die's current spin, decelerates, rocks slightly, and lands cleanly — no snap).
        if (S.t >= d.settleAt) {
          if (!d.guide) {
            const [tx0, ty0] = TOP_ROT[d.target] || [0, 0];
            const T = 0.72;
            d.guide = {
              T,
              rx0: d.rx, ry0: d.ry, rz0: d.rz,
              tx: nearestAngle(d.rx, tx0), ty: nearestAngle(d.ry, ty0), tz: nearestAngle(d.rz, 0),
              // carry a little of the current spin into the curve, capped so it never overshoots wildly
              mx: clampNum(d.wx * T, -140, 140), my: clampNum(d.wy * T, -140, 140), mz: clampNum(d.wz * T, -90, 90),
            };
          }
          const g = d.guide;
          const u = Math.min(1, (S.t - d.settleAt) / g.T);
          const h10 = u * u * u - 2 * u * u + u;
          const h01 = -2 * u * u * u + 3 * u * u;
          d.rx = g.rx0 + h10 * g.mx + h01 * (g.tx - g.rx0);
          d.ry = g.ry0 + h10 * g.my + h01 * (g.ty - g.ry0);
          d.rz = g.rz0 + h10 * g.mz + h01 * (g.tz - g.rz0);
          // small decaying rock near the end
          if (u > 0.55 && u < 1) {
            const rock = Math.sin((u - 0.55) / 0.45 * Math.PI * 2) * (1 - u) * 7;
            d.rz += rock;
          }
          if (d.z <= 0.5) d.vz = 0;
          d.vx *= Math.exp(-4 * dt);
          d.vy *= Math.exp(-4 * dt);
          if (u >= 1 && d.z <= 0.5) {
            d.rx = g.tx; d.ry = g.ty; d.rz = g.tz;
            d.wx = d.wy = d.wz = 0;
            d.vx = d.vy = 0;
            d.settled = true;
          }
        }
      }

      // die-to-die separation / collision (only when at similar heights)
      for (let a = 0; a < 3; a++) {
        for (let b = a + 1; b < 3; b++) {
          const A = S.dice[a], B = S.dice[b];
          if (Math.abs(A.z - B.z) > size * 0.8) continue;
          const dx = B.x - A.x, dy = B.y - A.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const minD = size * 1.08;
          if (dist < minD) {
            const nx = dx / dist, ny = dy / dist;
            const overlap = (minD - dist) / 2;
            const aFixed = A.settled, bFixed = B.settled;
            if (!aFixed) { A.x -= nx * overlap * (bFixed ? 2 : 1); A.y -= ny * overlap * (bFixed ? 2 : 1); }
            if (!bFixed) { B.x += nx * overlap * (aFixed ? 2 : 1); B.y += ny * overlap * (aFixed ? 2 : 1); }
            const rel = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
            if (rel < 0) {
              const imp = -rel * 0.55;
              if (!aFixed) { A.vx -= nx * imp; A.vy -= ny * imp; A.wz += (Math.random() - 0.5) * 160; }
              if (!bFixed) { B.vx += nx * imp; B.vy += ny * imp; B.wz += (Math.random() - 0.5) * 160; }
            }
            for (const D of [A, B]) {
              D.x = Math.max(minX, Math.min(maxX, D.x));
              D.y = Math.max(minY, Math.min(maxY, D.y));
            }
          }
        }
      }

      if (S.active && !S.done && S.dice.every((d) => d.settled)) {
        S.done = true;
        S.active = false;
        tray.setAttribute('data-tray-rolling', '0');
        tray.setAttribute('data-tray-top', S.dice.map((d) => topFaceFor(d.rx, d.ry, d.rz)).join(','));
        tray.setAttribute('data-tray-settle-ms', String(Math.round(S.t * 1000)));
        onSettledRef.current?.();
      }
    };

    const loop = (now) => {
      const dt = Math.min(0.034, (now - last) / 1000);
      last = now;
      if (S.active) {
        step(dt);
        if (dt > 0.02) step(dt); // keep physics stable on slow frames
      }
      paint();
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [rollId, rolling, dice]);

  return (
    <div ref={trayRef} className="ntp-tray" data-dice-tray data-tray-rolling="0">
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
    </div>
  );
}
