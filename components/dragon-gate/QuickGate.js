'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@/components/i18n/LanguageProvider';
import { t as tCore } from '@/lib/i18n/index.js';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import Card from './Card';
import { createQuickGate, dealHand, setBet, passHand, shoot, POT_START } from '@/lib/dragon-gate/quick';

// v20.2 Dragon Gate Quick Start: pass the phone, growing sip pot, one locked screen.
export default function QuickGate({ onExit }) {
  const { t } = useI18n();
  const [g, setG] = useState(() => dealHand(createQuickGate()));
  const [pulse, setPulse] = useState(0);
  const res = g.phase === 'result' ? g.result : null;

  useEffect(() => {
    if (res && res.potAfter > res.potBefore) setPulse((p) => p + 1);
  }, [res]);

  const next = () => setG((s) => dealHand(s));
  const potPct = Math.min(100, Math.round((g.pot / Math.max(POT_START, 15)) * 100));

  let stamp = null;
  if (res) {
    if (res.kind === 'win') stamp = { tone: 'win', big: `🏆 ${t('gate.qWin')}`, line: res.all ? t('gate.qWinAll', { n: res.give }) : t('gate.qWinGive', { n: res.bet }), thai: res.all ? tCore('gate.qWinAll', ['th'], { n: res.give }) : tCore('gate.qWinGive', ['th'], { n: res.bet }), head: tCore('gate.qWin', ['th']) };
    else if (res.kind === 'post') stamp = { tone: 'post', big: `💥 ${t('gate.qPost')}`, line: t('gate.qDrinkN', { n: res.drink }), thai: tCore('gate.qDrinkN', ['th'], { n: res.drink }), head: tCore('gate.qPost', ['th']) };
    else if (res.kind === 'out') stamp = { tone: 'out', big: `🍺 ${t('gate.qOut')}`, line: t('gate.qDrinkN', { n: res.drink }), thai: tCore('gate.qDrinkN', ['th'], { n: res.drink }), head: tCore('gate.qOut', ['th']) };
    else stamp = { tone: 'pass', big: `✋ ${t('gate.qPass')}`, line: t('gate.qPassLine'), thai: tCore('gate.qPassLine', ['th']), head: tCore('gate.qPass', ['th']) };
  }

  return (
    <div className="qg-stage" data-quick-gate={g.phase} data-pot={g.pot} data-hand={g.hand}>
      <div className="topbar">
        <Link className="icon-btn" href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>← {t('nav.games')}</Link>
        <h2>🃏 {t('game.gate')}</h2>
        <span className="row-tight"><button type="button" className="icon-btn" data-act="quick-end" onClick={onExit}>🏠</button></span>
      </div>

      <div className={`qg-pot ${pulse ? 'pulse' : ''}`} key={`pot-${pulse}`} data-pot-meter={g.pot}>
        <div className="qg-pot-label">🍺 {t('gate.qPot')}</div>
        <div className="qg-pot-row"><span className="qg-pot-num" data-pot-num>{g.pot}</span><span className="qg-pot-unit">{t('gate.qSips', { n: g.pot })}</span></div>
        <div className="qg-pot-bar"><i style={{ width: `${Math.max(8, potPct)}%` }} /></div>
      </div>

      <div className="qg-cards" data-qg-cards>
        <Card card={g.posts?.[0]} deal />
        <div className={`qg-third ${res && res.kind !== 'pass' ? `is-${res.kind}` : ''}`}>
          {g.third ? <Card card={g.third} deal /> : <Card hidden />}
        </div>
        <Card card={g.posts?.[1]} deal />
      </div>

      {g.phase === 'bet' && (
        <div className="qg-bet" data-qg-bet>
          <div className="qg-bet-label">{t('gate.qBetLabel')}</div>
          <div className="qg-bet-row">
            <button type="button" className="mode-btn" data-act="bet-minus" aria-label="-1" disabled={g.bet <= 1} onClick={() => setG((s) => setBet(s, s.bet - 1))}>−</button>
            <b className="qg-bet-num" data-bet-num>{g.bet}</b>
            <button type="button" className="mode-btn" data-act="bet-plus" aria-label="+1" disabled={g.bet >= g.pot} onClick={() => setG((s) => setBet(s, s.bet + 1))}>+</button>
            <button type="button" className="mode-btn qg-bet-pot" data-act="bet-pot" onClick={() => setG((s) => setBet(s, s.pot))}>{t('gate.qAllPot')}</button>
          </div>
          <div className="qg-actions">
            <button type="button" className="btn btn-primary qg-shoot" data-act="shoot" onClick={() => setG((s) => shoot(s))}>🎯 {t('gate.qShoot')}</button>
            <button type="button" className="btn btn-ghost qg-pass" data-act="pass" onClick={() => setG((s) => passHand(s))}>✋ {t('gate.qPass')}</button>
          </div>
        </div>
      )}

      {res && stamp && (
        <div className={`qg-result tone-${stamp.tone}`} data-qg-result={res.kind} role="status">
          <div className={`qr-stamp qg-stamp ${stamp.tone}`} data-qg-stamp>{stamp.big}</div>
          <div className="qg-line">
            <span>{stamp.line}</span>
            <ThaiPronounceButton text={`${stamp.head} ${stamp.thai}`} />
          </div>
          {res.potAfter !== res.potBefore && (
            <div className="qg-pot-change" data-pot-change>{t('gate.qPot')}: {res.potBefore} → <b>{res.potAfter}</b></div>
          )}
          <button type="button" className="btn btn-primary qg-next" data-act="pass-phone" onClick={next}>{t('gate.qPassPhone')} ➡️</button>
        </div>
      )}
    </div>
  );
}
