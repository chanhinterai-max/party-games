'use client';
import { useEffect, useRef, useState } from 'react';

// TRY MY LUCK wheel. The SERVER already picked the slice; this only animates to it (same pattern as StarWheel).
const COLORS = {
  'all-clear': '#7ee081',
  'half-off': '#3ad1ff',
  sips: '#ffb340',
  'double-sips': '#ff8a3d',
  'double-pay': '#ff6b6b',
  toast: '#c77dff',
  // v16 Get Drink & Hint
  'shot-hint': '#3ad1ff',
  shot: '#ffb340',
  'two-hint': '#7ee081',
  'three-hint': '#ff8a3d',
  all: '#ff6b6b',
};

export default function LuckWheel({ slices, winner, kind, onDone, title }) {
  const [spun, setSpun] = useState(false);
  const [done, setDone] = useState(false);
  const list = slices || [];
  const total = list.reduce((a, s) => a + s.pct, 0) || 1;
  let acc = 0;
  const arcs = list.map((s) => { const a0 = (acc / total) * 360; acc += s.pct; return { ...s, a0, a1: (acc / total) * 360, color: COLORS[s.id] || '#9b5cff' }; });
  const win = arcs.find((a) => a.id === winner) || null;
  const target = useRef(null);
  if (win && target.current === null) {
    const inside = win.a0 + (win.a1 - win.a0) * (0.2 + Math.random() * 0.6);
    target.current = 360 * 5 - inside;
  }
  useEffect(() => {
    if (!win) return undefined;
    const t = setTimeout(() => setSpun(true), 200);
    return () => clearTimeout(t);
  }, [win]); // eslint-disable-line react-hooks/exhaustive-deps
  const R = 100;
  const pt = (a, r = R) => [R + r * Math.sin((a * Math.PI) / 180), R - r * Math.cos((a * Math.PI) / 180)];
  return (
    <section className={`dg-luck ${kind === 'star' ? 'star' : ''} ${kind === 'drink' ? 'drink' : ''}`} data-luck-wheel data-kind={kind || 'normal'} data-winner={winner || ''} data-done={done ? '1' : '0'}>
      <h3>{title || (kind === 'star' ? '⭐ Star Luck' : '🎡 TRY MY LUCK')}</h3>
      {kind === 'star' && <p className="count">A kinder wheel for the ⭐ Party Star</p>}
      <div className="wheel-box">
        <div className="wheel-pointer" aria-hidden="true">▼</div>
        <svg viewBox="0 0 200 200" className="wheel-svg" style={{ transform: `rotate(${spun && win ? target.current : 0}deg)` }}
          onTransitionEnd={() => { if (!done) { setDone(true); onDone?.(winner); } }} aria-hidden="true">
          {arcs.map((a) => {
            const [x0, y0] = pt(a.a0), [x1, y1] = pt(a.a1); const large = a.a1 - a.a0 > 180 ? 1 : 0;
            const mid = (a.a0 + a.a1) / 2; const [tx, ty] = pt(mid, 62);
            const path = arcs.length === 1 ? `M ${R} 0 A ${R} ${R} 0 1 1 ${R - 0.01} 0 Z` : `M ${R} ${R} L ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} Z`;
            return (
              <g key={a.id}>
                <path d={path} fill={a.color} stroke="#0b0614" strokeWidth="1.5" />
                <text x={tx} y={ty} transform={`rotate(${mid} ${tx} ${ty})`} textAnchor="middle" dominantBaseline="middle" className="wheel-name">{a.label}</text>
              </g>
            );
          })}
          <circle cx={R} cy={R} r="14" fill="#0b0614" stroke="#ffffff55" strokeWidth="2" />
        </svg>
      </div>
      <ul className="wheel-legend">
        {arcs.map((a) => <li key={a.id} data-slice={a.id} data-pct={a.pct}><i style={{ background: a.color }} />{a.label} <small>{Math.round(a.pct)}%</small></li>)}
      </ul>
    </section>
  );
}
