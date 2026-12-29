import { SUIT_GLYPH, isRed } from '@/lib/dragon-gate/engine.js';

// v20.5: real playing-card faces — rank and suit, hearts and diamonds red, spades and clubs black.
// Cards fly in from the shoe, flip, and bounce into place.
export default function Card({ card, hidden, small, deal, ghost, delay = 0, from = 'left' }) {
  if (hidden) return <div className={`dg-card dg-back ${small ? 'small' : ''}`} data-card="back" aria-hidden="true" />;
  if (!card) return <div className={`dg-card dg-empty ${small ? 'small' : ''} ${ghost ? 'ghost' : ''}`} data-card="empty" aria-hidden="true" />;
  const glyph = card.glyph || SUIT_GLYPH[card.suit] || '';
  const red = typeof card.red === 'boolean' ? card.red : isRed(card.suit);
  // Text presentation selector keeps the suit symbols from turning into colour emoji.
  const sym = glyph ? glyph + '\uFE0E' : '';
  return (
    <div
      className={`dg-card dg-suited ${red ? 'dg-red' : 'dg-black'} ${small ? 'small' : ''} ${deal ? `deal deal-${from}` : ''}`}
      data-card={card.rank}
      data-suit={card.suit}
      data-deal={deal ? '1' : undefined}
      aria-label={card.rank + glyph}
      style={deal ? { '--deal-delay': `${delay}ms` } : undefined}
    >
      <span className="dg-card-face">
        <span className="dg-corner tl" aria-hidden="true"><b>{card.rank}</b><i>{sym}</i></span>
        <span className="dg-center" aria-hidden="true">
          <span className="dg-rank">{card.rank}</span>
          {sym ? <span className={`dg-suit ${['J', 'Q', 'K'].includes(card.rank) ? 'face-suit' : ''}`} data-suit-glyph>{sym}</span> : null}
        </span>
        <span className="dg-corner br" aria-hidden="true"><b>{card.rank}</b><i>{sym}</i></span>
      </span>
    </div>
  );
}
