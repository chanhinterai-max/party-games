'use client';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useI18n } from '@/components/i18n/LanguageProvider';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import { qrSvgPath } from '@/lib/qrcode';
import { tOne } from '@/lib/i18n/index.js';
import { romanizeThai } from '@/lib/i18n/thai-pronounce.js';
import { ringScale, zoneFrac, geometry, blinkPeriod, beltLaps } from '@/workers/farmers-dinner/sim.js';

// Hunter's Ree Ree Khao San: live room, lobby circle, and server-driven movement after Start.
const WORKER = process.env.NEXT_PUBLIC_FD_WORKER || 'https://farmers-dinner.party-animal-chan.workers.dev';
const WS_BASE = WORKER.replace(/^http/, 'ws');
const DEVICE_KEY = 'partygames.fd.device.v1';
const PATH = '/play/hunters-ree-ree';

function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, '');
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'mem-' + Math.random().toString(36).slice(2, 12);
  }
}

function Qr({ url }) {
  const qr = useMemo(() => { try { return qrSvgPath(url, 4); } catch { return null; } }, [url]);
  if (!qr) return null;
  return (
    <svg className="fd-qr" viewBox={'0 0 ' + qr.dim + ' ' + qr.dim} shapeRendering="crispEdges" role="img" aria-label={url} data-fd-qr={url}>
      <rect width={qr.dim} height={qr.dim} fill="#ffffff" />
      <path d={qr.d} fill="#000000" />
    </svg>
  );
}

function AnimalLabel({ p, langs, n, onThai }) {
  const names = langs.map((l) => tOne('fd.animal.' + p.animal, l)).filter(Boolean);
  const primary = names[0] || p.animal;
  const second = names[1] && names[1] !== primary ? names[1] : '';
  const thai = langs.includes('th') ? tOne('fd.animal.' + p.animal, 'th') : '';
  const size = n >= 10 ? ' tiny' : n >= 7 ? ' small' : '';
  return (
    <button type="button" className={'fd-label' + size} data-fd-label={p.animal}
      onClick={(e) => { e.stopPropagation(); if (thai) onThai(thai); }}
      onPointerDown={(e) => e.stopPropagation()}>
      <span className="fd-label-main">{primary}</span>
      {second && !(n >= 13 && !p.you) ? <span className="fd-label-sub">{second}</span> : null}
      {p.name ? <span className="fd-label-player">{p.name}</span> : null}
    </button>
  );
}

function PronPopup({ thai, onClose, t }) {
  if (!thai || typeof document === 'undefined') return null;
  return createPortal(
    <div className="thai-pron-overlay" data-thai-pron-overlay onClick={onClose}>
      <div className="thai-pron-card" role="dialog" aria-modal="true" aria-label={t('pron.title')} data-thai-pron-card onClick={(e) => e.stopPropagation()}>
        <div className="thai-pron-head">
          <span className="thai-pron-title">{t('pron.title')}</span>
          <button type="button" className="thai-pron-close" data-thai-pron-close aria-label={t('pron.close')} onClick={onClose}>✕</button>
        </div>
        <div className="thai-pron-thai" lang="th" data-thai-pron-thai>{thai}</div>
        <div className="thai-pron-roman" data-thai-pron-roman>{romanizeThai(thai)}</div>
      </div>
    </div>,
    document.body,
  );
}

function Farmer({ act, peek, cd }) {
  const phase = cd > 0 ? 'count' : (act && act !== 'run' ? act : (peek ? 'peek' : 'sleep'));
  return (
    <div className={'fd-farmer fd-farmer-' + phase} data-fd-farmer={phase} aria-hidden="true">
      {(phase === 'sleep' || phase === 'count') && <span className="fd-zzz">z z z</span>}
      <span className="fd-farmer-face" data-fd-hunter>
        <svg className="fd-hunter-art" viewBox="0 0 120 100" aria-hidden="true">
          <path d="M20 18 Q-2 52 20 84" fill="none" stroke="#d97706" strokeWidth="5" strokeLinecap="round" />
          <path d="M20 18 L20 84" fill="none" stroke="#f5f5dc" strokeWidth="1.8" />
          <path d="M91 83 L99 55" stroke="#d97706" strokeWidth="5" strokeLinecap="round" />
          <ellipse cx="103" cy="39" rx="13" ry="17" fill="rgba(255,255,255,.12)" stroke="#e5e7cb" strokeWidth="3" />
          <path d="M94 30 L111 49 M91 40 L108 53 M98 23 L115 40 M111 29 L94 49 M115 40 L98 54" fill="none" stroke="#f8fafc" strokeWidth="1.3" />
          <path d="M35 96 Q36 68 56 65 Q78 68 82 96 Z" fill="#4d7c0f" stroke="#1a2e05" strokeWidth="2.5" />
          <path d="M40 74 L22 60 M77 74 L93 66" fill="none" stroke="#65a30d" strokeWidth="10" strokeLinecap="round" />
          <path d="M43 72 L72 95" stroke="#92400e" strokeWidth="5" />
          <circle cx="35" cy="47" r="4" fill="#e8b184" /><circle cx="77" cy="47" r="4" fill="#e8b184" />
          <ellipse cx="56" cy="47" rx="21" ry="23" fill="#f2c28f" stroke="#754b2c" strokeWidth="2" />
          <path d="M36 51 Q39 73 56 73 Q73 73 77 51 Q69 61 63 58 Q56 55 49 58 Q42 60 36 51Z" fill="#783f22" />
          <g className="fd-hunter-eyes"><ellipse cx="48" cy="45" rx="2.7" ry="3.5" fill="#1c1917"/><ellipse cx="64" cy="45" rx="2.7" ry="3.5" fill="#1c1917"/></g>
          <path className="fd-hunter-closed" d="M44 46 Q48 49 52 46 M60 46 Q64 49 68 46" fill="none" stroke="#1c1917" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M35 32 Q36 8 56 9 Q76 8 78 32 Z" fill="#857044" stroke="#3f3218" strokeWidth="2.5" />
          <path d="M35 27 Q56 32 78 27 L78 34 Q56 39 35 34Z" fill="#365314" />
          <path d="M74 27 Q81 8 94 9 Q91 24 77 33Z" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.5" />
          <path d="M25 34 Q56 41 87 32 Q94 39 80 42 Q54 47 27 40 Q21 38 25 34Z" fill="#a18a55" stroke="#3f3218" strokeWidth="2" />
        </svg>
      </span>
      {phase === 'peek' && <span className="fd-angry">👀</span>}
      {(phase === 'wake' || phase === 'ready' || phase === 'throw' || phase === 'reveal') && <span className="fd-angry">💢</span>}
      {phase === 'ready' && <span className="fd-net-ready" data-fd-net="ready">🕸️</span>}
    </div>
  );
}

function arcPath(r, frac) {
  const a0 = -Math.PI / 2 - frac * Math.PI;
  const a1 = -Math.PI / 2 + frac * Math.PI;
  const x0 = 50 + r * Math.cos(a0), y0 = 50 + r * Math.sin(a0);
  const x1 = 50 + r * Math.cos(a1), y1 = 50 + r * Math.sin(a1);
  const large = frac > 0.5 ? 1 : 0;
  return { a0, a1, d: 'M ' + x0 + ' ' + y0 + ' A ' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x1 + ' ' + y1 };
}

