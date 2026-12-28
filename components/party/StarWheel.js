'use client';
import { Face } from './pics';
import SpinWheel from './SpinWheel';
import { useI18n } from '@/components/i18n/LanguageProvider';
import { starLabel, t as tCore } from '@/lib/i18n/index.js';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';

const COLORS = ['#ff5fcf', '#9b5cff', '#3ad1ff', '#ffb340', '#7ee081', '#ff6b6b', '#ffd166', '#4dd4ac', '#c77dff', '#f78c6b'];
const TAG = { dare1: '🔥', dare2: '🔥', dare3: '🔥', chicken: '🐔', place1: '🥇', place2: '🥈', place3: '🥉' };

export default function StarWheel({ wheel, label = 'Party Star', onDone, autoScroll = true }) {
  const { t, langs } = useI18n();
  const raw = wheel?.slices || [];
  if (!raw.length || !wheel?.winner) return null;
  const slices = raw.map((s, i) => ({ id: s.player, label: s.player, pct: s.pct, color: COLORS[i % COLORS.length], tags: s.tags || [] }));
  const shown = starLabel(label, langs);
  return (
    <SpinWheel
      slices={slices}
      winnerId={wheel.winner}
      onDone={() => onDone?.(wheel.winner)}
      title={<>🎡 {t('star.nextLabel', { label: shown })}</>}
      kind="star"
      className="star-wheel"
      revealPrefix={t('star.nextReveal', { label: shown })}
      revealAside={<ThaiPronounceButton text={`${tCore('star.nextReveal', ['th'], { label: starLabel(label, ['th']) })} ${wheel.winner}`} />}
      attrs={{ 'data-star-wheel': true }}
      autoScroll={autoScroll}
    >
      <ul className="wheel-legend" data-no-pct>
        {slices.map((a) => (
          <li key={a.id} data-slice={a.id} className={a.id === wheel.winner ? 'win' : ''}>
            <i style={{ background: a.color }} /><Face name={a.id} emoji={null} size={18} className="wf" />{a.id} <small>{a.tags.map((tg) => TAG[tg]).join('')}</small>
          </li>
        ))}
      </ul>
      <p className="count">🔥 {t('wheel.legendDares')} · 🐔 {t('wheel.legendChicken')} · 🥇🥈🥉 {t('wheel.legendPodium')}</p>
    </SpinWheel>
  );
}
