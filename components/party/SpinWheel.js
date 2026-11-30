'use client';
import { useEffect, useId, useRef, useState } from 'react';
import {
  CX, CY, R, VIEW, CRUISE_MS, CRUISE_REDUCED_MS, CRUISE_PERIOD_MS,
  SPIN_MS, SPIN_EASE, REDUCE_SPIN_MS, SPIN_TURNS,
  pt, sliceArcs, layoutLabels, landingFrom,
} from '@/lib/spin-wheel.js';

// Shared 🎡 spinner used by TRY MY LUCK, Get Drink & Hint, and the Party Star wheel.
// v16.3: the wheel starts cruising as soon as it appears. It only begins to ease down
// when the player taps it, or when the 10s countdown hits 0. The server already picked
// the winner (kept quiet until reveal). The magnified result stays until the player taps it.

export default function SpinWheel({
  slices, winnerId, onDone, title, subtitle, kind = 'luck', className = '',
  autoStart = true, revealPrefix = '', revealExtra = null, children, attrs = {},
}) {
  const uid = useId().replace(/:/g, '');
  const list = layoutLabels(sliceArcs(slices));
  const win = winnerId ? list.find((s) => s.id === winnerId) || null : null;
  const [phase, setPhase] = useState(win && autoStart ? 'cruise' : 'rest'); // rest | cruise | slowing | reveal
  const [secs, setSecs] = useState(Math.round((typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? CRUISE_REDUCED_MS : CRUISE_MS) / 1000));
  const [done, setDone] = useState(false);
  const reduced = useRef(typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const svgRef = useRef(null);
  const angleRef = useRef(0);
  const rafRef = useRef(0);
  const stopAtRef = useRef(0);
  const stopping = useRef(false);
  const started = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const cruiseMs = reduced.current ? CRUISE_REDUCED_MS : CRUISE_MS;
  const easeMs = reduced.current ? REDUCE_SPIN_MS : SPIN_MS;

  // Lively cruise: constant speed, no hint of where it will land.
  useEffect(() => {
    if (phase !== 'cruise' || !win) return undefined;
    const el = svgRef.current;
    if (!el) return undefined;
    const speed = 360 / (CRUISE_PERIOD_MS / 1000); // deg / s
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      angleRef.current += speed * dt;
      el.style.transition = 'none';
      el.style.transform = `rotate(${angleRef.current}deg)`;
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [phase, win]);

  // 10s countdown. Hits 0 → auto-stop. Ticks independently of rAF so the meter stays honest.
  useEffect(() => {
    if (phase !== 'cruise' || !win) return undefined;
    if (!started.current) {
      started.current = true;
      stopAtRef.current = Date.now() + cruiseMs;
    }
    const id = setInterval(() => {
      const left = Math.max(0, stopAtRef.current - Date.now());
      setSecs(Math.max(0, Math.ceil(left / 1000)));
      if (left <= 0) stop('auto');
    }, 100);
    return () => clearInterval(id);
  }, [phase, win, cruiseMs]); // eslint-disable-line react-hooks/exhaustive-deps

  function stop(/* reason */) {
    if (stopping.current || phase !== 'cruise' || !win) return;
    stopping.current = true;
    cancelAnimationFrame(rafRef.current);
    const el = svgRef.current;
    const current = angleRef.current;
    const end = landingFrom(current, win, reduced.current ? 2 : SPIN_TURNS, Math.random());
    angleRef.current = end;
    if (el) {
      el.style.transition = 'none';
      el.style.transform = `rotate(${current}deg)`;
      // Force a reflow so the ease-down transition actually runs from `current`.
      void el.getBoundingClientRect();
      el.style.transition = `transform ${easeMs}ms ${SPIN_EASE}`;
      el.style.transform = `rotate(${end}deg)`;
    }
    setPhase('slowing');
  }

  useEffect(() => {
    if (phase !== 'slowing') return undefined;
    const t = setTimeout(() => setPhase('reveal'), easeMs + 80);
    return () => clearTimeout(t);
  }, [phase, easeMs]);

  const onSpinEnd = (e) => {
    if (e.propertyName && e.propertyName !== 'transform') return;
    if (phase !== 'slowing') return;
    setPhase('reveal');
  };

  function dismiss() {
    if (phase !== 'reveal' || done) return;
    setDone(true);
    onDoneRef.current?.(winnerId);
  }

  const cruising = phase === 'cruise';
  const revealing = phase === 'reveal';
  const meterPct = Math.max(0, Math.min(100, (secs / Math.round(cruiseMs / 1000)) * 100));

  // Keep the countdown / TAP TO STOP / held result on screen at phone height.
  useEffect(() => {
    if (phase !== 'cruise' && phase !== 'reveal') return undefined;
    const id = requestAnimationFrame(() => {
      const el = document.querySelector(
        phase === 'reveal' ? '[data-wheel-reveal]' : '[data-cruise], [data-tap-stop]',
      );
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [phase]);

  return (
    <section
      className={`spin-wheel ${kind} ${className}`}
      data-spin-wheel
      data-kind={kind}
      data-winner={revealing ? (winnerId || '') : ''}
      data-phase={phase}
      data-countdown={cruising ? secs : undefined}
      data-done={done || revealing ? '1' : '0'}
      {...attrs}
    >
      {title ? <h3>{title}</h3> : null}
      {subtitle}
      <div
        className={`wheel-box ${cruising ? 'is-cruise' : ''} ${phase === 'slowing' ? 'is-slowing' : ''}`}
        data-wheel-box
        onClick={cruising ? () => stop('tap') : undefined}
        onKeyDown={cruising ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stop('tap'); } } : undefined}
        role={cruising ? 'button' : undefined}
        tabIndex={cruising ? 0 : undefined}
        aria-label={cruising ? 'Tap to stop the wheel' : undefined}
      >
        <div className="wheel-pointer" aria-hidden="true">
          <svg viewBox="0 0 24 20" width="28" height="22"><path d="M12 20 L1 2 L23 2 Z" fill="#ffd166" stroke="#3a2200" strokeWidth="1.4" /></svg>
        </div>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW} ${VIEW}`}
          className={`wheel-svg ${phase === 'slowing' ? 'is-spinning' : ''} ${revealing ? 'landed' : ''}`}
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
            const isWin = revealing && win && a.id === win.id;
            return (
              <g key={a.id} className={isWin ? 'slice-win' : revealing ? 'slice-dim' : ''} filter={isWin ? `url(#glow-${uid})` : undefined}>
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

      {cruising && (
        <div className="wheel-cruise-ui" data-cruise>
          <div className="wheel-meter" data-countdown={secs} role="timer" aria-live="polite" aria-label={`${secs} seconds left`}>
            <div className="wheel-meter-bar" style={{ width: `${meterPct}%` }} />
            <b data-secs>{secs}</b>
            <small>sec</small>
          </div>
          <button type="button" className="wheel-tap-sign" data-tap-stop onClick={() => stop('tap')}>
            👆 TAP TO STOP
          </button>
        </div>
      )}

      {revealing && win && (
        <button type="button" className="wheel-reveal" data-wheel-reveal data-wheel-result onClick={dismiss}>
          <span className="wheel-reveal-words">{revealPrefix}<b>{win.label}</b></span>
          {revealExtra}
          <small className="wheel-tap-continue">👆 Tap to continue</small>
        </button>
      )}
      {children}
    </section>
  );
}
