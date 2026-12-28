'use client';
import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useI18n } from '@/components/i18n/LanguageProvider';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import { t as tCore } from '@/lib/i18n/index.js';
import StarBadge from '@/components/party/StarBadge';
import EndWheel from '@/components/party/EndWheel';
import { Face } from '@/components/party/pics';

const Confetti = dynamic(() => import('@/components/play/Confetti'), { ssr: false });

export default function HunterResults({ game, results, end, busy, onAgain, onPlayers }) {
  const { t } = useI18n();
  const { rows, winners, drinkers, instantDrinkers } = results;
  const hasWinner = winners.length > 0;
  const lead = hasWinner ? rows.find((r) => r.name === winners[0]) : null;

  // v18.3: stay at the top of the results — never auto-scroll down to the spinning wheel.
  useEffect(() => {
    const toTop = () => {
      try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch { window.scrollTo(0, 0); }
    };
    toTop();
    const ids = [requestAnimationFrame(toTop), setTimeout(toTop, 60), setTimeout(toTop, 250)];
    return () => { cancelAnimationFrame(ids[0]); clearTimeout(ids[1]); clearTimeout(ids[2]); };
  }, []);

  return (
    <div className="hunter-results" data-hunter-results>
      <div className="champion" data-champion={winners.join(',')}>
        <div className="crown" aria-hidden="true">{hasWinner ? '👑' : '🎯'}</div>
        {lead && (
          <div className="champ-animal">
            <Face name={lead.name} emoji={lead.animal?.emoji} size={86} />
          </div>
        )}
        <div className="champ-name">
          {hasWinner
            ? winners.map((w, i) => (
              <span key={w}>
                {i > 0 ? ' & ' : ''}{w}
                {game.star?.player === w && <StarBadge label={game.star.label} />}
              </span>
            ))
            : t('hunter.allOut')}
        </div>
        {hasWinner && (
          <div className="champ-title">
            {winners.length > 1 ? t('hunter.tieWinners') : t('hunter.winnerTitle')}
          </div>
        )}
      </div>

      {drinkers.length > 0 && (
        <div className="drink-call small" data-drink={drinkers.join(',')}>
          <div className="drink-icon" aria-hidden="true">🍺</div>
          <div className="drink-names">{drinkers.map((n) => <b key={n}>{n}</b>)}</div>
          <div className="drink-word">{t('hunter.drinksCall')}<ThaiPronounceButton text={`${drinkers.join(', ')} ${tCore('hunter.drinksCall', ['th'])}`} /></div>
          <div className="count" style={{ marginTop: 4 }}>
            {instantDrinkers.length ? t('hunter.ruleInstant') : t('hunter.fewestDrink')}
          </div>
        </div>
      )}

      <div className="hunter-stats" data-hunter-stats>
        {rows.map((r) => {
          const isWin = winners.includes(r.name);
          const isDrink = drinkers.includes(r.name);
          return (
            <div key={r.name} className={`hunter-stat-row ${isWin ? 'win' : ''} ${isDrink ? 'drink' : ''}`} style={{ borderColor: r.palette?.border }}>
              <div className="hs-head">
                <span className="hs-who">
                  <span className="hs-em">{r.animal?.emoji}</span>
                  <b>{r.name}</b>
                  {game.star?.player === r.name && <StarBadge label={game.star.label} />}
                </span>
                <span className="hs-badges">
                  {isWin && <span className="hs-badge win">{t('hunter.winnerBadge')}</span>}
                  {r.instantDrink
                    ? <span className="hs-badge instant">{t('hunter.instantBadge')}</span>
                    : isDrink && <span className="hs-badge drink">{t('hunter.drinkBadge')}</span>}
                </span>
              </div>
              <div className="hs-nums">
                <span>{r.animal?.babyEmoji || '🐥'} {t('hunter.babies')}: <b>{r.babies}</b></span>
                <span>🛡️ {t('hunter.blocked')}: <b>{r.blocked}</b></span>
                <span>✨ {t('hunter.rescued')}: <b>{r.rescued}</b></span>
              </div>
            </div>
          );
        })}
      </div>

      <EndWheel end={end} label={game.star?.label} autoScroll={false} />
      {hasWinner && <Confetti />}

      <div className="section row">
        <button className="btn btn-primary" data-act="rematch" disabled={busy} onClick={onAgain}>
          {t('hunter.playAgain')}
        </button>
        <button className="btn btn-ghost" data-act="new-players" onClick={onPlayers}>
          {t('hunter.changePlayers')}
        </button>
      </div>
    </div>
  );
}
