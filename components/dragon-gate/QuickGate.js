'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@/components/i18n/LanguageProvider';
import { t as tCore, normalizeLangs } from '@/lib/i18n/index.js';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import Card from './Card';
import { createQuickGate, dealHand, guessCard, glassesOf, GLASS_SIZE } from '@/lib/dragon-gate/quick';

const TH = ['th'];

function Glass({ fill, i, draining }) {
  const pct = Math.max(0, Math.min(1, fill / GLASS_SIZE));
  // tumbler: slightly wider at the top
  return (
    <div className={`qg-glass ${fill >= GLASS_SIZE ? 'full' : ''} ${draining ? 'draining' : ''}`} data-qg-glass={fill}>
      <svg viewBox="0 0 60 80" aria-hidden="true">
        <defs>
          <clipPath id={`qg-clip-${i}`}><path d="M8 6 L52 6 L47 74 Q47 77 44 77 L16 77 Q13 77 13 74 Z" /></clipPath>
        </defs>
        <path d="M8 6 L52 6 L47 74 Q47 77 44 77 L16 77 Q13 77 13 74 Z" fill="rgba(255,255,255,0.08)" />
        <g clipPath={`url(#qg-clip-${i})`}>
          <rect className="qg-liquid" x="0" y={74 - 66 * pct} width="60" height={66 * pct + 6} fill="url(#qg-whiskey)" />
          {pct > 0 && <ellipse className="qg-surface" cx="30" cy={74 - 66 * pct} rx="24" ry="3" fill="#fcd34d" opacity="0.85" />}
          {[0.2, 0.4, 0.6, 0.8].map((f) => <line key={f} x1="40" x2="50" y1={74 - 66 * f} y2={74 - 66 * f} stroke="rgba(255,255,255,0.35)" strokeWidth="1" />)}
        </g>
        <path d="M8 6 L52 6 L47 74 Q47 77 44 77 L16 77 Q13 77 13 74 Z" fill="none" stroke="rgba(255,255,255,0.85)" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M12 74 L48 74 L47.4 70 L12.6 70 Z" fill="rgba(255,255,255,0.22)" />
      </svg>
      <span className="qg-glass-n">{fill}/{GLASS_SIZE}</span>
    </div>
  );
}

