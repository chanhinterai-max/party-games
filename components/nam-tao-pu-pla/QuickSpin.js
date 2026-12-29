'use client';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/i18n/LanguageProvider';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import { t as tCore } from '@/lib/i18n/index.js';
import PartyFx from './PartyFx';

// Quick Start dual wheels (direction + seat count) paired with a round-table seat ring.
// Stages: cruise → slowing → locked (wheels show result) → hops (ring animation) → done (badge + Next).
const CRUISE_MS = 2600;
const SLOW_MS = 1800;

function MiniWheel({ slices, targetIndex, stage, label, tone }) {
  // slices arranged evenly; pointer at top. Rotation so target slice centre lands under the pointer.
  const n = slices.length;
  const seg = 360 / n;
  const [rot, setRot] = useState(0);
  const spinRef = useRef(0);
  const gRef = useRef(null);
  const [, force] = useState(0);
  useEffect(() => {
    if (stage !== 'slowing') return undefined;
    let raf = 0;
    const tick = () => {
      const el = gRef.current;
      if (el) {
        const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
        spinRef.current = (Math.atan2(m.b, m.a) * 180 / Math.PI + 360) % 360;
        force((x) => x + 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [stage]);
  useEffect(() => {
    if (stage === 'cruise') {
      let raf = 0; let last = performance.now();
      const tick = (now) => {
        spinRef.current = (spinRef.current + (now - last) * 0.9) % 360;
        last = now;
        setRot(spinRef.current);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    }
    if (stage === 'slowing' || stage === 'locked' || stage === 'hops' || stage === 'done') {
      const centre = targetIndex * seg + seg / 2;
      const base = spinRef.current;
      const want = (360 - centre) % 360;
      const delta = ((want - base) % 360 + 360) % 360;
      const final = base + 720 + delta;
      spinRef.current = final % 360;
      setRot(final);
    }
    return undefined;
  }, [stage, targetIndex, seg]);

  const R = 70, C = 80;
  const pt = (deg, r) => { const a = (deg - 90) * Math.PI / 180; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  return (
    <div className={`qs-wheel qs-${tone}`} data-qs-wheel={tone}>
      <div className="qs-wheel-label">{label}</div>
      <svg viewBox="0 0 160 170" width="100%" aria-hidden="true">
        <polygon points="80,22 72,6 88,6" fill="#fde68a" stroke="#78350f" strokeWidth="1.5" />
        <g ref={gRef} style={{ transform: `rotate(${rot}deg)`, transformOrigin: '80px 90px', transition: stage === 'slowing' ? `transform ${SLOW_MS}ms cubic-bezier(.12,.72,.16,1)` : 'none' }}>
          {slices.map((s, i) => {
            const a0 = i * seg, a1 = (i + 1) * seg;
            const [x0, y0] = pt(a0, R), [x1, y1] = pt(a1, R);
            const large = seg > 180 ? 1 : 0;
            const d = n === 1 ? `M${C} ${90 - R} A${R} ${R} 0 1 1 ${C - 0.01} ${90 - R} Z` : `M${C} 90 L${x0} ${y0} A${R} ${R} 0 ${large} 1 ${x1} ${y1} Z`;
            const mid = a0 + seg / 2;
            const [tx, ty] = pt(mid, n > 8 ? R * 0.7 : R * 0.6);
            return (
              <g key={i}>
                <path d={d} fill={s.color} stroke="#1a0b2e" strokeWidth="1.5" />
                <text x={tx} y={ty} fill="#fff" fontSize={n > 10 ? 11 : n > 6 ? 14 : 18} fontWeight="900" textAnchor="middle" dominantBaseline="central"
                  transform={`rotate(${-rot} ${tx} ${ty})`} style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,.45)', strokeWidth: 2 }}>{s.label}</text>
              </g>
            );
          })}
          <circle cx={C} cy="90" r="9" fill="#fde68a" stroke="#78350f" strokeWidth="2" />
        </g>
        <circle cx={C} cy="90" r={R + 3} fill="none" stroke="#fbbf24" strokeWidth="3" />
      </svg>
    </div>
  );
}

export function SeatRing({ n, rollerSeat, dir, count, hop, winnerSeat, stage, youLabel }) {
  const C = 130, R = 96;
  const pos = (i) => {
    // roller at bottom; clockwise on screen = "right"
    const a = (90 + ((i - rollerSeat + n) % n) * (360 / n)) * Math.PI / 180;
    return [C + R * Math.cos(a), C + R * Math.sin(a)];
  };
  const path = [];
  if (dir && count) {
    for (let k = 0; k <= count; k++) {
      const seat = ((rollerSeat + (dir === 'left' ? -k : k)) % n + n) % n;
      path.push(seat);
    }
  }
  return (
    <svg viewBox="0 0 260 260" className="qs-ring" data-qs-ring data-hop={hop} aria-hidden="true">
      <circle cx={C} cy={C} r={R + 22} fill="#3b1d0f" />
      <circle cx={C} cy={C} r={R - 26} fill="#14532d" stroke="#b45309" strokeWidth="3" />
      {stage !== 'cruise' && stage !== 'slowing' && path.length > 1 && path.slice(0, Math.max(1, hop + 1)).map((seat, k) => {
        if (k === 0) return null;
        const [x0, y0] = pos(path[k - 1]);
        const [x1, y1] = pos(seat);
        return <line key={k} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#fde68a" strokeWidth="4" strokeLinecap="round" opacity="0.9" />;
      })}
      {Array.from({ length: n }, (_, i) => {
        const [x, y] = pos(i);
        const isRoller = i === rollerSeat;
        const idx = path.indexOf(i);
        const visited = idx > 0 && idx <= hop;
        const isWinner = stage === 'done' && i === winnerSeat;
        const isCurrent = idx > 0 && idx === hop && stage === 'hops';
        return (
          <g key={i} data-qs-seat={i} className={isWinner ? 'qs-seat-win' : ''}>
            <circle cx={x} cy={y} r={isRoller ? 20 : 16} fill={isRoller ? '#f59e0b' : isWinner ? '#ef4444' : visited || isCurrent ? '#fde68a' : '#1f2937'}
              stroke={isWinner || isCurrent ? '#fff' : '#fbbf24'} strokeWidth={isWinner ? 4 : 2} />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={isRoller ? 10 : 13} fontWeight="900"
              fill={isRoller || visited || isCurrent ? '#1a0b2e' : '#fff'}>{isRoller ? youLabel : i + 1}</text>
            {isWinner && <text x={x} y={y - 26} textAnchor="middle" fontSize="20">🍺</text>}
          </g>
        );
      })}
    </svg>
  );
}

export default function QuickSpin({ n, rollerSeat, spin, spinNo, spinTotal, prev = [], onDone, penaltyText = null, penThai = null, bottomsUp = false, stampText = null, badgeOverride = null, progressText = null, nextLabel = null }) {
  const { t } = useI18n();
  const [stage, setStage] = useState('cruise');
  const [hop, setHop] = useState(0);
  const timers = useRef([]);
  const later = (fn, ms) => { timers.current.push(setTimeout(fn, ms)); };

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (stage !== 'cruise') return undefined;
    const id = setTimeout(() => stop(), CRUISE_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  function stop() {
    setStage((s) => {
      if (s !== 'cruise') return s;
      later(() => setStage('locked'), SLOW_MS + 50);
      later(() => { setStage('hops'); setHop(0); }, SLOW_MS + 800);
      return 'slowing';
    });
  }

  useEffect(() => {
    if (stage === 'locked') return undefined;
    if (stage !== 'hops') return undefined;
    if (hop < spin.count) {
      const id = setTimeout(() => setHop((h) => h + 1), 480);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => setStage('done'), 500);
    return () => clearTimeout(id);
  }, [stage, hop, spin.count]);

  const twoPlayers = n <= 2;
  const dirSlices = [
    { label: `← ${t('ntp.left')}`, color: '#2563eb' },
    { label: `${t('ntp.right')} →`, color: '#db2777' },
  ];
  const countSlices = Array.from({ length: Math.max(1, n - 1) }, (_, i) => ({ label: String(i + 1), color: ['#7c3aed', '#0891b2', '#ea580c', '#16a34a', '#ca8a04'][i % 5] }));
  const locked = stage === 'locked' || stage === 'hops' || stage === 'done';
  const dirText = spin.dir === 'left' ? `← ${t('ntp.left')}` : `${t('ntp.right')} →`;
  const badge = badgeOverride ? badgeOverride.text : twoPlayers
    ? t('ntp.acrossDrinks')
    : spin.count === 1
      ? t(spin.dir === 'left' ? 'ntp.seatLeftDrinks' : 'ntp.seatRightDrinks')
      : t(spin.dir === 'left' ? 'ntp.seatsLeftDrinks' : 'ntp.seatsRightDrinks', { n: spin.count });
  const TH = ['th'];
  const badgeThai = badgeOverride ? badgeOverride.thai : twoPlayers
    ? tCore('ntp.acrossDrinks', TH)
    : spin.count === 1
      ? tCore(spin.dir === 'left' ? 'ntp.seatLeftDrinks' : 'ntp.seatRightDrinks', TH)
      : tCore(spin.dir === 'left' ? 'ntp.seatsLeftDrinks' : 'ntp.seatsRightDrinks', TH, { n: spin.count });

  return (
    <div className="qs-wrap" data-qs-spin data-stage={stage} data-dir={locked ? spin.dir : ''} data-count={locked ? spin.count : ''} data-seat={stage === 'done' ? spin.seat : ''} data-spin-no={spinNo} data-spin-total={spinTotal}>
      <div className="ntp-wheel-progress" data-spin-progress>🎡 <span data-spin-penalty>{progressText || t('ntp.spinOf', { i: spinNo, n: spinTotal })}{penaltyText ? ` · ${penaltyText}` : ''}</span></div>
      {prev.length > 0 && (
        <p className="ntp-wheel-prev" data-prev-winners>
          {prev.map((w, i) => <span key={i}>🍺 {w.dir === 'left' ? '←' : '→'}{w.count}</span>)}
        </p>
      )}
      <div className={`qs-wheels ${twoPlayers ? 'single' : ''}`}>
        <MiniWheel slices={dirSlices} targetIndex={spin.dir === 'left' ? 0 : 1} stage={stage} label={t('ntp.wheelDirection')} tone="dir" />
        {!twoPlayers && <MiniWheel slices={countSlices} targetIndex={spin.count - 1} stage={stage} label={t('ntp.wheelCount')} tone="count" />}
      </div>
      {stage === 'cruise' && (
        <button type="button" className="btn btn-primary qs-stop" data-act="qs-stop" onClick={stop}>👆 {t('wheel.tapStop')}</button>
      )}
      {locked && (
        <div className="qs-locked" data-qs-locked>
          {dirText}{!twoPlayers && <> · <b>{spin.count}</b></>}
        </div>
      )}
      <SeatRing n={n} rollerSeat={rollerSeat} dir={locked ? spin.dir : null} count={spin.count} hop={stage === 'done' ? spin.count : hop} winnerSeat={spin.seat} stage={stage} youLabel={t('ntp.you')} />
      {stage === 'hops' && hop > 0 && <div className="qs-hop-count" data-qs-hop>{hop}{hop === spin.count ? '!' : ''}</div>}
      {stage === 'done' && (() => {
        const fire = !!bottomsUp;
        return (
        <>
          <div className={`qs-badge qs-spot ${fire ? 'fire' : 'sip'}`} data-qs-badge data-drinker-spotlight={fire ? 'bottoms' : 'sip'} role="status">
            <PartyFx count={fire ? 26 : 14} fiery={fire} />
            <div className="qs-spot-dir" data-spot-dir={twoPlayers ? 'across' : spin.dir}>
              {twoPlayers ? (
                <b className="qs-spot-big">↔️</b>
              ) : spin.dir === 'left' ? (
                <><b className="qs-spot-arrow">←</b><b className="qs-spot-big">{spin.count}</b></>
              ) : (
                <><b className="qs-spot-big">{spin.count}</b><b className="qs-spot-arrow">→</b></>
              )}
              <span className="qs-spot-label">{twoPlayers ? t('ntp.acrossDrinks') : `${spin.dir === 'left' ? t('ntp.left') : t('ntp.right')}`}</span>
            </div>
            <div className="qs-spot-who">{badgeOverride?.icon ?? "🍺"} {badge}</div>
            <div className="qs-spot-pen-row">
              {penaltyText && <span className={`ntp-pen-stamp tone-${fire ? 'fire' : 'sip'} qs-badge-pen`} data-spot-penalty>{stampText || penaltyText}</span>}
              <ThaiPronounceButton text={`${badgeThai}${penaltyText ? ` · ${penThai || ''}` : ''}`} />
            </div>
          </div>
          <button type="button" className="btn btn-primary qs-next-big" data-act="qs-next" onClick={onDone}>
            {nextLabel || (spinNo < spinTotal ? `${t('ntp.nextSpin')} →` : `${t('ntp.nextRoller')} →`)}
          </button>
        </>
        );
      })()}
    </div>
  );
}
