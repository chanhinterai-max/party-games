'use client';
import { useI18n } from '@/components/i18n/LanguageProvider';

export default function FullscreenButton({ fs, compact = false }) {
  const { t } = useI18n();
  if (!fs) return null;
  const label = fs.isFs ? t('fs.exit') : t('fs.enter');
  return (
    <button
      type="button"
      className={`icon-btn fs-btn ${compact ? 'compact' : ''}`}
      data-act="fullscreen-toggle"
      aria-label={label}
      title={label}
      onClick={fs.toggleFs}
    >
      {fs.isFs ? (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
        </svg>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
        </svg>
      )}
    </button>
  );
}
