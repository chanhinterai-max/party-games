'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from './LanguageProvider';
import { hasThai, romanizeThai } from '@/lib/i18n/thai-pronounce.js';

/**
 * v19.9 🗣️ Small "?" button for speak-out-loud moments. Only shown when Thai is selected and the
 * text contains Thai. Opens a centered popup (portal to <body>, never clipped) with the pure Thai
 * text and its English pronunciation so non-Thai speakers can read it aloud.
 */
export default function ThaiPronounceButton({ text, className = '' }) {
  const { langs, t } = useI18n();
  const [open, setOpen] = useState(false);
  const thai = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
  const show = langs.includes('th') && hasThai(thai);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  if (!show) return null;
  const label = t('pron.button');
  const stop = (e) => { e.stopPropagation(); };

  return (
    <>
      <button
        type="button"
        className={`thai-pron-btn ${className}`}
        data-thai-pron
        aria-label={label}
        title={label}
        onPointerDown={stop}
        onClick={(e) => { e.stopPropagation(); e.preventDefault(); setOpen(true); }}
      >
        ?
      </button>
      {open && typeof document !== 'undefined' && createPortal(
        <div
          className="thai-pron-overlay"
          data-thai-pron-overlay
          onPointerDown={stop}
          onClick={(e) => { e.stopPropagation(); setOpen(false); }}
        >
          <div className="thai-pron-card" role="dialog" aria-modal="true" aria-label={t('pron.title')} data-thai-pron-card onClick={stop}>
            <div className="thai-pron-head">
              <span className="thai-pron-title">🗣️ {t('pron.title')}</span>
              <button type="button" className="thai-pron-close" data-thai-pron-close aria-label={t('pron.close')} onClick={(e) => { e.stopPropagation(); setOpen(false); }}>✕</button>
            </div>
            <div className="thai-pron-thai" lang="th" data-thai-pron-thai>{thai}</div>
            <div className="thai-pron-roman" data-thai-pron-roman>{romanizeThai(thai)}</div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
