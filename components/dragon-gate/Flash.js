'use client';
import { useEffect, useRef } from 'react';

const KIND = (t) => (t?.includes('GOAL') ? 'goal' : t?.includes('CHICKEN') ? 'chicken' : t?.includes('X3') ? 'x3' : t?.includes('X2') ? 'x2' : 'miss');

// v16: the banner never blocks a tap (pointer-events: none in CSS) and its 1.1 s timer is NOT re-armed by
// parent re-renders (onDone kept in a ref) — before, a new onDone each render could keep it on screen.
export default function Flash({ text, onDone }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!text) return undefined;
    const t = setTimeout(() => done.current?.(), 1100);
    return () => clearTimeout(t);
  }, [text]);
  if (!text) return null;
  return (
    <div className={`dg-flash ${KIND(text)}`} data-flash={text} role="status" aria-live="assertive">
      <span>{text}</span>
    </div>
  );
}