function sectorPath(r, frac) {
  const { a0, a1 } = arcPath(r, frac);
  const x0 = 50 + r * Math.cos(a0), y0 = 50 + r * Math.sin(a0);
  const x1 = 50 + r * Math.cos(a1), y1 = 50 + r * Math.sin(a1);
  const large = frac > 0.5 ? 1 : 0;
  return 'M 50 50 L ' + x0 + ' ' + y0 + ' A ' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x1 + ' ' + y1 + ' Z';
}

// The capture segment is painted on the one track circle and blinks red.
function ZoneArc({ n, wake, alert, snap }) {
  const frac = snap?.zone ?? zoneFrac(Math.max(4, n || 4));
  const icon = (snap?.geo || geometry(n))[0];
  const { d, a0, a1 } = arcPath(40, frac);
  const period = blinkPeriod(alert);
  const inner = Math.max(0, 40 - icon * 50), outer = 40 + icon * 50;
  const boundary = [a0, a1].map((a) => 'M ' + (50 + inner * Math.cos(a)) + ' ' + (50 + inner * Math.sin(a)) + ' L ' + (50 + outer * Math.cos(a)) + ' ' + (50 + outer * Math.sin(a))).join(' ');
  // Band is as wide as the icons, with exact radial (butt) ends.
  return (
    <svg className={'fd-zone' + (wake ? ' wake' : '')} viewBox="0 0 100 100" data-fd-zone={String(frac)} data-fd-blink={period.toFixed(3)}
      style={{ '--fd-blink': period + 's' }} aria-hidden="true">
      <path className="fd-zone-glow" d={d} style={{ strokeWidth: icon * 100, strokeLinecap: 'butt' }} />
      <path className="fd-zone-edge" d={boundary} />
    </svg>
  );
}

// A mesh net shaped as the capture sector. It flies out from the hunter and lands over the whole segment.
function netPoint(u, r = 40) {
  const a = -Math.PI / 2 + u * Math.PI * 2;
  return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
}
function netArc(from, to, r = 40) {
  const [x0, y0] = netPoint(from, r), [x1, y1] = netPoint(to, r);
  return 'M ' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' A ' + r.toFixed(2) + ' ' + r.toFixed(2) + ' 0 ' +
    (Math.abs(to - from) > 0.5 ? 1 : 0) + ' ' + (to > from ? 1 : 0) + ' ' + x1.toFixed(2) + ' ' + y1.toFixed(2);
}

// A mesh net shaped as the capture sector. It flies out from the hunter and lands over the whole segment.
function CatchNet({ n, act, snap }) {
  if (act !== 'throw' && act !== 'reveal') return null;
  const frac = snap?.zone ?? zoneFrac(Math.max(4, n || 4));
  const caught = snap?.pending || snap?.result?.caught || [];
  if (snap?.result?.guaranteed || snap?.stretch) {
    const icon = (snap.geo || geometry(n))[0];
    const targets = (snap.a || []).filter((row) => caught.includes(row[0]));
    const halfBand = Math.max(3, Math.min(8, icon * 22));
    return (
      <svg className="fd-catchnet fd-catchnet-stretch" viewBox="0 0 100 100" data-fd-catchnet={frac.toFixed(3)}
        data-fd-net-stretch={targets.map((row) => row[0]).join(',')} aria-hidden="true">
        <defs>
          <pattern id="fdReachMesh" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0H4M0 0V4" fill="none" stroke="#fff7cc" strokeWidth="0.85" />
          </pattern>
        </defs>
        <g className="fd-catchnet-fly">
          <path d={netArc(-frac / 2, frac / 2)} fill="none" stroke="#fff7cc" strokeWidth={halfBand * 2} opacity=".35" />
          <path d={sectorPath(50, frac)} fill="url(#fdReachMesh)" stroke="#fde68a" strokeWidth=".8" opacity=".65" />
        </g>
        {targets.map((row) => {
          const pos = row[1] > 0.5 ? row[1] - 1 : row[1];
          const from = pos < 0 ? -frac / 2 : frac / 2;
          const to = pos;
          const [ax, ay] = netPoint(from);
          const [tx, ty] = netPoint(to);
          const r = Math.max(4, icon * 50 + 1.5);
          const count = Math.max(2, Math.ceil(Math.abs(to - from) * 60));
          let rungs = '';
          for (let i = 0; i < count; i++) {
            const u0 = from + (to - from) * i / count;
            const u1 = from + (to - from) * (i + 1) / count;
            const p0 = netPoint(u0, 40 - halfBand), p1 = netPoint(u1, 40 + halfBand);
            const p2 = netPoint(u0, 40 + halfBand), p3 = netPoint(u1, 40 - halfBand);
            rungs += ' M ' + p0.join(' ') + ' L ' + p1.join(' ') + ' M ' + p2.join(' ') + ' L ' + p3.join(' ');
          }
          return (
            <g key={row[0]} data-fd-net-target={row[0]}>
              <path className="fd-net-reach" pathLength="1" d={netArc(from, to)} fill="none" stroke="rgba(20,20,20,.65)" strokeWidth={halfBand * 2 + 2} strokeLinecap="round" />
              <path className="fd-net-reach" pathLength="1" d={netArc(from, to)} fill="none" stroke="rgba(253,224,21,.48)" strokeWidth={halfBand * 2} strokeLinecap="round" />
              <path className="fd-net-reach" pathLength="1" d={netArc(from, to, 40 - halfBand)} fill="none" stroke="#fff4b8" strokeWidth="1.4" strokeLinecap="round" />
              <path className="fd-net-reach" pathLength="1" d={netArc(from, to, 40 + halfBand)} fill="none" stroke="#fff4b8" strokeWidth="1.4" strokeLinecap="round" />
              <path className="fd-net-reach-rungs" d={rungs.trim()} fill="none" stroke="#fff4b8" strokeWidth=".85" />
              <circle cx={ax} cy={ay} r="2.1" fill="#fde047" stroke="#78350f" strokeWidth=".8" />
              <g className="fd-net-reach-target">
                <circle cx={tx} cy={ty} r={r} fill="url(#fdReachMesh)" stroke="#fde047" strokeWidth="1.8" />
              </g>
            </g>
          );
        })}
      </svg>
    );
  }
  const d = sectorPath(50, frac);
  return (
    <svg className="fd-catchnet" viewBox="0 0 100 100" data-fd-catchnet={frac.toFixed(3)} aria-hidden="true">
      <defs>
        <pattern id="fdMesh" width="5" height="5" patternUnits="userSpaceOnUse">
          <path d="M0 0 L5 5 M5 0 L0 5" stroke="#f8fafc" strokeWidth="0.7" />
        </pattern>
        <clipPath id="fdNetClip"><path d={d} /></clipPath>
      </defs>
      <g className="fd-catchnet-fly">
        <path d={d} fill="rgba(248,250,252,.22)" stroke="#f8fafc" strokeWidth="1.4" />
        <rect x="0" y="0" width="100" height="100" fill="url(#fdMesh)" clipPath="url(#fdNetClip)" />
      </g>
    </svg>
  );
}

