// v16.1: Dragon Gate card faces show the RANK only (A, 2..10, J, Q, K) in one neutral colour — no suits.
export default function Card({ card, hidden, small, deal, ghost }) {
  if (hidden) return <div className={`dg-card dg-back ${small ? 'small' : ''}`} data-card="back" aria-hidden="true" />;
  if (!card) return <div className={`dg-card dg-empty ${small ? 'small' : ''} ${ghost ? 'ghost' : ''}`} data-card="empty" aria-hidden="true" />;
  return (
    <div className={`dg-card ${small ? 'small' : ''} ${deal ? 'deal' : ''}`} data-card={card.rank} aria-label={card.rank}>
      <span className="dg-corner tl"><b>{card.rank}</b></span>
      <span className="dg-rank">{card.rank}</span>
      <span className="dg-corner br"><b>{card.rank}</b></span>
    </div>
  );
}
