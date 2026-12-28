'use client';

// v20.0 🎉 Lightweight CSS confetti / sparkle burst (no libraries). Purely decorative.
const COLORS = ['#fde047', '#fb7185', '#f472b6', '#34d399', '#60a5fa', '#fb923c', '#ffffff'];
const FIRE = ['#fde047', '#fb923c', '#ef4444', '#f97316', '#fbbf24', '#fff7d6'];

export default function PartyFx({ count = 18, fiery = false, className = '' }) {
  const palette = fiery ? FIRE : COLORS;
  return (
    <span className={`pfx ${fiery ? 'fiery' : ''} ${className}`} aria-hidden="true" data-pfx>
      {Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.21;
        const dist = 46 + ((i * 37) % 40);
        const dx = Math.round(Math.cos(angle) * dist * 1.6);
        const dy = Math.round(Math.sin(angle) * dist - 10);
        return (
          <i
            key={i}
            style={{
              '--dx': `${dx}px`,
              '--dy': `${dy}px`,
              '--rot': `${(i * 67) % 360}deg`,
              '--delay': `${(i % 5) * 60}ms`,
              background: palette[i % palette.length],
              borderRadius: i % 3 === 0 ? '50%' : '2px',
            }}
          />
        );
      })}
    </span>
  );
}