// Small rings put labels outside; crowded rings put them inside, alternating depth on the fullest rings.
function placeLabel(el, u, count, index, ringWidth = 0) {
  if (!el) return;
  const label = el.querySelector('.fd-label');
  if (!label) return;
  const a = -Math.PI / 2 + u * Math.PI * 2;
  // Stage 8: crowded rings alternate labels outward and inward so neighbours never share a side.
  const alternate = count >= 10;
  const outward = !alternate || index % 2 === 0;
  // Keep the fullest rings' top labels away from the capture banner.
  const flipTop = count >= 13 && outward && Math.sin(a) < -0.8;
  const side = outward && !flipTop ? 1 : -1;
  const vx = Math.cos(a) * side;
  const vy = Math.sin(a) * side;
  let w = Number(label.dataset.w), h = Number(label.dataset.h);
  if (!w || !h) { w = label.offsetWidth; h = label.offsetHeight; label.dataset.w = w; label.dataset.h = h; }
  const icon = el.offsetWidth || 40;
  let d = icon / 2 + 3 + Math.abs(vx) * w / 2 + Math.abs(vy) * h / 2;
  if (alternate && !outward && count >= 13) d += 6;
  let ly = vy * d;
  if (el.dataset.fdYou) {
    // Keep the bouncing arrow directly above your animal; put your name below the animal if they would overlap.
    const marker = el.querySelector('.fd-you');
    if (marker) {
      let mw = Number(marker.dataset.w), mh = Number(marker.dataset.h);
      if (!mw || !mh) { mw = marker.offsetWidth; mh = marker.offsetHeight; marker.dataset.w = String(mw); marker.dataset.h = String(mh); }
      const lx = vx * d;
      const markerBottom = -icon / 2 - 7;
      const markerTop = markerBottom - mh - 5;
      if (Math.sin(a) < -0.6 || (Math.abs(lx) < (w + mw) / 2 + 2 && ly + h / 2 > markerTop && ly - h / 2 < markerBottom + 2)) {
        ly = icon / 2 + 7 + h / 2;
      }
    }
  }
  let lx = vx * d;
  if (el.dataset.fdYou && vy < 0 && ly > 0) {
    lx = 0;
    if (count < 13) {
      // On small rings, keep your name outside the centre so it does not cover the hunter.
      const dir = Math.cos(a) < 0 ? -1 : 1;
      lx = dir * (icon / 2 + 8 + w / 2);
      ly = -icon * 0.15;
    }
  }
  // Side labels stay on the screen, including long bilingual names.
  const W = ringWidth || (el.parentElement ? el.parentElement.clientWidth : 0);
  if (W > 0) {
    const cx = W * 0.4 * Math.cos(a);
    const limit = window.innerWidth / 2 - w / 2 - 4;
    if (Math.abs(cx + lx) > limit) {
      if (el.dataset.fdYou) {
        lx = 0;
        ly = icon / 2 + 7 + h / 2;
      } else {
        // Put the name above or below the animal, towards the vertical middle when possible.
        lx = -Math.cos(a) * icon * 0.15;
        const down = Math.sin(a) < 0;
        ly = (down ? 1 : -1) * (icon / 2 + 3 + h / 2);
      }
      lx = Math.max(-limit - cx, Math.min(limit - cx, lx));
    }
  }
  label.style.transform = 'translate(-50%, -50%) translate(' + lx.toFixed(1) + 'px, ' + ly.toFixed(1) + 'px)';
  labelLayouts.set(el, { el, label, a, u, w, h, icon, lx, ly, you: !!el.dataset.fdYou });
}

const labelLayouts = new WeakMap();
const labelChoices = new WeakMap();

// Resolve labels together when animals bunch up. Uses stored geometry, with no layout reads.
function resolveLabels(root, W) {
  if (!root || !W) return;
  const items = [];
  for (const el of root.querySelectorAll('.fd-animal')) {
    const it = labelLayouts.get(el);
    if (it) {
      it.cx = W * 0.4 * Math.cos(it.a);
      it.cy = W * 0.4 * Math.sin(it.a);
      items.push(it);
    }
  }
  const overlap = (x, y, w, h, X, Y, W2, H2) => {
    const dx = (w + W2) / 2 + 1 - Math.abs(x - X);
    const dy = (h + H2) / 2 + 1 - Math.abs(y - Y);
    return dx > 0 && dy > 0 ? dx * dy : 0;
  };
  const fixed = [];
  for (const it of items) {
    if (it.you) {
      const marker = it.el.querySelector('.fd-you');
      const mw = Number(marker?.dataset.w) || 28, mh = Number(marker?.dataset.h) || 32;
      const baseY = -it.icon / 2 - 9 - mh / 2;
      const options = [
        [0, baseY],
        [Math.cos(it.a) * (it.icon / 2 + 8 + Math.abs(Math.cos(it.a)) * mw / 2), Math.sin(it.a) * (it.icon / 2 + 8 + Math.abs(Math.sin(it.a)) * mh / 2)],
        [-it.icon / 2 - 8 - mw / 2, 0],
        [it.icon / 2 + 8 + mw / 2, 0],
        [0, it.icon / 2 + 9 + mh / 2],
      ];
      let best = options[0], bestScore = Infinity;
      options.forEach(([lx, ly], k) => {
        let score = k === 0 ? 0 : 5 + k;
        const x = it.cx + lx, y = it.cy + ly;
        if (Math.abs(x) + mw / 2 > window.innerWidth / 2 - 3) score += 1000;
        if (y - mh / 2 < -W * 0.4 - it.icon / 2 - 48) score += 150;
        for (const other of items) {
          if (other === it) continue;
          const dx = Math.max(Math.abs(x - other.cx) - mw / 2, 0);
          const dy = Math.max(Math.abs(y - other.cy) - mh / 2, 0);
          const penetration = other.icon / 2 - Math.hypot(dx, dy);
          if (penetration > 0) score += 80 + penetration * 20;
        }
        if (score < bestScore) { bestScore = score; best = [lx, ly]; }
      });
      if (marker) marker.style.translate = best[0].toFixed(1) + 'px ' + (best[1] - baseY).toFixed(1) + 'px';
      fixed.push({ x: it.cx + best[0], y: it.cy + best[1], w: mw, h: mh + 5 });
    }
  }
  const hunterSize = Math.min(82, W * 0.25);
  fixed.push({ x: 0, y: 0, w: hunterSize, h: hunterSize * 0.8 });
  items.sort((a, b) => Number(b.you) - Number(a.you));
  for (const it of items) {
    const candidates = [[it.lx, it.ly]];
    const angles = [it.a, it.a + Math.PI, Math.PI / 2, -Math.PI / 2, 0, Math.PI,
      it.a + Math.PI / 4, it.a - Math.PI / 4, it.a + 3 * Math.PI / 4, it.a - 3 * Math.PI / 4];
    for (const extra of [0, 14, 28]) {
      for (const ang of angles) {
        const vx = Math.cos(ang), vy = Math.sin(ang);
        const d = it.icon / 2 + 5 + Math.abs(vx) * it.w / 2 + Math.abs(vy) * it.h / 2 + extra;
        candidates.push([vx * d, vy * d]);
      }
    }
    const previous = labelChoices.get(it.el);
    let best = 0, bestScore = Infinity;
    candidates.forEach(([lx, ly], k) => {
      const x = it.cx + lx, y = it.cy + ly;
      let score = k === 0 ? 0 : 4 + Math.hypot(lx - it.lx, ly - it.ly) * 0.12;
      if (previous && k === previous) score -= 3;
      // Prefer not to extend farther above the top of the ring, where the capture banner is.
      if (y - it.h / 2 < -W * 0.4 - it.icon / 2 - 22) score += 35;
      if (Math.abs(x) + it.w / 2 > window.innerWidth / 2 - 3) score += 1000;
      for (const other of items) {
        const dx = Math.max(Math.abs(x - other.cx) - it.w / 2, 0);
        const dy = Math.max(Math.abs(y - other.cy) - it.h / 2, 0);
        const penetration = other.icon / 2 + 1 - Math.hypot(dx, dy);
        if (penetration > 0) score += 80 + penetration * 20;
      }
      for (const f of fixed) {
        const area = overlap(x, y, it.w, it.h, f.x, f.y, f.w, f.h);
        if (area) score += 80 + area;
      }
      if (score < bestScore) { bestScore = score; best = k; }
    });
    labelChoices.set(it.el, best);
    const [lx, ly] = candidates[best];
    it.label.style.transform = 'translate(-50%, -50%) translate(' + lx.toFixed(1) + 'px, ' + ly.toFixed(1) + 'px)';
    fixed.push({ x: it.cx + lx, y: it.cy + ly, w: it.w, h: it.h });
  }
}

