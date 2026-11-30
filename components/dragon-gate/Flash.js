'use client';
import { useEffect } from 'react';

const KIND = (t) => (t?.includes('GOAL') ? 'goal' : t?.includes('CHICKEN') ? 'chicken' : t?.includes('X3') ? 'x3' : t?.includes('X2') ? 'x2' : 'miss');

export default function Flash({ text, onDone }) {
  useEffect(() => {
    if (!text) return undefined;
    const t = setTimeout(() => onDone?.(), 1100);
    return () => clearTimeout(t);
  }, [text, onDone]);
  if (!text) return null;
  return (
    <div className={`dg-flash ${KIND(text)}`} data-flash={text} role="status" aria-live="assertive" onClick={() => onDone?.()}>
      <span>{text}</span>
    </div>
  );
}
