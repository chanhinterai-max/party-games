'use client';
import Card from './Card';

const WORD = { goal: 'GOAL!', missed: 'MISSED!', x2: 'DOUBLE!', x3: 'TRIPLE!', chicken: 'CHICKEN OUT!' };
const SUB = {
  goal: 'Through the gate!',
  missed: 'Outside the posts',
  x2: 'Hit a post — pay double',
  x3: 'Hit a post — pay triple',
};

// v16.4: the shooting card stays up with a dramatic full-screen moment until the player taps.
export default function Drama({ outcome, card, onContinue }) {
  if (!outcome || !WORD[outcome] || outcome === 'chicken') return null;
  return (
    <button type="button" className={`dg-drama is-${outcome}`} data-drama={outcome} onClick={onContinue}>
      <span className="dg-drama-burst" aria-hidden="true" />
      {card ? (
        <span className="dg-drama-card" data-drama-card>
          <Card card={card} />
        </span>
      ) : null}
      <span className="dg-drama-word" data-drama-word>{WORD[outcome]}</span>
      {SUB[outcome] ? <span className="dg-drama-sub">{SUB[outcome]}</span> : null}
      <small className="wheel-tap-continue">👆 Tap to continue</small>
    </button>
  );
}
