'use client';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '@/components/i18n/LanguageProvider';
import FullscreenButton from '@/components/party/FullscreenButton';
import StarBadge from '@/components/party/StarBadge';
import { Face } from '@/components/party/pics';
import SymbolIcon, { SYMBOL_COLORS } from './SymbolIcon';
import DiceTray from './DiceTray';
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
  assignDrink,
  finishSpin,
  endGame,
} from '@/lib/nam-tao-pu-pla/engine';

const WHEEL_COLORS = ['#ff5fcf', '#9b5cff', '#3ad1ff', '#ffb340', '#7ee081', '#ff6b6b', '#ffd166', '#4dd4ac', '#c77dff', '#f78c6b'];

export default function NamTaoBoard({ game, SpinWheel, fs, onFinish }) {
  const { t } = useI18n();
  const [state, setState] = useState(() => createNamTaoGame({ players: game.players, rounds: game.rounds }));
  const [rollId, setRollId] = useState(0);
  const timerRef = useRef(null);
  const finishedRef = useRef(false);

  const roller = rollerName(state);
  const round = roundNumber(state);
  const total = totalTurns(state);

  useEffect(() => () => clearTimeout(timerRef.current), []);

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
    <div className="ntp-board" data-namtao-board data-phase={state.phase} data-roller={roller} data-matches={state.phase === 'result' || state.phase === 'wheel' ? state.matches : ''}>
      <div className="ntp-topbar">
        <span className="ntp-round" data-round>
          {state.rounds > 0 ? t('ntp.roundOf', { n: round, total: state.rounds }) : t('ntp.roundN', { n: round })}
          <small> · {Math.min(state.turn + 1, Number.isFinite(total) ? total : state.turn + 1)}{Number.isFinite(total) ? `/${total}` : ''}</small>
        </span>
        <span className="row-tight">
          <FullscreenButton fs={fs} compact />
          <button type="button" className="icon-btn compact" data-act="end-game" onClick={() => setState((s) => endGame(s))}>
            🏁 {t('ntp.endGame')}
          </button>
        </span>
      </div>

      <div className="ntp-turn" data-turn-banner>
        <span className="ntp-turn-face"><Face name={roller} emoji="🎲" size={40} /></span>
        <span className="ntp-turn-text">
          <small>{t('ntp.turnOf')}</small>
          <b>{roller}</b>
          {game.star?.player === roller && <StarBadge label={game.star.label} />}
        </span>
      </div>

      {state.phase !== 'wheel' && (
        <>
          <DiceTray
            rollId={rollId}
            dice={state.dice}
            rolling={state.phase === 'rolling'}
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
                  className={`ntp-cell ${on ? 'on' : ''} ${hits ? 'won' : ''}`}
                  data-symbol={sym}
                  aria-pressed={on}
                  disabled={state.phase !== 'pick'}
                  onClick={() => onPick(sym)}
                  style={{ '--cell': SYMBOL_COLORS[sym].bg }}
                >
                  <SymbolIcon symbol={sym} size={62} />
                  <span className="ntp-cell-name">{t(`ntp.sym.${sym}`)}</span>
                  {on && <span className="ntp-pick-badge" aria-hidden="true">✓</span>}
                  {hits > 0 && <span className="ntp-hit-badge" data-hits={hits}>×{hits}</span>}
                </button>
              );
            })}
          </div>

          {state.phase === 'pick' && (
            <>
              <p className="ntp-hint">{state.pick ? t('ntp.tapRoll') : t('ntp.tapPick')}</p>
              <button type="button" className="btn btn-primary ntp-roll-btn" data-act="roll" disabled={!state.pick} onClick={onRoll}>
                🥣 {t('ntp.shakeRoll')}
              </button>
            </>
          )}
          {spinning && <p className="ntp-hint ntp-shaking-text">🥣 {t('ntp.shaking')}</p>}

          {state.phase === 'result' && (
            <div className={`ntp-result ${state.matches === 0 ? 'miss' : `win m${state.matches}`}`} data-result={state.matches} role="status">
              {state.matches === 0 ? (
                <>
                  <div className="ntp-result-title">😿 {t('ntp.noMatch')}</div>
                  <div className="ntp-result-sub">{t('ntp.rollerDrinks', { name: roller })} 🍺</div>
                </>
              ) : (
                <>
                  <div className="ntp-result-title">
                    {state.matches === 1 ? `🎉 ${t('ntp.match1')}` : state.matches === 2 ? `🔥 ${t('ntp.match2')}` : `💎 ${t('ntp.match3')}`}
                  </div>
                  <div className="ntp-result-sub">{t('ntp.spinTimes', { n: state.matches })}</div>
                </>
              )}
              {state.matches === 0 ? (
                <button type="button" className="btn btn-primary" data-act="continue-result" onClick={() => setState((s) => continueFromResult(s))}>
                  {`${t('ntp.nextTurn')} →`}
                </button>
              ) : (
                <div className="ntp-win-choices">
                  <button type="button" className="btn btn-primary" data-act="continue-result" onClick={() => setState((s) => continueFromResult(s))}>
                    🎡 {t('ntp.spinWheel')}
                  </button>
                  <button type="button" className="btn ntp-choose-btn" data-act="drink-choose" onClick={() => setState((s) => chooseDrinkMode(s))}>
                    🍺 {t('ntp.drinkChoose')}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {state.phase === 'wheel' && state.pendingWinner && (
        <div className="ntp-wheel" data-ntp-wheel data-spin-no={state.spinsDone + 1} data-spin-total={state.spinsTotal} data-candidates={candidates.join(',')}>
          <div className="ntp-wheel-progress" data-spin-progress>
            🎡 {t('ntp.spinOf', { i: state.spinsDone + 1, n: state.spinsTotal })}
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
            revealPrefix="🍺 "
            revealExtra={<span className="ntp-wheel-sip"> {t('ntp.drinksSip')}</span>}
            onDone={() => setState((s) => finishSpin(s))}
            attrs={{ 'data-ntp-spin': true }}
          />
        </div>
      )}

      {state.phase === 'choose' && (
        <div className="ntp-choose" data-ntp-choose data-pick-no={(state.picksDone || 0) + 1} data-pick-total={state.matches}>
          <div className="ntp-result-title">🍺 {t('ntp.chooseTitle', { name: roller })}</div>
          <div className="ntp-wheel-progress" data-choose-progress>
            {t('ntp.chooseOf', { i: (state.picksDone || 0) + 1, n: state.matches })}
          </div>
          {(state.chosenDrinks || []).length > 0 && (
            <p className="ntp-wheel-prev" data-chosen-drinks>
              {state.chosenDrinks.map((w, i) => <span key={i}>🍺 {w}</span>)}
            </p>
          )}
          <div className="ntp-choose-grid">
            {candidates.map((n) => (
              <button key={n} type="button" className="btn ntp-choose-player" data-choose-player={n} onClick={() => setState((s) => assignDrink(s, n))}>
                {n} <span aria-hidden="true">🍺</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <details className="ntp-score" data-scoreboard>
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
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}