function Circle({ room, t, langs, play, nodesRef, onThai, peek, wake }) {
  const n = room.players.length;
  const locked = (play && room.snap?.n) ? room.snap.n : n;
  const scale = ringScale(locked);
  const geo = (play && room.snap?.geo) ? room.snap.geo : geometry(locked);
  const icon = geo[0];
  const circleRef = useRef(null);
  useLayoutEffect(() => {
    const root = circleRef.current;
    if (!root) return;
    room.players.forEach((p, i) => {
      const el = root.querySelector('[data-fd-seat="' + p.seat + '"]');
      if (!el) return;
      const saved = play ? el.dataset.fdPos : undefined;
      placeLabel(el, saved !== undefined ? Number(saved) : i / Math.max(1, n), n, i, root.clientWidth);
    });
    resolveLabels(root, root.clientWidth);
  });
  return (
    <div className="fd-circle-wrap">
      <div ref={circleRef} className={'fd-circle' + (n >= 10 ? ' crowded' : '')} data-fd-circle={n} data-fd-scale={scale.toFixed(2)}
        style={{ '--fd-scale': scale, '--fd-icon': 'calc(' + (icon * 100) + ' * 1cqw)',
          '--fd-hunter': 'calc(' + ((0.8 - icon) * 78) + ' * 1cqw)', '--fd-belt-dur': (1 / beltLaps(locked)).toFixed(2) + 's' }} data-fd-belt={beltLaps(locked)}>
        <div className="fd-track" aria-hidden="true" />
        <svg className="fd-belt" viewBox="0 0 100 100" data-fd-belt-stripes aria-hidden="true">
          <circle className="fd-belt-base" cx="50" cy="50" r="40" />
          <circle className="fd-belt-stripes" cx="50" cy="50" r="40" />
          <circle className="fd-belt-rail" cx="50" cy="50" r="42.6" />
          <circle className="fd-belt-rail" cx="50" cy="50" r="37.4" />
        </svg>
        <ZoneArc n={locked || n} wake={wake} alert={room.snap?.alert || 0} snap={play ? room.snap : null} />
        <Farmer act={room.snap?.act} peek={peek} cd={room.snap?.cd || 0} />
        <CatchNet n={locked || n} act={room.snap?.act} snap={room.snap} />
        <div className="fd-bursts" data-fd-bursts />
        {play && (room.snap?.cd || 0) > 0 && (
          <div className="fd-countgo" data-fd-countgo>{room.snap.cd > 2.4 ? '3' : room.snap.cd > 1.6 ? '2' : room.snap.cd > 0.8 ? '1' : t('fd.go')}</div>
        )}
        {room.players.map((p, i) => {
          const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n);
          const x = 50 + 40 * Math.cos(a);
          const y = 50 + 40 * Math.sin(a);
          return (
            <div key={p.seat} ref={(el) => { if (nodesRef) nodesRef.current[p.seat] = el; }}
              className={'fd-animal' + (p.you ? ' me' : '') + (p.online ? '' : ' off')}
              style={play ? undefined : { left: x + '%', top: y + '%' }} data-fd-animal={p.animal} data-fd-seat={p.seat}
              data-fd-you={p.you ? '1' : undefined} data-fd-name={p.name || undefined}>
              <span className="fd-trail" aria-hidden="true" />
              <span className="fd-emoji">{p.emoji}</span>
              {p.you ? <><span className="fd-me-halo" aria-hidden="true" /><span className="fd-me-ring" aria-hidden="true" /></> : null}
              {p.you ? <span className="fd-you" data-fd-you-marker aria-hidden="true"><span className="fd-you-arrow">▼</span><span className="fd-you-text">{tOne('fd.you', langs[0])}</span></span> : null}
              <span className="fd-warn" aria-hidden="true">!</span>
              {p.host ? <span className="fd-host" aria-hidden="true">👑</span> : null}
              {p.bot ? <span className="fd-bot" data-fd-bot role="img" aria-label={t('fd.bot')}>🤖</span> : null}
              <AnimalLabel p={p} langs={langs} n={n} onThai={onThai} />
            </div>
          );
        })}
      </div>
      {!play && <div className="fd-count" data-fd-count={room.count}>{t('fd.players', { n: room.count, max: room.max })}</div>}
    </div>
  );
}


const NO_SELECT = {
  WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none',
  WebkitTapHighlightColor: 'transparent', touchAction: 'none',
};
const NO_SELECT_CONTROL = { ...NO_SELECT, WebkitUserDrag: 'none' };
const NO_SELECT_CHILD = { ...NO_SELECT, pointerEvents: 'none' };

const RULES_KEY = 'partygames.fd.rules.v1';
const RULE_LINES = [
  ['🛞', 'fd.rule.speed'],
  ['⚡', 'fd.rule.stamina'],
  ['💥', 'fd.rule.bump'],
  ['📈', 'fd.rule.alert'],
  ['🔴', 'fd.rule.zone'],
  ['🕸️', 'fd.rule.net'],
  ['🍺', 'fd.rule.drink'],
];

