'use client';
import { useEffect, useId, useRef, useState } from 'react';
import {
  CX, CY, R, VIEW, SPIN_MS, SPIN_EASE, REVEAL_MS, REDUCE_SPIN_MS, REDUCE_REVEAL_MS, SPIN_TURNS,
  pt, sliceArcs, layoutLabels, landingAngle,
} from '@/lib/spin-wheel.js';

// Shared 🎡 spinner used by TRY MY LUCK, Get Drink & Hint, and the Party Star wheel.
// The SERVER has already picked the winner; this only eases down onto that slice, then
// magnifies the winning words with a flash. Preview mode (no winnerId) is a static wheel.

export default function SpinWheel({
  slices, winnerId, onDone, title, subtitle, kind = 'luck', className = '',
  autoStart = true, revealPrefix = '', children, attrs = {},
}) {
  const uid = useId().replace(/:/g, '');
  const list = layoutLabels(sliceArcs(slices));
  const win = winnerId ? list.find((s) => s.id === winnerId) || null : null;
  const [phase, setPhase] = useState(win && autoStart ? 'armed' : 'rest'); // rest | armed | spin | reveal
  const [done, setDone] = useState(false);
  const reduced = useRef(typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const target = useRef(0);
  const called = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  if (win && target.current === 0) target.current = landingAngle(win, SPIN_TURNS, Math.random());

  const started = useRef(false);
  useEffect(() => {
    if (!winnerId || !autoStart || started.current) return undefined;
    const t = setTimeout(() => { started.current = true; setPhase('spin'); }, reduced.current ? 40 : 280);
    return () => clearTimeout(t);
  }, [winnerId, autoStart]);

  // Always finish the spin on a timer: transitionend is missing in some browsers (and headless Chrome).
  useEffect(() => {
    if (phase !== 'spin') return undefined;
    const t = setTimeout(() => setPhase('reveal'), (reduced.current ? REDUCE_SPIN_MS : SPIN_MS) + 80);
    return () => clearTimeout(t);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'reveal' || called.current) return undefined;
    const hold = reduced.current ? REDUCE_REVEAL_MS : REVEAL_MS;
    const t = setTimeout(() => {
      if (called.current) return;
      called.current = true;
      setDone(true);
      onDoneRef.current?.(winnerId);
    }, hold);
    return () => clearTimeout(t);
  }, [phase, winnerId]); // onDone is read from a ref so a new inline callback cannot reset the hold

  const onSpinEnd = (e) => {
    if (e.propertyName && e.propertyName !== 'transform') return;
    if (phase !== 'spin') return;
    setPhase('reveal');
  };

  const angle = phase === 'spin' || phase === 'reveal' ? target.current : 0;

  return (
    <section
      className={`spin-wheel ${kind} ${className}`}
      data-spin-wheel
      data-kind={kind}
      data-winner={winnerId || ''}
      data-phase={phase}
      data-done={done || phase === 'reveal' ? '1' : '0'}
      style={{ '--spin-ms': `${reduced.current ? REDUCE_SPIN_MS : SPIN_MS}ms`, '--spin-ease': SPIN_EASE }}
      {...attrs}
    >
      {title ? <h3>{title}</h3> : null}
      {subtitle}
      <div className="wheel-box">
        <div className="wheel-pointer" aria-hidden="true">
          <svg viewBox="0 0 24 20" width="28" height="22"><path d="M12 20 L1 2 L23 2 Z" fill="#ffd166" stroke="#3a2200" strokeWidth="1.4" /></svg>
        </div>
        <svg
          viewBox={`0 0 ${VIEW} ${VIEW}`}
          className={`wheel-svg ${phase === 'spin' ? 'is-spinning' : ''} ${phase === 'reveal' ? 'landed' : ''}`}
          style={{ transform: `rotate(${angle}deg)` }}
          onTransitionEnd={onSpinEnd}
          aria-hidden="true"
        >
          <defs>
            <radialGradient id={`hub-${uid}`} cx="50%" cy="40%" r="70%">
              <stop offset="0%" stopColor="#3a2a5c" /><stop offset="100%" stopColor="#0b0614" />
            </radialGradient>
            <filter id={`glow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="2.4" floodColor="#fff8d0" floodOpacity="0.9" />
            </filter>
          </defs>
          <circle cx={CX} cy={CY} r={R + 3.5} fill="none" stroke="#ffd166" strokeWidth="3.2" opacity="0.9" />
          <circle cx={CX} cy={CY} r={R + 6} fill="none" stroke="#ffffff22" strokeWidth="1.5" />
          {list.map((a) => {
            const [x0, y0] = pt(a.a0, R), [x1, y1] = pt(a.a1, R);
            const large = a.deg > 180 ? 1 : 0;
            const path = list.length === 1
              ? `M ${CX} ${CY - R} A ${R} ${R} 0 1 1 ${CX - 0.01} ${CY - R} Z`
              : `M ${CX} ${CY} L ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} Z`;
            const isWin = phase === 'reveal' && win && a.id === win.id;
            return (
              <g key={a.id} className={isWin ? 'slice-win' : phase === 'reveal' ? 'slice-dim' : ''} filter={isWin ? `url(#glow-${uid})` : undefined}>
                <path d={path} fill={a.color} stroke="#0b0614" strokeWidth={isWin ? 2.4 : 1.4} />
              </g>
            );
          })}
          {list.map((a) => {
            const lineH = a.font * 1.15;
            const n = a.lines.length;
            return (
              <g key={`lbl-${a.id}`} className="wheel-label">
                {a.lines.map((line, i) => {
                  const r = a.outside ? a.r + i * lineH : a.r + (i - (n - 1) / 2) * lineH;
                  const [tx, ty] = pt(a.mid, r);
                  const rot = a.outside ? 0 : a.mid;
                  return (
                    <text
                      key={line + i}
                      x={tx} y={ty}
                      transform={`rotate(${rot} ${tx} ${ty})`}
                      textAnchor="middle" dominantBaseline="middle"
                      className="wheel-name"
                      fontSize={a.font}
                    >{line}</text>
                  );
                })}
              </g>
            );
          })}
          <circle cx={CX} cy={CY} r="16" fill={`url(#hub-${uid})`} stroke="#ffd166aa" strokeWidth="2" />
          <text x={CX} y={CY + 1} textAnchor="middle" dominantBaseline="middle" className="wheel-hub">🎡</text>
        </svg>
      </div>
      {phase === 'reveal' && win && (
        <p className="wheel-reveal" data-wheel-reveal data-wheel-result role="status">
          {revealPrefix}<b>{win.label}</b>
        </p>
      )}
      {children}
    </section>
  );
}
