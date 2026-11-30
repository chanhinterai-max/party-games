'use client';
import SpinWheel from '@/components/party/SpinWheel';

// TRY MY LUCK / ⭐ Star Luck / 🍺 Get Drink & Hint. The SERVER already picked the slice;
// SpinWheel eases down onto it and magnifies the winner. Preview = no winner (static).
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

export default function LuckWheel({ slices, winner, kind, onDone, title, revealExtra }) {
  const list = (slices || []).map((s) => ({ id: s.id, label: s.shortLabel || s.label, shortLabel: s.shortLabel || s.label, pct: s.pct, color: COLORS[s.id] || '#9b5cff' }));
  return (
    <SpinWheel
      slices={list}
      winnerId={winner}
      onDone={onDone}
      title={title || (kind === 'star' ? '⭐ Star Luck' : '🎡 TRY MY LUCK')}
      subtitle={kind === 'star' ? <p className="count">A kinder wheel for the ⭐ Party Star</p> : null}
      kind={kind === 'drink' ? 'drink' : kind === 'star' ? 'star' : 'luck'}
      className={`dg-luck ${kind === 'star' ? 'star' : ''} ${kind === 'drink' ? 'drink' : ''}`}
      revealExtra={revealExtra}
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