function RulesSheet({ langs, t, first, onClose }) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="fd-rules-overlay" data-fd-rules onClick={onClose}>
      <div className="fd-rules-card" role="dialog" aria-modal="true" aria-label={t('fd.rules')} onClick={(e) => e.stopPropagation()}>
        <div className="fd-rules-head">
          <b>📖 {langs.map((l, i) => <span key={l} className={i ? 'fd-rules-sub' : 'fd-rules-main'}>{tOne('fd.rules', l)}</span>)}</b>
          <button type="button" className="fd-rules-x" data-fd-rules-close aria-label={t('pron.close')} onClick={onClose}>✕</button>
        </div>
        <ul className="fd-rules-list">
          {RULE_LINES.map(([icon, key]) => (
            <li key={key}>
              <span className="fd-rules-icon" aria-hidden="true">{icon}</span>
              <span className="fd-rules-text">
                {langs.map((l, i) => <span key={l} className={i ? 'fd-rules-sub' : 'fd-rules-main'}>{tOne(key, l)}</span>)}
              </span>
              {langs.includes('th') ? <ThaiPronounceButton text={tOne(key, 'th')} /> : null}
            </li>
          ))}
        </ul>
        <button type="button" className="btn btn-primary" data-fd-rules-got onClick={onClose}>{first ? t('fd.gotIt') : t('fd.close')}</button>
      </div>
    </div>,
    document.body,
  );
}

