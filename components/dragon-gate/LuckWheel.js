'use client';
import SpinWheel from '@/components/party/SpinWheel';
import { useI18n } from '@/components/i18n/LanguageProvider';
import { starLabel } from '@/lib/i18n/index.js';

const COLORS = {
  'all-clear': '#7ee081',
  'half-off': '#3ad1ff',
  sips: '#ffb340',
  'double-sips': '#ff8a3d',
  'double-pay': '#ff6b6b',
  toast: '#c77dff',
  'shot-hint': '#3ad1ff',
  shot: '#ffb340',
  'two-hint': '#7ee081',
  'three-hint': '#ff8a3d',
  all: '#ff6b6b',
};

export default function LuckWheel({ slices, winner, kind, onDone, title, revealExtra, real, autoScroll = true, revealAside = null }) {
  const { t, sliceLabel, langs } = useI18n();
  const list = (slices || []).map((s) => {
    const label = sliceLabel(s, { real: !!real });
    return { id: s.id, label, shortLabel: label, pct: s.pct, color: COLORS[s.id] || '#9b5cff' };
  });
  const defaultTitle = kind === 'drink' ? `🍺 ${t('wheel.drinkHint')}` : kind === 'star' ? `⭐ ${t('wheel.starLuck')}` : `🎡 ${t('wheel.tryLuck')}`;
  return (
    <SpinWheel
      slices={list}
      winnerId={winner}
      onDone={onDone}
      title={title || defaultTitle}
      subtitle={kind === 'star' ? <p className="count">{t('wheel.starLuckSub')}</p> : null}
      kind={kind === 'drink' ? 'drink' : kind === 'star' ? 'star' : 'luck'}
      className={`dg-luck ${kind === 'star' ? 'star' : ''} ${kind === 'drink' ? 'drink' : ''}`}
      revealExtra={revealExtra} revealAside={revealAside} autoScroll={autoScroll}
      attrs={{ 'data-luck-wheel': true, 'data-kind': kind || 'normal' }}
    >
      <ul className="wheel-legend" data-no-pct>
        {list.map((a) => (
          <li key={a.id} data-slice={a.id} className={winner && a.id === winner ? 'win' : ''}>
            <i style={{ background: a.color }} />{a.label}
          </li>
        ))}
      </ul>
    </SpinWheel>
  );
}
