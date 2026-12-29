'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useI18n } from '@/components/i18n/LanguageProvider';
import { t as tCore, normalizeLangs, tk } from '@/lib/i18n/index.js';
import { hintText } from '@/lib/i18n/content.js';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import Confetti from '@/components/play/Confetti';
import Card from './Card';
import Drama from './Drama';
import LuckWheel from './LuckWheel';
import {
  createQuickGate, dealHand, guessCard, glassesOf, GLASS_SIZE,
  quickDrinkHint, addQuickDecks, quickRng, QUICK_POOL_START, gateHasGoal,
} from '@/lib/dragon-gate/quick';

const TH = ['th'];

function Glass({ fill, i, draining, prefix = 'qg' }) {
  const pct = Math.max(0, Math.min(1, fill / GLASS_SIZE));
  const clip = prefix + '-clip-' + i;
  // tumbler: slightly wider at the top
  return (
    <div className={'qg-glass ' + (fill >= GLASS_SIZE ? 'full' : '') + ' ' + (draining ? 'draining' : '')} data-qg-glass={fill}>
      <svg viewBox="0 0 60 80" aria-hidden="true">
        <defs>
          <clipPath id={clip}><path d="M8 6 L52 6 L47 74 Q47 77 44 77 L16 77 Q13 77 13 74 Z" /></clipPath>
        </defs>
        <path d="M8 6 L52 6 L47 74 Q47 77 44 77 L16 77 Q13 77 13 74 Z" fill="rgba(255,255,255,0.08)" />
        <g clipPath={'url(#' + clip + ')'}>
          <rect className="qg-liquid" x="0" y={74 - 66 * pct} width="60" height={pct > 0 ? 66 * pct + 6 : 0} fill="url(#qg-whiskey)" />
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

// Primary language on top, second language smaller underneath; never break inside a word.
function Stacked({ k, langs, className = '' }) {
  const list = normalizeLangs(langs);
  const texts = list.map((l) => ({ l, text: tCore(k, [l]) })).filter((x, i, a) => a.findIndex((y) => y.text === x.text) === i);
  return (
    <span className={'qg-stack ' + className}>
      {texts.map((x, i) => (
        <span key={x.l} lang={x.l === 'zh' ? 'zh-Hant' : x.l} className={i === 0 ? 'qg-stack-main' : 'qg-stack-sub'}>{i > 0 && k === 'ntp.stampBottoms' ? x.text.replace(/^🔥\s*/u, '') : x.text}</span>
      ))}
    </span>
  );
}

const hintVars = (d) => ({ name: tk('gate.gYou'), n: d.shots });
const hintDrinkKey = (d) => (d.all ? 'gate.everyoneShot' : d.shots > 1 ? 'gate.gYouDrinkShots' : 'gate.gYouDrinkShot');

// v20.4 Dragon Gate Quick Start: guess Miss / Goal / Post, whiskey pool, full-game shoe and drinking hints.
export default function QuickGate({ onExit }) {
  const { t, langs, hint: fmtHint } = useI18n();
  const [g, setG] = useState(() => dealHand(createQuickGate(), quickRng));
  const [shownPool, setShownPool] = useState(QUICK_POOL_START);
  const [dramaHand, setDramaHand] = useState(null);
  const [hintOpen, setHintOpen] = useState(false);
  const res = g.phase === 'result' ? g.result : null;
  const bottoms = !!res && (res.kind === 'bottomsNext' || res.kind === 'bottomsSelf');
  const drama = bottoms && dramaHand === g.hand;

  // Fill: rise to after. Bottoms up: keep the old pool briefly, drain every glass, then refill with 3.
  useEffect(() => {
    if (!res) { setShownPool(g.pool); return undefined; }
    setShownPool(res.poolBefore);
    if (bottoms) {
      const drain = setTimeout(() => setShownPool(0), 700);
      const refill = setTimeout(() => setShownPool(res.poolAfter), 2100);
      return () => { clearTimeout(drain); clearTimeout(refill); };
    }
    const id = setTimeout(() => setShownPool(res.poolAfter), 250);
    return () => clearTimeout(id);
  }, [res, g.pool, bottoms]);

  const next = () => { setDramaHand(null); setG((s) => dealHand(s, quickRng)); };
  const choose = (guess) => {
    const n = guessCard(g, guess, quickRng);
    setG(n);
    if (n.result && (n.result.kind === 'bottomsNext' || n.result.kind === 'bottomsSelf')) setDramaHand(n.hand);
  };
  const takeHint = () => {
    setG(quickDrinkHint(g, quickRng));
    setHintOpen(true);
  };

  const glasses = glassesOf(shownPool);
  const draining = bottoms && shownPool === 0 && res.poolBefore > 0;
  // During the drama, keep the original glasses visible while they drain.
  const dramaGlasses = res && bottoms
    ? glassesOf(shownPool === 0 || shownPool === res.poolBefore ? res.poolBefore : shownPool).map((f) => (shownPool === 0 ? 0 : f))
    : [];

  const hintDrink = (d) => t(hintDrinkKey(d), d.all ? undefined : hintVars(d));
  const hintThai = (d) => [
    tCore(hintDrinkKey(d), TH, d.all ? undefined : hintVars(d)),
    d.info ? hintText(d.info, TH, tCore) : '',
  ].filter(Boolean).join(' ');

  let stamp = null;
  if (res) {
    if (res.kind === 'add') stamp = { tone: 'win', big: '🥃 ' + t('gate.gCorrect'), line: t('gate.gAdd'), thai: tCore('gate.gCorrect', TH) + ' ' + tCore('gate.gAdd', TH) };
    else if (res.kind === 'sip') stamp = { tone: 'out', big: '❌ ' + t('gate.gWrong'), line: t('gate.gSip'), thai: tCore('gate.gWrong', TH) + ' ' + tCore('gate.gSip', TH) };
    else {
      const key = res.kind === 'bottomsNext' ? 'gate.gBottomsNext' : 'gate.gBottomsSelf';
      stamp = { tone: 'post', big: '💥 ' + t('gate.gPost'), line: t(key, { n: res.bottoms }), thai: tCore('gate.gPost', TH) + ' ' + tCore(key, TH, { n: res.bottoms }) };
    }
  }

  const hints = g.hints || [];
  const shownHints = hintOpen ? hints.slice(0, -1) : hints;
  const visibleHints = shownHints.slice(-2);
  const whoKey = res?.kind === 'bottomsNext' ? 'gate.gNextPlayer' : 'ntp.you';

  const dramaContent = drama ? (
    <>
              <span className="qg-drama-flash" aria-hidden="true" />
              <Confetti />
              <span className="qg-drama-who" data-qg-drama-who={res.who}><Stacked k={whoKey} langs={langs} /></span>
              <span className="dg-drama-word qg-drama-word" data-drama-word><Stacked k="ntp.stampBottoms" langs={langs} /></span>
              <span className="qg-glasses qg-drama-glasses">
                {dramaGlasses.map((f, i) => <Glass key={i} i={i} fill={f} draining={draining} prefix="qgd" />)}
              </span>
              <span className="qg-drama-pron"><ThaiPronounceButton text={tCore(whoKey, TH) + ' ' + tCore('ntp.bottomsUp', TH)} /></span>
    </>
  ) : null;
  return (
    <div className={'qg-stage ' + (drama ? 'qg-shake' : '')} data-quick-gate={g.phase} data-pool={g.pool} data-hand={g.hand} data-glasses={glassesOf(g.pool).length} data-decks={g.decks}>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <defs><linearGradient id="qg-whiskey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbbf24" /><stop offset="1" stopColor="#b45309" /></linearGradient></defs>
      </svg>
      <div className="topbar">
        <Link className="icon-btn" href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>← {t('nav.games')}</Link>
        <h2>🃏 {t('game.gate')}</h2>
        <span className="row-tight"><button type="button" className="icon-btn" data-act="quick-end" onClick={onExit}>🏠</button></span>
      </div>

      <div className={'qg-pool ' + (res?.kind === 'add' ? 'added ' : '') + (draining ? 'emptied ' : '') + (visibleHints.length ? 'compact' : '')} data-qg-pool={g.pool}>
        <div className="qg-pot-label">
          🥃 {t('gate.gPool')}: <b data-pool-num>{g.pool}</b>
          <span className="qg-shoe" data-qg-shoe={g.shoe.length}>🎴 {g.shoe.length}</span>
        </div>
        <div className={'qg-glasses n-' + Math.min(6, glasses.length)} data-qg-glasses={glasses.length}>
          {glasses.map((f, i) => <Glass key={i} i={i} fill={f} draining={draining} />)}
        </div>
      </div>

      {g.phase !== 'decks' && (
        <div className="qg-cards" data-qg-cards key={'cards-' + g.hand}>
          <Card card={g.posts?.[0]} deal />
          <div className={'qg-third ' + (res ? (res.kind === 'add' ? 'is-win' : 'is-out') : '')}>
            {g.third ? <Card card={g.third} deal /> : <Card hidden />}
          </div>
          <Card card={g.posts?.[1]} deal />
        </div>
      )}

      {g.phase === 'guess' && (
        <div className="qg-bet qg-guess" data-qg-guess>
          {visibleHints.length > 0 && (
            <ul className="dg-hints qg-hints" data-hints={shownHints.length}>
              {visibleHints.map((h) => (
                <li key={h.seq} data-hint-id={h.id}>
                  <div className="qg-hint-body">
                    <span>🥃 {hintDrink(h)}</span>
                    {h.info ? <b data-hint-text>💡 {fmtHint(h.info)}</b> : <i>{t('gate.noHint')}</i>}
                  </div>
                  <ThaiPronounceButton text={hintThai(h)} />
                </li>
              ))}
            </ul>
          )}
          <div className="qg-guess-actions">
            <button type="button" className="btn btn-ghost dg-hint-btn" data-act="hint" disabled={hintOpen} onClick={takeHint}>🍺 {t('gate.getDrinkHint')}</button>
          </div>
          <div className="qg-bet-label">{t('gate.gGuessLabel')}</div>
          {!gateHasGoal(g.posts[0], g.posts[1]) && <div className="qg-no-goal" data-qg-no-goal>{t('gate.gNoGoal')}</div>}
          <div className="qg-guess-row">
            {[['miss', '🚫', 'gate.gMiss'], ['goal', '⚽', 'gate.gGoal'], ['post', '🥅', 'gate.gPost']].map(([id, icon, key]) => (
              <button key={id} type="button" className={'btn qg-guess-btn ' + id + (id === 'goal' && !gateHasGoal(g.posts[0], g.posts[1]) ? ' unavailable' : '')} data-guess={id} disabled={hintOpen || (id === 'goal' && !gateHasGoal(g.posts[0], g.posts[1]))} onClick={() => choose(id)}>
                <span className="qg-guess-icon" aria-hidden="true">{icon}</span>
                <Stacked k={key} langs={langs} />
              </button>
            ))}
          </div>
        </div>
      )}

      {g.phase === 'decks' && (
        <div className="dg-controls dg-out qg-out" data-controls="decks" role="alert">
          <div className="dg-out-big">🃏 {t('gate.outOfCards')}</div>
          <p className="count" style={{ textAlign: 'center' }}>{t('gate.outOfCardsBody')}</p>
          <div className="section">
            <button type="button" className="btn btn-primary" data-act="add-decks" onClick={() => setG((s) => addQuickDecks(s, quickRng))}>➕ {t('gate.addDecks', { n: g.decks })}</button>
          </div>
          <div className="section" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-ghost" data-act="decks-end" onClick={onExit}>🏁 {t('gate.endGame')}</button>
          </div>
        </div>
      )}

      {res && stamp && (
        <div className={'qg-result tone-' + stamp.tone} data-qg-result={res.kind} data-outcome={res.outcome} data-guess={res.guess} role="status">
          <div className={'qr-stamp qg-stamp ' + stamp.tone} data-qg-stamp>{stamp.big}</div>
          <div className="qg-line">
            <span>{stamp.line}</span>
            <ThaiPronounceButton text={stamp.thai} />
          </div>
          <button type="button" className="btn btn-primary qg-next" data-act="pass-phone" onClick={next}>{t('gate.qPassPhone')} ➡️</button>
        </div>
      )}

      {hintOpen && g.drink && typeof document !== 'undefined' && createPortal(
        <div className="qg-hint-overlay" data-controls="drink-spin">
          <LuckWheel key={g.drink.seq} slices={g.drink.slices} winner={g.drink.id} kind="drink"
            title={'🍺 ' + t('gate.getDrinkHint')} onDone={() => setHintOpen(false)} autoScroll={false}
            revealExtra={<>
              <span data-hint-drink>🥃 {hintDrink(g.drink)}</span>
              {g.drink.info ? <b data-hint-text>💡 {fmtHint(g.drink.info)}</b> : <i>{t('gate.noHint')}</i>}
            </>}
            revealAside={<div className="qg-wheel-pron"><ThaiPronounceButton text={hintThai(g.drink)} /></div>} />
        </div>,
        document.body,
      )}

      {drama && typeof document !== 'undefined' && createPortal(
        <Drama outcome={res.kind === 'bottomsNext' ? 'x2' : 'x3'} card={g.third} onContinue={() => setDramaHand(null)} custom={{ kind: res.kind, content: dramaContent }} />,
        document.body)}
    </div>
  );
}