function FarmersDinner() {
  const { t, langs } = useI18n();
  const params = useSearchParams();
  const codeParam = (params.get('room') || '').trim().toUpperCase();
  const [device, setDevice] = useState('');
  const [mode, setMode] = useState('quick');
  const [hostName, setHostName] = useState('');
  const [joinName, setJoinName] = useState('');
  const [info, setInfo] = useState(null);
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(false);
  const [origin, setOrigin] = useState('');
  const [stamina, setStamina] = useState(100);
  const [alert, setAlert] = useState(0);
  const [pron, setPron] = useState('');
  const [rules, setRules] = useState(null);
  const [snap, setSnap] = useState(null);
  const vibrated = useRef(0);
  const wsRef = useRef(null);
  const wantJoin = useRef(null);
  const closedByUs = useRef(false);
  const snaps = useRef([]);
  const snapSig = useRef('');
  const ringPx = useRef({ w: 0, el: null });
  const nodesRef = useRef({});
  const bumps = useRef({});
  const held = useRef(null);
  const roomRef = useRef(null);
  roomRef.current = room;

  useEffect(() => { setDevice(deviceId()); setOrigin(window.location.origin); }, []);
  useEffect(() => {
    try {
      if (!localStorage.getItem(RULES_KEY)) setRules('first');
    } catch {}
  }, []);
  const closeRules = () => {
    try { localStorage.setItem(RULES_KEY, '1'); } catch {}
    setRules(null);
  };

  const errText = (e) => t('fd.err.' + e) === 'fd.err.' + e ? t('fd.err.generic') : t('fd.err.' + e);

  const pushSnap = (snap) => {
    if (!snap) return;
    snaps.current = [...snaps.current.slice(-4), { at: performance.now(), snap }];
  };

  useEffect(() => {
    if (!codeParam || !device) return undefined;
    let stop = false;
    fetch(WORKER + '/rooms/' + encodeURIComponent(codeParam))
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!stop) setInfo(r.ok ? d : { error: d.error || 'not_found' }); })
      .catch(() => { if (!stop) setInfo({ error: 'offline' }); });
    return () => { stop = true; };
  }, [codeParam, device]);

  const connect = useCallback((code, join) => {
    if (!device) return;
    closedByUs.current = false;
    wantJoin.current = join;
    const open = () => {
      const ws = new WebSocket(WS_BASE + '/rooms/' + code + '/ws?device=' + encodeURIComponent(device));
      wsRef.current = ws;
      ws.onopen = async () => {
        let perk;
        try {
          const pr = await fetch('/api/farmers-dinner/perk?device=' + encodeURIComponent(device), { credentials: 'same-origin' });
          const pd = await pr.json().catch(() => ({}));
          if (pd && pd.token) perk = pd.token;
        } catch {}
        if (wantJoin.current) { ws.send(JSON.stringify({ type: 'join', name: wantJoin.current.name || '', perk })); wantJoin.current = null; }
        else ws.send(JSON.stringify({ type: 'sync' }));
        if (perk) ws.send(JSON.stringify({ type: 'perk', perk }));
      };
      ws.onmessage = (ev) => {
        if (ev.data === 'pong') return;
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.type === 'state') {
          setRoom(m.room);
          setError('');
          if (m.room?.snap) { pushSnap(m.room.snap); setSnap(m.room.snap); }
        } else if (m.type === 'snap') {
          pushSnap(m);
          // Positions are drawn by the animation loop; only re-render React when the visible phase changes.
          const sig = (x) => x ? [x.act, x.cd > 2.4 ? 3 : x.cd > 1.6 ? 2 : x.cd > 0.8 ? 1 : x.cd > 0 ? 0.5 : 0, x.peek, x.result ? 1 : 0, (x.pending || []).join(','), x.n, x.zone].join('|') : '';
          if (sig(m) !== snapSig.current) { snapSig.current = sig(m); setSnap(m); }
        } else if (m.type === 'error') setError(m.error);
        else if (m.type === 'left') { setLeft(true); }
        else if (m.type === 'closed') { setRoom(null); setInfo({ error: 'not_found' }); closedByUs.current = true; }
      };
      ws.onclose = () => {
        if (closedByUs.current || wsRef.current !== ws) return;
        setTimeout(() => { if (!closedByUs.current && wsRef.current === ws) open(); }, 1200);
      };
    };
    open();
  }, [device]);

  useEffect(() => {
    const id = setInterval(() => { const ws = wsRef.current; if (ws && ws.readyState === 1) ws.send('ping'); }, 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => () => { closedByUs.current = true; try { wsRef.current?.close(); } catch {} }, []);

  const autoTried = useRef(false);
  useEffect(() => {
    if (!codeParam || !info || info.error || !device || autoTried.current || left) return;
    autoTried.current = true;
    connect(codeParam, info.mode === 'quick' ? { name: '' } : null);
  }, [codeParam, info, device, left, connect]);

  const send = (msg) => { const ws = wsRef.current; if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };

  async function create() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch(WORKER + '/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, device, name: hostName }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'generic'); return; }
      window.history.replaceState(null, '', PATH + '?room=' + d.code);
      setInfo({ code: d.code, mode: d.mode, phase: 'lobby', count: 1 });
      autoTried.current = true;
      connect(d.code, null);
    } catch { setError('offline'); }
    finally { setBusy(false); }
  }

  const playing = room?.phase === 'playing';
  useEffect(() => {
    if (room?.phase !== 'reveal' || !snap?.result) return;
    const me = room.players.find((p) => p.you);
    if (!me || !snap.result.caught.includes(me.seat)) return;
    const key = snap.result.round || 1;
    if (vibrated.current === key) return;
    vibrated.current = key;
    try { navigator.vibrate?.(snap.result.bottoms ? [180, 80, 180, 80, 280] : [120, 60, 180]); } catch {}
  }, [room, snap]);
  useEffect(() => {
    if (!playing) return undefined;
    let raf = 0;
    const lerp = (a, b, f) => {
      let d = b - a;
      if (d > 0.5) d -= 1;
      if (d < -0.5) d += 1;
      let v = a + d * f;
      if (v < 0) v += 1;
      if (v >= 1) v -= 1;
      return v;
    };
    const frame = () => {
      const buf = snaps.current;
      const current = roomRef.current;
      if (buf.length && current) {
        const delay = 120;
        const target = performance.now() - delay;
        let i = buf.length - 1;
        while (i > 0 && buf[i].at > target) i--;
        const A = buf[i];
        const B = buf[Math.min(buf.length - 1, i + 1)];
        const span = Math.max(1, B.at - A.at);
        const f = A === B ? 1 : Math.max(0, Math.min(1.2, (target - A.at) / span));
        const prev = new Map(A.snap.a.map((row) => [row[0], row]));
        const me = current.players.find((p) => p.you);
        for (const row of B.snap.a) {
          const seat = row[0];
          const from = prev.get(seat) || row;
          const u = lerp(from[1], row[1], f);
          const ang = -Math.PI / 2 + u * Math.PI * 2;
          const el = nodesRef.current[seat];
          if (el) {
            // Move with transform (compositor-friendly) instead of left/top layout.
            if (!ringPx.current.w || ringPx.current.el !== el.parentElement) {
              const root = el.parentElement;
              ringPx.current.observer?.disconnect();
              ringPx.current.w = root ? root.getBoundingClientRect().width : 0;
              ringPx.current.el = root;
              // Lobby and play layouts differ; follow the ring through its width transition and viewport changes.
              if (root && typeof ResizeObserver !== 'undefined') {
                ringPx.current.observer = new ResizeObserver((entries) => {
                  for (const entry of entries) {
                    if (ringPx.current.el === root) ringPx.current.w = entry.contentRect.width;
                  }
                });
                ringPx.current.observer.observe(root);
              }
            }
            const R = (ringPx.current.w || 0) * 0.4;
            if (el.style.left !== '50%') { el.style.left = '50%'; el.style.top = '50%'; }
            el.style.transform = 'translate(-50%, -50%) translate(' + (R * Math.cos(ang)).toFixed(1) + 'px, ' + (R * Math.sin(ang)).toFixed(1) + 'px)';
            el.dataset.fdPos = u.toFixed(4);
            placeLabel(el, u, current.players.length, current.players.findIndex((p) => p.seat === seat), ringPx.current.w);
            const gait = row[5] === 1 ? 'fast' : row[5] === 2 ? 'slow' : 'cruise';
            if (el.dataset.fdGait !== gait) el.dataset.fdGait = gait;
            const zone = B.snap.zone || 0.5;
            const dist = Math.min(u, 1 - u);
            const radius = B.snap.geo ? B.snap.geo[1] : geometry(B.snap.n)[1];
            const inside = dist <= zone / 2 + radius + 1e-9;
            el.dataset.fdInzone = B.snap.peek && (!B.snap.act || B.snap.act === 'run') && inside ? '1' : '0';
            if (B.snap.act === 'throw' && (B.snap.pending || []).includes(seat)) el.classList.add('pulled');
            else el.classList.remove('pulled');
            if (bumps.current[seat] !== undefined && row[3] > bumps.current[seat]) {
              el.classList.remove('bump');
              void el.offsetWidth;
              el.classList.add('bump');
            }
            bumps.current[seat] = row[3];
          }
          if (me && me.seat === seat) setStamina((old) => (old === row[2] ? old : row[2]));
        }
        if (ringPx.current.el && (!B.snap.act || B.snap.act === 'run' || B.snap.act === 'wake' || B.snap.act === 'ready')) {
          resolveLabels(ringPx.current.el, ringPx.current.w);
        }
        setAlert((old) => (old === B.snap.alert ? old : B.snap.alert));
        const hits = B.snap.hits || [];
        const last = hits.length ? hits[hits.length - 1][0] : 0;
        if (last && last !== bumps.current.hit) {
          const fresh = hits.filter((h) => h[0] > (bumps.current.hit || 0));
          bumps.current.hit = last;
          const layer = document.querySelector('[data-fd-bursts]');
          const mine = current.players.find((p) => p.you);
          let involved = false;
          const nowMs = performance.now();
          for (const h of fresh) {
            const pair = h[1] + ':' + h[2];
            const shown = bumps.current.pairAt || (bumps.current.pairAt = {});
            if (shown[pair] && nowMs - shown[pair] < 900) continue;
            if (layer && layer.childElementCount >= 2) continue; // at most 2 bursts on screen
            shown[pair] = nowMs;
            if (layer) {
              const ang = -Math.PI / 2 + h[3] * Math.PI * 2;
              const star = document.createElement('span');
              const combo = h[4] || 1;
              star.className = 'fd-burst' + (combo > 1 ? ' combo c' + combo : '');
              star.dataset.fdCombo = String(combo);
              star.textContent = '💥';
              if (combo > 1) { const tag = document.createElement('b'); tag.className = 'fd-combo'; tag.textContent = 'x' + combo; star.appendChild(tag); }
              star.style.fontSize = (1.15 * (1 + 0.35 * (combo - 1))).toFixed(2) + 'em';
              star.style.left = (50 + 40 * Math.cos(ang)) + '%';
              star.style.top = (50 + 40 * Math.sin(ang)) + '%';
              layer.appendChild(star);
              setTimeout(() => star.remove(), 520);
            }
            if (mine && (h[1] === mine.seat || h[2] === mine.seat)) involved = true;
          }
          if (involved && nowMs - (bumps.current.shakeAt || 0) > 600) {
            bumps.current.shakeAt = nowMs;
            const stage = document.querySelector('[data-fd]');
            if (stage) { stage.classList.remove('fd-hitshake'); void stage.offsetWidth; stage.classList.add('fd-hitshake'); }
            try { navigator.vibrate?.(35); } catch {}
          }
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ringPx.current.observer?.disconnect();
      ringPx.current = { w: 0, el: null };
    };
  }, [playing]);

  const press = (v) => {
    if (held.current === v) return;
    held.current = v;
    document.querySelectorAll('[data-fd] [data-fd-fast], [data-fd] [data-fd-slow]').forEach((b) => b.classList.toggle('fd-held', b.hasAttribute('data-fd-' + v)));
    send({ type: 'input', v });
  };
  const release = (v) => {
    if (held.current !== v) return;
    held.current = null;
    document.querySelectorAll('[data-fd] .fd-held').forEach((b) => b.classList.remove('fd-held'));
    send({ type: 'input', v: 'cruise' });
  };

  // Native, non-passive listeners: React's touch listeners do not reliably cancel iOS long-press selection.
  const holdRef = useRef(null);
  holdRef.current = { press, release };
  useEffect(() => {
    const element = (t) => (t && t.nodeType === 3 ? t.parentElement : t);
    const editable = (t) => {
      const e = element(t);
      return !!(e && e.closest && e.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])'));
    };
    const inGame = (t) => {
      const e = element(t);
      return !editable(t) && !!(e && e.closest && e.closest('[data-fd], [data-fd-rules], [data-thai-pron-overlay]'));
    };
    const control = (t) => {
      const e = element(t);
      return e && e.closest ? e.closest('[data-fd] [data-fd-fast], [data-fd] [data-fd-slow]') : null;
    };
    const valueOf = (b) => (b.hasAttribute('data-fd-fast') ? 'fast' : 'slow');
    let activePointer = null;
    let activeButton = null;
    const clearSelection = () => {
      if (document.activeElement && editable(document.activeElement)) return;
      const sel = window.getSelection();
      if (sel && sel.rangeCount) sel.removeAllRanges();
    };
    const down = (e) => {
      const b = control(e.target);
      if (!b) return;
      if (e.cancelable) e.preventDefault();
      const v = valueOf(b);
      if (e.type === 'pointerdown') {
        activePointer = e.pointerId;
        activeButton = b;
      } else if (!activeButton) {
        activeButton = b;
      }
      clearSelection();
      holdRef.current.press(v);
    };
    const up = (e) => {
      if (!activeButton) return;
      if (e.type === 'pointerup' || e.type === 'pointercancel' || e.type === 'lostpointercapture') {
        if (activePointer !== null && e.pointerId !== activePointer) return;
      } else if (e.type === 'touchend' || e.type === 'touchcancel') {
        // Let another finger that is still holding the active button keep it held.
        const remaining = Array.from(e.touches || []).some((touch) => control(touch.target) === activeButton);
        if (remaining) return;
      }
      const v = valueOf(activeButton);
      activeButton = null;
      activePointer = null;
      holdRef.current.release(v);
    };
    const out = (e) => {
      if (!activeButton || (activePointer !== null && e.pointerId !== activePointer)) return;
      const related = e.relatedTarget;
      if (e.target === activeButton && !(related && activeButton.contains(related))) up(e);
    };
    const stop = (e) => {
      if (!inGame(e.target)) return;
      if (e.cancelable) e.preventDefault();
    };
    const mousedown = (e) => { if (control(e.target) && e.cancelable) e.preventDefault(); };
    const reset = () => {
      if (!activeButton) return;
      const v = valueOf(activeButton);
      activeButton = null; activePointer = null;
      holdRef.current.release(v);
    };
    const active = { capture: true, passive: false };
    const listeners = [
      ['pointerdown', down], ['touchstart', down], ['mousedown', mousedown],
      ['pointerup', up], ['pointercancel', up], ['touchend', up], ['touchcancel', up],
      ['pointerout', out],
      ['contextmenu', stop], ['selectstart', stop], ['dragstart', stop],
    ];
    for (const [name, fn] of listeners) document.addEventListener(name, fn, active);
    window.addEventListener('blur', reset);
    return () => {
      for (const [name, fn] of listeners) document.removeEventListener(name, fn, active);
      window.removeEventListener('blur', reset);
    };
  }, []);

  function leave() {
    send({ type: 'leave' });
    closedByUs.current = true;
    setTimeout(() => { try { wsRef.current?.close(); } catch {} }, 300);
    setLeft(true);
  }

  const title = (
    <div className="topbar fd-top">
      <Link className="icon-btn" href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>← {t('nav.games')}</Link>
      <h2 className="fd-title" data-fd-title>{langs.map((l, i) => <span key={l} className={i ? 'fd-title-sub' : 'fd-title-main'}>{i === 0 ? '🏹 ' : ''}{tOne('fd.title', l)}{l === 'th' ? <> <ThaiPronounceButton text={tOne('fd.title', 'th')} /></> : null}</span>)}</h2>
      <button type="button" className="fd-rules-btn" data-fd-rules-open onClick={() => setRules('open')}>📖 {t('fd.rules')}</button>
    </div>
  );

  let body;
  const code = codeParam || info?.code || room?.code;
  if (left) {
    body = (
      <div className="fd-panel" data-fd-screen="left">
        <p className="fd-big">{t('fd.left')}</p>
        <Link className="btn btn-primary" href={PATH} onClick={() => { setLeft(false); setRoom(null); setInfo(null); autoTried.current = false; }}>{t('fd.back')}</Link>
      </div>
    );
  } else if (!codeParam && !room && !info?.code) {
    body = (
      <div className="fd-panel" data-fd-screen="setup">
        <div className="fd-modes" role="tablist">
          <button type="button" role="tab" className={'mode-btn' + (mode === 'quick' ? ' on' : '')} aria-selected={mode === 'quick'} data-fd-mode="quick" onClick={() => setMode('quick')}>⚡ {t('fd.quick')}</button>
          <button type="button" role="tab" className={'mode-btn' + (mode === 'named' ? ' on' : '')} aria-selected={mode === 'named'} data-fd-mode="named" onClick={() => setMode('named')}>👥 {t('fd.named')}</button>
        </div>
        <p className="fd-note">{mode === 'quick' ? t('fd.quickNote') : t('fd.namedNote')}</p>
        {mode === 'named' && (
          <input className="fd-input" data-fd-host-name maxLength={24} value={hostName} placeholder={t('fd.yourName')} aria-label={t('fd.yourName')} onChange={(e) => setHostName(e.target.value)} />
        )}
        <button type="button" className="btn btn-primary fd-create" data-fd-create disabled={busy || !device || (mode === 'named' && !hostName.trim())} onClick={create}>🎉 {t('fd.create')}</button>

        {error && <p className="fd-error" data-fd-error>{errText(error)}</p>}
      </div>
    );
  } else if (info?.error && !room) {
    body = <div className="fd-panel" data-fd-screen="missing"><p className="fd-big" data-fd-error>{errText(info.error)}</p><Link className="btn btn-primary" href={PATH}>{t('fd.back')}</Link></div>;
  } else if (room?.seated) {
    const link = origin + PATH + '?room=' + room.code;
    const inLobby = room.phase === 'lobby';
    body = (
      <div className="fd-lobby" data-fd-screen={room.phase} data-fd-room={room.code}>
        <div className="fd-roomline">
          <div className="fd-codebox">
            <span className="fd-code-label">{t('fd.roomCode')}</span>
            <b className="fd-code" data-fd-code>{room.code}</b>
          </div>
          {inLobby && <Qr url={link} />}
          {playing && <button type="button" className="fd-leave-mini" data-fd-leave onClick={leave}>{t('fd.leave')}</button>}
        </div>
        {playing && (() => {
          const full = !!(snap?.act && snap.act !== 'run');
          const value = full ? 100 : alert;
          return (
            <div className={'fd-alert' + (value >= 100 ? ' fd-alert-full' : '')} data-fd-alert={value}>
              <span>{t('fd.alert')}</span>
              <div className="fd-alert-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}><i style={{ width: value + '%' }} /></div>
              <span className="fd-alert-value" data-fd-alert-value>{value}%</span>
            </div>
          );
        })()}
        {(playing || room.phase === 'reveal') && (
          <div className="fd-capture-banner" data-fd-banner style={{ '--fd-blink': blinkPeriod(alert) + 's' }}>
            <span className="fd-capture-warn" aria-hidden="true">⚠️</span>
            <span className="fd-capture-words">
              {langs.map((l, i) => <span key={l} className={i ? 'fd-capture-sub' : 'fd-capture-main'}>{tOne('fd.capture', l)}</span>)}
            </span>
            {langs.includes('th') ? <ThaiPronounceButton text={tOne('fd.capture', 'th')} /> : null}
            <span className="fd-capture-arrow" aria-hidden="true" />
          </div>
        )}
        {room.phase === 'reveal' && snap?.result && (() => {
          const caught = snap.result.caught || [];
          const me = room.players.find((p) => p.you);
          const iCaught = me && caught.includes(me.seat);
          const caughtPlayers = room.players.filter((p) => caught.includes(p.seat));
          return (
            <div className={'fd-drama ' + (iCaught ? 'caught' : 'safe') + (snap.result.bottoms ? ' bottoms' : '')} data-fd-drama={iCaught ? 'caught' : 'safe'} data-fd-caught={caught.join(',')}>
              {iCaught ? (
                <>
                  <div className="fd-drama-word">{snap.result.bottoms ? t('fd.bottoms') : t('fd.drink')}</div>
                  <div className="fd-drama-sub">{snap.result.bottoms ? t('fd.bottomsSub') : t('fd.drinkSub')}</div>
                </>
              ) : (
                <>
                  <div className="fd-drama-word safe">{t('fd.safe')}</div>
                  <div className="fd-drama-sub">{t('fd.caughtList')}</div>
                </>
              )}
              <div className="fd-caught-names" data-fd-caught-names>
                {caughtPlayers.map((p) => (
                  <span key={p.seat} className="fd-caught-one" data-fd-caught-animal={p.animal}>
                    <span>{p.emoji}</span>
                    {langs.map((l, i) => <span key={l} className={i ? 'fd-label-sub' : 'fd-label-main'}>{tOne('fd.animal.' + p.animal, l)}</span>)}
                    {p.name ? <span className="fd-label-player">{p.name}</span> : null}
                    {p.bot ? <span className="fd-label-player" data-fd-bot>🤖 {t('fd.bot')}</span> : null}
                    {langs.includes('th') ? <button type="button" className="thai-pron-btn" data-thai-pron onClick={() => setPron(tOne('fd.animal.' + p.animal, 'th'))}>?</button> : null}
                  </span>
                ))}
              </div>
              {room.mode === 'named' && (
                <ul className="fd-tally" data-fd-tally>
                  {room.players.filter((p) => !p.bot).map((p) => <li key={p.seat}>{p.name || p.emoji}: {t(p.drinks === 1 ? 'fd.sip' : 'fd.sips', { n: p.drinks || 0 })}{p.bottoms ? ' · ' + t('fd.bottomsN', { n: p.bottoms }) : ''}</li>)}
                </ul>
              )}
              {room.isHost && <button type="button" className="btn btn-primary" data-fd-next onClick={() => send({ type: 'next' })}>{t('fd.nextRound')}</button>}
            </div>
          );
        })()}
        <Circle room={{ ...room, snap: snap || room.snap }} t={t} langs={langs} play={playing || room.phase === 'reveal'} nodesRef={nodesRef} onThai={setPron} peek={!!snap?.peek && room.phase === 'playing' && (!snap?.act || snap.act === 'run')} wake={room.phase === 'reveal' || snap?.act === 'throw'} />
        {playing ? (
          <div className="fd-stamina" data-fd-stamina={stamina}>
            <span>{t('fd.stamina')}</span>
            <div className="fd-stamina-bar"><i style={{ width: stamina + '%' }} /></div>
          </div>
        ) : room.phase === 'ended' ? (
          <div className="fd-starting" data-fd-starting>{t('fd.ended')}</div>
        ) : (
          <p className="fd-note" data-fd-note>{room.count < room.min && !(inLobby && room.isHost) ? t('fd.need4') : t('fd.scan')}</p>
        )}
        {inLobby && room.isHost && (
          <div className="fd-bots">
            {room.count < room.max && room.players.filter((p) => p.bot).length < 15 && <button type="button" className="btn btn-ghost" data-fd-add-bot onClick={() => send({ type: 'addBot' })}>🤖 + {t('fd.addBot')}</button>}
            {room.players.some((p) => p.bot) && <button type="button" className="btn btn-ghost" data-fd-remove-bot onClick={() => send({ type: 'removeBot' })}>− {t('fd.removeBot')}</button>}
          </div>
        )}
        {error && <p className="fd-error" data-fd-error>{errText(error)}</p>}
        {playing ? (
          <div className="fd-controls" style={NO_SELECT}>
            {[['slow', '🐢', 'fd.slower'], ['fast', '🐇', 'fd.faster']].map(([v, emoji, key]) => (
              <button key={v} type="button" className={'btn fd-' + v} draggable={false} style={NO_SELECT_CONTROL}
                {...(v === 'slow' ? { 'data-fd-slow': '' } : { 'data-fd-fast': '' })}
                onContextMenu={(e) => e.preventDefault()}
                onDragStart={(e) => e.preventDefault()}>
                <span aria-hidden="true" style={NO_SELECT_CHILD}>{emoji}</span>{' '}
                <span style={NO_SELECT_CHILD}>{t(key)}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="fd-actions">
            {room.isHost && inLobby && (
              <button type="button" className="btn btn-primary" data-fd-start onClick={() => send(room.count < room.min ? { type: 'start', bots: true } : { type: 'start' })}>▶ {room.count < room.min ? t('fd.startBots') : t('fd.start')}</button>
            )}
            <button type="button" className="btn btn-ghost" data-fd-leave onClick={leave}>{t('fd.leave')}</button>
          </div>
        )}
        {inLobby && <button type="button" className="btn btn-ghost fd-rules-lobby" data-fd-rules-lobby onClick={() => setRules('open')}>📖 {t('fd.rules')}</button>}
      </div>
    );
  } else if (info && !info.error && room && !room.seated && (info.mode === 'named' || room.phase === 'playing')) {
    body = (
      <div className="fd-panel" data-fd-screen="join">
        <p className="fd-note">{t('fd.roomCode')} <b data-fd-code>{code}</b></p>
        {info.mode === 'named' ? (
          <input className="fd-input" data-fd-join-name maxLength={24} value={joinName} placeholder={t('fd.yourName')} aria-label={t('fd.yourName')} onChange={(e) => setJoinName(e.target.value)} />
        ) : null}
        <button type="button" className="btn btn-primary" data-fd-join disabled={info.mode === 'named' && !joinName.trim()} onClick={() => { setError(''); send({ type: 'join', name: joinName }); }}>🙌 {t('fd.join')}</button>
        <button type="button" className="btn btn-ghost" data-fd-rules-join onClick={() => setRules('open')}>📖 {t('fd.rules')}</button>
        {error && <p className="fd-error" data-fd-error>{errText(error)}</p>}
      </div>
    );
  } else {
    body = <div className="fd-panel" data-fd-screen="loading"><p className="fd-note">{error ? errText(error) : t('fd.connecting')}</p></div>;
  }

  return <div className="fd-stage" data-fd>{title}{body}<PronPopup thai={pron} onClose={() => setPron('')} t={t} />{rules ? <RulesSheet langs={langs} t={t} first={rules === 'first'} onClose={closeRules} /> : null}</div>;
}

export default function Page() {
  return <Suspense fallback={null}><FarmersDinner /></Suspense>;
}
