export default function Card({ card, hidden, small, deal, ghost }) {
  if (hidden) return <div className={`dg-card dg-back ${small ? 'small' : ''}`} data-card="back" aria-hidden="true" />;
  if (!card) return <div className={`dg-card dg-empty ${small ? 'small' : ''} ${ghost ? 'ghost' : ''}`} data-card="empty" aria-hidden="true" />;
  return (
    <div className={`dg-card ${card.red ? 'red' : 'black'} ${small ? 'small' : ''} ${deal ? 'deal' : ''}`} data-card={card.label} aria-label={card.label}>
      <span className="dg-corner tl"><b>{card.rank}</b>{card.glyph}</span>
      <span className="dg-suit">{card.glyph}</span>
      <span className="dg-corner br"><b>{card.rank}</b>{card.glyph}</span>
    </div>
  );
}
