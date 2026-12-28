'use client';
import { useCallback, useEffect, useState } from 'react';

export function enterFullscreen() {
  if (typeof document === 'undefined') return;
  const el = document.documentElement;
  try {
    if (!document.fullscreenElement && typeof el.requestFullscreen === 'function') {
      const p = el.requestFullscreen({ navigationUI: 'hide' });
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch { /* iOS Safari / standalone mode handles fullscreen natively */ }
}

export function exitFullscreen() {
  if (typeof document === 'undefined') return;
  try {
    if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      const p = document.exitFullscreen();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch { /* ignore */ }
}

// Site-wide Full-Screen Play Mode hook for all 4 games.
// When `active` is true, adds `body.fs-play` (hides top site header & expands to 100dvh).
// Also tracks native Fullscreen API state and exposes a manual toggle.
export default function useFullscreenPlay(active) {
  const [nativeFs, setNativeFs] = useState(false);
  const [immersive, setImmersive] = useState(false);

  useEffect(() => {
    setImmersive(!!active);
  }, [active]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    document.body.classList.toggle('fs-play', !!immersive);
    return () => { document.body.classList.remove('fs-play'); };
  }, [immersive]);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const onChange = () => setNativeFs(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const enterFs = useCallback(() => {
    setImmersive(true);
    enterFullscreen();
  }, []);

  const exitFs = useCallback(() => {
    setImmersive(false);
    exitFullscreen();
  }, []);

  const toggleFs = useCallback(() => {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      exitFullscreen();
      setImmersive(false);
    } else if (immersive && !(typeof document !== 'undefined' && typeof document.documentElement.requestFullscreen === 'function')) {
      setImmersive(false);
    } else {
      setImmersive(true);
      enterFullscreen();
    }
  }, [immersive]);

  return { isFs: nativeFs || immersive, enterFs, exitFs, toggleFs };
}
