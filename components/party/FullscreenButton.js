'use client';
import { useI18n } from '@/components/i18n/LanguageProvider';

export default function FullscreenButton({ fs, compact = false }) {
  const { t } = useI18n();
  if (!fs) return null;
  return (
    <button
      type="button"
      className={`icon-btn fs-btn ${compact ? 'compact' : ''}`}
      data-act="fullscreen-toggle"
      aria-label={fs.isFs ? t('fs.exit') : t('fs.enter')}
      title={fs.isFs ? t('fs.exit') : t('fs.enter')}
      onClick={fs.toggleFs}
    >
      {fs.isFs ? '🗗' : '⛶'}
    </button>
  );
}