// v20.3 Dragon Gate Quick Start: guess Miss / Goal / Post, whiskey pool in glasses, one locked screen.
export default function QuickGate({ onExit }) {
  const { t, langs } = useI18n();
  const primary = normalizeLangs(langs)[0];
  const [g, setG] = useState(() => dealHand(createQuickGate()));
  const [shownPool, setShownPool] = useState(0);
  const res = g.phase === 'result' ? g.result : null;
  const bottoms = res && (res.kind === 'bottomsNext' || res.kind === 'bottomsSelf');

  // Fill animation: show the pool before, then rise to after. Bottoms up: show the full pool, then drain it.
  useEffect(() => {
    if (!res) { setShownPool(g.pool); return undefined; }
    setShownPool(res.poolBefore);
    const id = setTimeout(() => setShownPool(res.poolAfter), bottoms ? 900 : 250);
    return () => clearTimeout(id);
  }, [res, g.pool, bottoms]);

  const next = () => setG((s) => dealHand(s));
  const glasses = glassesOf(shownPool);
  const draining = !!bottoms && shownPool === 0 && res.poolBefore > 0;

  let stamp = null;
  if (res) {
    const outcomeKey = res.outcome === 'post' ? 'gate.gPost' : res.outcome === 'goal' ? 'gate.gGoal' : 'gate.gMiss';
    if (res.kind === 'add') stamp = { tone: 'win', big: `🥃 ${t('gate.gCorrect')}`, line: t('gate.gAdd'), thai: `${tCore('gate.gCorrect', TH)} ${tCore('gate.gAdd', TH)}` };
    else if (res.kind === 'sip') stamp = { tone: 'out', big: `❌ ${t('gate.gWrong')}`, line: t('gate.gSip'), thai: `${tCore('gate.gWrong', TH)} ${tCore('gate.gSip', TH)}` };
    else if (res.kind === 'bottomsNext') stamp = { tone: 'post', big: `💥 ${t('gate.gPost')}`, line: t('gate.gBottomsNext', { n: res.bottoms }), thai: `${tCore('gate.gPost', TH)} ${tCore('gate.gBottomsNext', TH, { n: res.bottoms })}` };
    else stamp = { tone: 'post', big: `💥 ${t('gate.gPost')}`, line: t('gate.gBottomsSelf', { n: res.bottoms }), thai: `${tCore('gate.gPost', TH)} ${tCore('gate.gBottomsSelf', TH, { n: res.bottoms })}` };
    stamp.outcome = t(outcomeKey);
  }

  return (
    <div className="qg-stage" data-quick-gate={g.phase} data-pool={g.pool} data-hand={g.hand} data-glasses={glassesOf(g.pool).length}>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <defs><linearGradient id="qg-whiskey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbbf24" /><stop offset="1" stopColor="#b45309" /></linearGradient></defs>
      </svg>
      <div className="topbar">
        <Link className="icon-btn" href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>← {t('nav.games')}</Link>
        <h2>🃏 {t('game.gate')}</h2>
        <span className="row-tight"><button type="button" className="icon-btn" data-act="quick-end" onClick={onExit}>🏠</button></span>
      </div>

      <div className={`qg-pool ${res?.kind === 'add' ? 'added' : ''} ${draining ? 'emptied' : ''}`} data-qg-pool={g.pool}>
        <div className="qg-pot-label">🥃 {t('gate.gPool')}: <b data-pool-num>{g.pool}</b></div>
        <div className={`qg-glasses n-${Math.min(6, glasses.length)}`} data-qg-glasses={glasses.length}>
          {glasses.map((f, i) => <Glass key={i} i={i} fill={f} draining={draining} />)}
        </div>
      </div>

      <div className="qg-cards" data-qg-cards>
        <Card card={g.posts?.[0]} deal />
        <div className={`qg-third ${res ? `is-${res.kind === 'add' ? 'win' : 'out'}` : ''}`}>
          {g.third ? <Card card={g.third} deal /> : <Card hidden />}
        </div>
        <Card card={g.posts?.[1]} deal />
      </div>

      {g.phase === 'guess' && (
        <div className="qg-bet qg-guess" data-qg-guess>
          <div className="qg-bet-label">{t('gate.gGuessLabel')}</div>
          <div className="qg-guess-row">
            <button type="button" className="btn qg-guess-btn miss" data-guess="miss" onClick={() => setG((s) => guessCard(s, 'miss'))}>🚫<span>{tCore('gate.gMiss', [primary])}</span></button>
            <button type="button" className="btn qg-guess-btn goal" data-guess="goal" onClick={() => setG((s) => guessCard(s, 'goal'))}>⚽<span>{tCore('gate.gGoal', [primary])}</span></button>
            <button type="button" className="btn qg-guess-btn post" data-guess="post" onClick={() => setG((s) => guessCard(s, 'post'))}>🥅<span>{tCore('gate.gPost', [primary])}</span></button>
          </div>
        </div>
      )}

      {res && stamp && (
        <div className={`qg-result tone-${stamp.tone}`} data-qg-result={res.kind} data-outcome={res.outcome} data-guess={res.guess} role="status">
          <div className={`qr-stamp qg-stamp ${stamp.tone}`} data-qg-stamp>{stamp.big}</div>
          <div className="qg-line">
            <span>{stamp.line}</span>
            <ThaiPronounceButton text={stamp.thai} />
          </div>
          <button type="button" className="btn btn-primary qg-next" data-act="pass-phone" onClick={next}>{t('gate.qPassPhone')} ➡️</button>
        </div>
      )}
    </div>
  );
}
