'use client';
import { useEffect } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useI18n } from '@/components/i18n/LanguageProvider';
import StarBadge from '@/components/party/StarBadge';
import EndWheel from '@/components/party/EndWheel';
import { computeTitles, finalOrder } from '@/lib/nam-tao-pu-pla/engine';

const Confetti = dynamic(() => import('@/components/play/Confetti'), { ssr: false });

const TITLE_ICON = { lucky: '🍀', magnet: '🍺', jackpot: '💎', streak: '🔥', sober: '🧊' };

export default function NamTaoResults({ game, state, end, busy, onAgain, onPlayers }) {
  const { t } = useI18n();
  const { rows, titles } = computeTitles(state);
  const order = finalOrder(state);
  const ranked = order.map((n) => rows.find((r) => r.name === n));
  const fewest = Math.min(...rows.map((r) => r.sips));
  const champs = rows.filter((r) => r.sips === fewest).map((r) => r.name);

  // v19: stay at the top of the results — never auto-scroll down to the Party Star wheel.
  useEffect(() => {
    const toTop = () => {
      try { window.scrollTo({ top: 0, left: 0, behavior: 'instant' }); } catch { window.scrollTo(0, 0); }
    };
    toTop();
    const ids = [requestAnimationFrame(toTop), setTimeout(toTop, 80), setTimeout(toTop, 300)];
    return () => { cancelAnimationFrame(ids[0]); clearTimeout(ids[1]); clearTimeout(ids[2]); };
  }, []);

  return (
    <div className="ntp-results" data-namtao-results>
      <div className="champion" data-champion={champs.join(',')}>
        <div className="crown" aria-hidden="true">🏆</div>
        <div className="champ-name">
          {champs.map((w, i) => (
            <span key={w}>
              {i > 0 ? ' & ' : ''}{w}
              {game.star?.player === w && <StarBadge label={game.star.label} />}
            </span>
          ))}
        </div>
        <div className="champ-title">{t('ntp.fewestSips')}</div>
      </div>

      <div className="ntp-final" data-namtao-stats>
        {ranked.map((r, i) => (
          <div key={r.name} className={`ntp-final-row ${champs.includes(r.name) ? 'win' : ''}`} data-final-row={r.name}>
            <div className="ntp-final-head">
              <span className="ntp-final-place">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</span>
              <b>{r.name}</b>
              {game.star?.player === r.name && <StarBadge label={game.star.label} />}
            </div>
            <div className="ntp-final-nums">
              <span>🍺 {t('ntp.sips')}: <b>{r.sips}</b></span>
              <span>🎯 {t('ntp.matches')}: <b>{r.matches}</b></span>
              <span>💎 {t('ntp.triples')}: <b>{r.triples}</b></span>
              <span>🔥 {t('ntp.bestStreak')}: <b>{r.bestStreak}</b></span>
              {state.penaltyMode === 'multiplier' && <span data-bottoms={r.bottoms || 0}>🥛 {t('ntp.bottomsUp')}: <b>{r.bottoms || 0}</b></span>}
            </div>
            {(titles[r.name] || []).length > 0 && (
              <div className="ntp-final-titles" data-titles={titles[r.name].join(',')}>
                {titles[r.name].map((id) => (
                  <span key={id} className="ntp-title-chip">{TITLE_ICON[id]} {t(`ntp.title.${id}`)}</span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <EndWheel end={end} label={game.star?.label} autoScroll={false} />
      <Confetti />

      <div className="section row">
        <button className="btn btn-primary" data-act="rematch" disabled={busy} onClick={onAgain}>
          {t('ntp.playAgain')}
        </button>
        <button className="btn btn-ghost" data-act="new-players" onClick={onPlayers}>
          {t('ntp.players')}
        </button>
        <Link className="btn btn-ghost" href="/" data-act="home">🏠 {t('nav.games')}</Link>
      </div>
    </div>
  );
}
