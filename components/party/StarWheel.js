'use client';
import { Face } from './pics';
import SpinWheel from './SpinWheel';

// v12 / v16.2 🎡 next-Party-Star wheel. The SERVER already picked the winner (crypto, weighted);
// SpinWheel eases down onto that slice and magnifies the name. Used at the end of every game.
const COLORS = ['#ff5fcf', '#9b5cff', '#3ad1ff', '#ffb340', '#7ee081', '#ff6b6b', '#ffd166', '#4dd4ac', '#c77dff', '#f78c6b'];
const TAG = { dare1: '🔥', dare2: '🔥', dare3: '🔥', chicken: '🐔', place1: '🥇', place2: '🥈', place3: '🥉' };

export default function StarWheel({ wheel, label = 'Party Star', onDone }) {
  const raw = wheel?.slices || [];
  if (!raw.length || !wheel?.winner) return null;
  const slices = raw.map((s, i) => ({ id: s.player, label: s.player, pct: s.pct, color: COLORS[i % COLORS.length], tags: s.tags || [] }));
  return (
    <SpinWheel
      slices={slices}
      winnerId={wheel.winner}
      onDone={() => onDone?.(wheel.winner)}
      title={<>🎡 Who’s the next ⭐ {label}?</>}
      kind="star"
      className="star-wheel"
      revealPrefix={`⭐ Next ${label}: `}
      attrs={{ 'data-star-wheel': true }}
    >
      <ul className="wheel-legend">
        {slices.map((a) => (
          <li key={a.id} data-slice={a.id} data-pct={a.pct} className={a.id === wheel.winner ? 'win' : ''}>
            <i style={{ background: a.color }} /><Face name={a.id} emoji={null} size={18} className="wf" />{a.id} <small>{Math.round(a.pct)}%{a.tags.map((t) => TAG[t]).join('')}</small>
          </li>
        ))}
      </ul>
<p className="count">🔥 most dares done = bigger slice · 🐔 most chicken-outs = smallest · 🥇🥈🥉 podium = bigger slice</p>
    </SpinWheel>
  );
}
