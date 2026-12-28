'use client';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/i18n/LanguageProvider';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import PartyFx from './PartyFx';
import { t as tCore, romanizeThai } from '@/lib/i18n/index.js';
import { tk } from '@/lib/i18n/index.js';
import StarBadge from '@/components/party/StarBadge';
import { Face } from '@/components/party/pics';
import SymbolIcon, { SYMBOL_COLORS } from './SymbolIcon';
import DiceTray3D from './DiceTray3D';
import QuickSpin, { SeatRing } from './QuickSpin';
import {
  SYMBOLS,
  createNamTaoGame,
  rollerName,
  roundNumber,
  totalTurns,
  wheelCandidates,
  pickSymbol,
  rollTurn,
  revealTurn,
  continueFromResult,
  chooseDrinkMode,
  missTier,
  assignDrink,
  finishSpin,
  endGame,
  rollerIndex,
  winPenalty,
  startQuickSpin,
  finishQuickSpin,
} from '@/lib/nam-tao-pu-pla/engine';

const WHEEL_COLORS = ['#ff5fcf', '#9b5cff', '#3ad1ff', '#ffb340', '#7ee081', '#ff6b6b', '#ffd166', '#4dd4ac', '#c77dff', '#f78c6b'];

export default function NamTaoBoard({ game, SpinWheel, fs, onFinish, onHome }) {
  const quick = !!game.quick;
  const { t, langs } = useI18n();
  // v19.9 exception: the 6 icon tiles keep the inline English pronunciation of their Thai name.
  const tileName = (sym) => {
    const list = langs || [];
    if (!list.includes('th')) return t(`ntp.sym.${sym}`);
    const thName = tCore(`ntp.sym.${sym}`, ['th']);
    const pron = romanizeThai(thName);
    return list.map((l) => (l === 'th' ? `${thName} (${pron})` : tCore(`ntp.sym.${sym}`, [l]))).filter((x, i, a) => a.indexOf(x) === i).join(' / ');
  };
  const [state, setState] = useState(() => createNamTaoGame({ players: game.players, rounds: game.rounds }));
  const [scoreOpen, setScoreOpen] = useState(false);
  const [rollId, setRollId] = useState(0);
  const timerRef = useRef(null);
  // v20.0: brief punchy confirmation after Drink & Choose picks a drinker
  const [chooseFlash, setChooseFlash] = useState(null);
  const flashTimer = useRef(null);
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  function pickDrinker(nm) {
    if (chooseFlash) return;
    setChooseFlash(nm);
    flashTimer.current = setTimeout(() => {
      setState((st) => assignDrink(st, nm));
      setChooseFlash(null);
    }, 950);
  }
  const finishedRef = useRef(false);

  const roller = rollerName(state);
  const round = roundNumber(state);
  const total = totalTurns(state);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  // v19.5: lock page scroll while the active board is mounted.
  useEffect(() => {
    const html = document.documentElement, body = document.body;
    const prev = [html.style.overflow, body.style.overflow, html.style.overscrollBehavior, body.style.overscrollBehavior];
    html.style.overflow = 'hidden'; body.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none'; body.style.overscrollBehavior = 'none';
    try { window.scrollTo(0, 0); } catch {}
    return () => {
      [html.style.overflow, body.style.overflow, html.style.overscrollBehavior, body.style.overscrollBehavior] = prev;
    };
  }, []);

  // v19.7 unified rule: 1 match → 1×1 sip, 2 matches → 2× bottoms up, 3 matches → everyone except the roller bottoms up.
  const pen = winPenalty(state);
  const penText = pen.bottomsUp ? t('ntp.bottomsUpLong') : pen.sips === 1 ? t('ntp.sip1') : t('ntp.sipsN', { n: pen.sips });
  // nested translations are passed as tk(...) so each language is resolved separately (no double bilingual join)
  const penTk = pen.bottomsUp ? tk('ntp.bottomsUpLong') : pen.sips === 1 ? tk('ntp.sip1') : tk('ntp.sipsN', { n: pen.sips });
  const eachTk = state.matches === 2 ? tk('ntp.eachPen', { p: penTk }) : penTk;

  // v19.9: pure Thai text of the result + drinking call, for the ? pronunciation popup
  const TH = ['th'];
  const penTh = pen.bottomsUp ? tCore('ntp.bottomsUpLong', TH) : pen.sips === 1 ? tCore('ntp.sip1', TH) : tCore('ntp.sipsN', TH, { n: pen.sips });
  const eachTh = state.matches === 2 ? tCore('ntp.eachPen', TH, { p: penTh }) : penTh;
  // v20.1 miss tiers: single → 1 sip, double → 2 sips, wrong triple → roller bottoms up
  const missKind = state.matches === 0 ? (state.missKind || missTier(state.dice).missKind) : null;
  const missLine = (th) => {
    const tr = th ? (k, v) => tCore(k, TH, v) : (k, v) => t(k, v);
    if (missKind === 'double') return quick ? tr('ntp.missDoubleQuick') : tr('ntp.missDouble', { name: roller });
    if (missKind === 'triple') return quick ? tr('ntp.missTripleQuick') : tr('ntp.missTriple', { name: roller });
    return quick ? tr('ntp.rollerDrinksQuick') : `${tr('ntp.noMatch')} ${tr('ntp.rollerDrinks', { name: roller })}`;
  };
  const resultThai = state.matches === 0
    ? missLine(true)
    : state.matches >= 3
      ? `${tCore('ntp.tripleJackpot', TH)} ${quick ? tCore('ntp.tripleAllQuick', TH) : tCore('ntp.tripleAll', TH, { name: roller })}`
      : `${state.matches === 1 ? tCore('ntp.match1', TH) : tCore('ntp.match2', TH)} ${tCore('ntp.spinsPenalty', TH, { n: state.spinsTotal, p: eachTh })}`;
  const wheelThai = (winner) => `${winner} ${pen.sips === 1 && !pen.bottomsUp ? tCore('ntp.drinksSip', TH) : tCore('ntp.drinksPen', TH, { p: penTh })}`;

  useEffect(() => {
    if (state.phase === 'over' && !finishedRef.current) {
      finishedRef.current = true;
      onFinish(state);
    }
  }, [state, onFinish]);

  function onPick(sym) {
    if (state.phase !== 'pick') return;
    setState((s) => pickSymbol(s, sym));
  }

  function onRoll() {
    if (state.phase !== 'pick' || !state.pick) return;
    setState((s) => rollTurn(s, null, !!game.k && rollerName(s) === game.k, game.f || null));
    setRollId((k) => k + 1);
    // Safety fallback only; the tray reports when all 3 dice have settled.
    timerRef.current = setTimeout(() => setState((s) => revealTurn(s)), 4200);
  }

  const handleSettled = () => {
    clearTimeout(timerRef.current);
    setState((s) => revealTurn(s));
  };

  const candidates = wheelCandidates(state);
  const spinning = state.phase === 'rolling';
  const showDice = state.phase === 'rolling' || state.phase === 'result' || state.phase === 'wheel' || state.phase === 'choose';

  return (
    <div className="ntp-board ntp-locked" data-namtao-board data-penalty-kind={pen.kind} data-quick={quick ? '1' : '0'} data-phase={state.phase} data-roller={roller} data-matches={state.phase === 'result' || state.phase === 'wheel' ? state.matches : ''}>
      <div className="ntp-topbar">
        <span className="ntp-round" data-round>
          {state.rounds > 0 ? t('ntp.roundOf', { n: round, total: state.rounds }) : t('ntp.roundN', { n: round })}
          <small> · {Math.min(state.turn + 1, Number.isFinite(total) ? total : state.turn + 1)}{Number.isFinite(total) ? `/${total}` : ''}</small>
        </span>
        <span className="row-tight">
          {!quick && <button type="button" className="icon-btn compact" data-act="open-score" aria-label={t('ntp.scoreboard')} onClick={() => setScoreOpen(true)}>📊</button>}
          <button type="button" className="icon-btn compact ntp-end-btn" data-act="end-game" aria-label={quick ? t('ntp.endHome') : t('ntp.endGame')} title={quick ? t('ntp.endHome') : t('ntp.endGame')} onClick={() => { if (quick && onHome) onHome(); else setState((s) => endGame(s)); }}>
            {quick ? '🏠' : '🏁'} <span className="ntp-end-label">{t('ntp.endShort')}</span>
          </button>
        </span>
      </div>

      <div className="ntp-turn" data-turn-banner>
        <span className="ntp-turn-face">{quick ? <span className="qs-turn-seat" aria-hidden="true">{rollerIndex(state) + 1}</span> : <Face name={roller} emoji="🎲" size={40} />}</span>
        <span className="ntp-turn-text">
          <small>{t('ntp.turnOf')}</small>
          <b>{quick ? t('ntp.seatN', { n: rollerIndex(state) + 1 }) : roller}</b>
          {game.star?.player === roller && <StarBadge label={game.star.label} />}
        </span>
      </div>

      {state.phase !== 'wheel' && (
        <>
          <DiceTray3D
            rollId={rollId}
            dice={state.dice}
            rolling={state.phase === 'rolling'}
            armed={state.phase === 'pick' && !!state.pick}
            onShakeRoll={onRoll}
            prompt={t('ntp.dragShake')}
            moreHint={t('ntp.shakeMore')}
            highlight={!spinning && showDice ? state.pick : null}
            onSettled={handleSettled}
          />

          <div className="ntp-mat" data-mat role="group" aria-label={t('ntp.matLabel')}>
            {SYMBOLS.map((sym) => {
              const on = state.pick === sym;
              const hits = !spinning && showDice ? (state.dice || []).filter((d) => d === sym).length : 0;
              return (
                <button
                  key={sym}
                  type="button"
                  className={`ntp-cell ${on ? 'on' : ''} ${hits ? `won hit-${Math.min(hits, 3)}` : ''}`}
                  data-symbol={sym}
                  aria-pressed={on}
                  disabled={state.phase !== 'pick'}
                  onClick={() => onPick(sym)}
                  style={{ '--cell': SYMBOL_COLORS[sym].bg }}
                >
                  <SymbolIcon symbol={sym} size={62} />
                  <span className="ntp-cell-name" data-tile-name>{tileName(sym)}</span>
                  {on && <span className="ntp-pick-badge" aria-hidden="true">✓</span>}
                  {hits > 0 && <span className="ntp-hit-badge" data-hits={hits}>×{hits}</span>}
                </button>
              );
            })}
          </div>

          {state.phase === 'pick' && (
            <p className="ntp-hint" data-pick-hint>{state.pick ? `👆 ${t('ntp.dragShake')}` : t('ntp.tapPick')}</p>
          )}
          {spinning && <p className="ntp-hint ntp-shaking-text">🥣 {t('ntp.shaking')}</p>}

          {state.phase === 'result' && (() => {
            const m = state.matches;
            const tier = m >= 3 ? 3 : m;
            const rollerLabel = quick ? t('ntp.seatN', { n: rollerIndex(state) + 1 }) : roller;
            const stamp = tier === 0
              ? (missKind === 'triple' ? t('ntp.stampBottoms') : missKind === 'double' ? t('ntp.stampSips2') : t('ntp.stampSip'))
              : tier === 1
                ? (pen.sips === 1 && !pen.bottomsUp ? t('ntp.stampSpinSip') : `🎡 ${t('ntp.spinsPenalty', { n: state.spinsTotal, p: eachTk })}`)
                : tier === 2
                  ? (pen.bottomsUp && state.spinsTotal === 2 ? t('ntp.stampDouble') : `⚡ ${t('ntp.spinsPenalty', { n: state.spinsTotal, p: eachTk })}`)
                  : t('ntp.stampTriple');
            const stampTone = tier === 0 ? (missKind === 'triple' ? 'fire' : missKind === 'double' ? 'double' : 'sip') : tier === 1 && !pen.bottomsUp ? 'spin' : 'fire';
            return (
            <div className={`ntp-result ntp-hero h${tier} ${m === 0 ? 'miss' : `win m${m}`} ${m === 0 ? `miss-${missKind}` : ''}`} data-result={m} data-hit-hero={tier} data-miss-kind={m === 0 ? missKind : undefined} role="status">
              {tier === 0 && missKind === 'triple' && <PartyFx count={24} fiery />}
              {tier >= 2 && <PartyFx count={tier === 3 ? 30 : 22} fiery={tier === 3} />}
              {tier === 3 && <span className="ntp-holo" aria-hidden="true" />}
              <div className="ntp-hero-main">
                <div className="ntp-hit-stamp" data-hit-stamp={tier} aria-label={`${tier}`}>
                  {tier === 0 && missKind === 'triple' && <span className="ntp-stamp-flame" aria-hidden="true">💀</span>}
                  {tier === 0 && missKind === 'double' && <span className="ntp-stamp-flame" aria-hidden="true">🍺🍺</span>}
                  {tier === 2 && <span className="ntp-stamp-flame" aria-hidden="true">🔥</span>}
                  {tier === 3 && <span className="ntp-stamp-flame" aria-hidden="true">💎</span>}
                  <b>×{tier}</b>
                </div>
                <div className="ntp-hero-text">
                  {tier === 0 ? (
                    <div className="ntp-result-title">😿 {t('ntp.noMatch')}</div>
                  ) : tier === 3 ? (
                    <div className="ntp-result-title ntp-jackpot" data-triple-jackpot>🎉 {t('ntp.tripleJackpot')}</div>
                  ) : (
                    <div className="ntp-result-title">{tier === 1 ? `🎉 ${t('ntp.match1')}` : `🔥 ${t('ntp.match2')}`}</div>
                  )}
                  <div className={`ntp-pen-stamp tone-${stampTone}`} data-pen-stamp={stampTone} {...(tier === 0 ? {} : { 'data-penalty-sub': '', 'data-spins': tier === 3 ? 0 : state.spinsTotal })}>
                    <span>{stamp}</span>
                    <ThaiPronounceButton text={resultThai} />
                  </div>
                  <div className="ntp-result-sub ntp-hero-who" data-hero-who>
                    {tier === 0
                      ? <>👉 <b>{missLine(false)}</b></>
                      : tier === 3
                        ? <b>{quick ? t('ntp.tripleAllQuick') : t('ntp.tripleAll', { name: roller })}</b>
                        : <span className="ntp-hero-roller">{quick ? '' : `🎲 ${rollerLabel}`}</span>}
                  </div>
                </div>
              </div>
              {m === 0 || m >= 3 ? (
                <button type="button" className="btn btn-primary" data-act="continue-result" onClick={() => setState((s) => continueFromResult(s))}>
                  {quick || m >= 3 ? `${t('ntp.nextRoller')} →` : `${t('ntp.nextTurn')} →`}
                </button>
              ) : (
                <div className="ntp-win-choices">
                  <button type="button" className="btn btn-primary" data-act="continue-result" onClick={() => setState((s) => (quick ? startQuickSpin(s) : continueFromResult(s)))}>
                    🎡 {quick ? t('ntp.spinForDrinker') : t('ntp.spinWheel')}
                  </button>
                  <button type="button" className="btn ntp-choose-btn" data-act="drink-choose" onClick={() => setState((s) => chooseDrinkMode(s))}>
                    🍺 {quick ? t('ntp.drinkPoint') : t('ntp.drinkChoose')}
                  </button>
                </div>
              )}
            </div>
            );
          })()}
        </>
      )}

      {(state.phase === 'wheel' || state.phase === 'choose') && (
        <div className="ntp-overlay" data-ntp-overlay={state.phase}>
          <div className="ntp-overlay-card">
      {state.phase === 'wheel' && quick && state.pendingQuick && (
        <QuickSpin
          key={`${state.turn}-${state.spinsDone}`}
          n={state.players.length}
          rollerSeat={rollerIndex(state)}
          spin={state.pendingQuick}
          spinNo={state.spinsDone + 1}
          spinTotal={state.spinsTotal}
          prev={state.spinWinners}
          penaltyText={penText}
          penThai={penTh}
          bottomsUp={!!pen.bottomsUp}
          stampText={pen.bottomsUp ? t('ntp.stampBottoms') : pen.sips === 1 ? t('ntp.stampSip') : t('ntp.stampSipsN', { n: pen.sips })}
          onDone={() => setState((s) => finishQuickSpin(s))}
        />
      )}

      {state.phase === 'wheel' && !quick && state.pendingWinner && (
        <div className="ntp-wheel" data-ntp-wheel data-spin-no={state.spinsDone + 1} data-spin-total={state.spinsTotal} data-candidates={candidates.join(',')}>
          <div className="ntp-wheel-progress" data-spin-progress>
            🎡 <span data-spin-penalty>{t('ntp.spinOf', { i: state.spinsDone + 1, n: state.spinsTotal })} · {penText}</span>
          </div>
          {state.spinWinners.length > 0 && (
            <p className="ntp-wheel-prev" data-prev-winners>
              {state.spinWinners.map((w, i) => <span key={i}>🍺 {w}</span>)}
            </p>
          )}
          <SpinWheel
            key={`${state.turn}-${state.spinsDone}`}
            slices={candidates.map((n, i) => ({ id: n, label: n, color: WHEEL_COLORS[i % WHEEL_COLORS.length] }))}
            winnerId={state.pendingWinner}
            title={<>🎯 {t('ntp.wheelTitle', { name: roller })}</>}
            kind="namtao"
            revealPrefix=""
            revealClass={`ntp-spot ${pen.bottomsUp ? 'fire' : 'sip'}`}
            revealContent={(win) => (
              <span className={`ntp-spot-card ${pen.bottomsUp ? 'fire' : 'sip'}`} data-drinker-spotlight={pen.bottomsUp ? 'bottoms' : 'sip'}>
                <PartyFx count={pen.bottomsUp ? 26 : 14} fiery={pen.bottomsUp} />
                <span className="ntp-spot-avatar"><Face name={win.label} emoji="🍺" size={64} /></span>
                <span className="ntp-spot-name" data-spot-name>{win.label}</span>
                <span className="ntp-spot-drinks">{t('ntp.drinksStamp')}</span>
                <span className={`ntp-pen-stamp tone-${pen.bottomsUp ? 'fire' : 'sip'}`} data-wheel-penalty>{pen.bottomsUp ? t('ntp.stampBottoms') : pen.sips === 1 ? t('ntp.stampSip') : t('ntp.stampSipsN', { n: pen.sips })}</span>
              </span>
            )}
            revealAside={<ThaiPronounceButton text={wheelThai(state.pendingWinner)} />}
            onDone={() => setState((s) => finishSpin(s))}
            attrs={{ 'data-ntp-spin': true }}
          />
        </div>
      )}

      {state.phase === 'choose' && chooseFlash && (
        <div className={`ntp-choose-flash ${pen.bottomsUp ? 'fire' : 'sip'}`} data-choose-flash role="status">
          <PartyFx count={pen.bottomsUp ? 26 : 16} fiery={pen.bottomsUp} />
          <div className="ntp-spot-avatar">{quick ? <span className="qs-turn-seat big" aria-hidden="true">{state.players.indexOf(chooseFlash) + 1}</span> : <Face name={chooseFlash} emoji="🍺" size={72} />}</div>
          <div className="ntp-spot-name">{quick ? t('ntp.seatN', { n: state.players.indexOf(chooseFlash) + 1 }) : chooseFlash}</div>
          <div className="ntp-spot-drinks">{t('ntp.drinksStamp')}</div>
          <div className={`ntp-pen-stamp tone-${pen.bottomsUp ? 'fire' : 'sip'}`}>{pen.bottomsUp ? t('ntp.stampBottoms') : pen.sips === 1 ? t('ntp.stampSip') : t('ntp.stampSipsN', { n: pen.sips })}</div>
        </div>
      )}
      {state.phase === 'choose' && (
        <div className="ntp-choose" data-ntp-choose data-pick-no={(state.picksDone || 0) + 1} data-pick-total={state.matches}>
          <div className="ntp-result-title">🍺 {quick ? t('ntp.pointTitle') : t('ntp.chooseTitle', { name: roller })}</div>
          <div className="ntp-wheel-progress" data-choose-progress>
            <span data-choose-penalty>{t('ntp.chooseOf', { i: (state.picksDone || 0) + 1, n: state.matches })} · {penText}</span>
          </div>
          {(state.chosenDrinks || []).length > 0 && (
            <p className="ntp-wheel-prev" data-chosen-drinks>
              {state.chosenDrinks.map((w, i) => <span key={i}>🍺 {w}</span>)}
            </p>
          )}
          {quick ? (
            <div className="qs-point" data-qs-point>
              <SeatRing n={state.players.length} rollerSeat={rollerIndex(state)} dir={null} count={0} hop={0} winnerSeat={-1} stage="point" youLabel={t('ntp.you')} />
              <div className="ntp-choose-grid">
                {state.players.map((nm, i) => (i === rollerIndex(state) ? null : (
                  <button key={nm} type="button" className="btn ntp-choose-player" data-choose-player={nm} onClick={() => pickDrinker(nm)}>
                    {t('ntp.seatN', { n: i + 1 })} <span aria-hidden="true">🍺</span>
                  </button>
                )))}
              </div>
            </div>
          ) : (
          <div className="ntp-choose-grid">
            {candidates.map((n) => (
              <button key={n} type="button" className="btn ntp-choose-player" data-choose-player={n} onClick={() => pickDrinker(n)}>
                {n} <span aria-hidden="true">🍺</span>
              </button>
            ))}
          </div>
          )}
        </div>
      )}

          </div>
        </div>
      )}

      {!quick && scoreOpen && (
        <div className="ntp-overlay" data-ntp-overlay="score" onClick={() => setScoreOpen(false)}>
          <div className="ntp-overlay-card" onClick={(e) => e.stopPropagation()}>
      <details open className="ntp-score" data-scoreboard>
        <summary>📊 {t('ntp.scoreboard')}</summary>
        <div className="ntp-score-grid">
          {state.players.map((n) => {
            const s = state.stats[n];
            return (
              <div key={n} className={`ntp-score-row ${n === roller && state.phase !== 'over' ? 'active' : ''}`} data-score-row={n}>
                <b>{n}</b>
                <span>🍺 {s.sips}</span>
                <span>🎯 {s.matches}</span>
                <span>💎 {s.triples}</span>
                <span>🔥 {s.bestStreak}</span>
                {(s.bottoms || 0) > 0 && <span data-bottoms={s.bottoms || 0}>🥛 {t('ntp.bottomsUp')}: <b>{s.bottoms || 0}</b></span>}
              </div>
            );
          })}
        </div>
      </details>
          <button type="button" className="btn btn-primary" data-act="close-score" onClick={() => setScoreOpen(false)}>{t('ntp.close')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
