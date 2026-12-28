'use client';
import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@/components/i18n/LanguageProvider';
import { qrSvgPath } from '@/lib/qrcode';

const FALLBACK_URL = 'https://party-games-one-pi.vercel.app';

// Collapsible "Share QR Code" card at the bottom of the Home landing page.
export default function ShareQr() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(FALLBACK_URL);

  useEffect(() => {
    try {
      const origin = window.location.origin;
      if (origin && /^https?:\/\//.test(origin)) setUrl(origin);
    } catch {}
  }, []);

  const qr = useMemo(() => {
    try { return qrSvgPath(url, 4); } catch { return null; }
  }, [url]);

  return (
    <section className={`share-qr ${open ? 'open' : ''}`} data-share-qr data-open={open ? '1' : '0'}>
      <button
        type="button"
        className="share-qr-toggle"
        data-act="share-qr-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3h-3zM20 14h1M14 20h1M18 18h3v3h-3z" />
        </svg>
        <span>{t('home.shareQr')}</span>
        <span className="share-qr-caret" aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      <div className="share-qr-panel" aria-hidden={!open}>
        <div className="share-qr-inner">
          {qr && (
            <div className="share-qr-box" data-qr-box>
              <svg viewBox={`0 0 ${qr.dim} ${qr.dim}`} width="240" height="240" shapeRendering="crispEdges" role="img" aria-label={url} data-qr-svg>
                <rect width={qr.dim} height={qr.dim} fill="#ffffff" />
                <path d={qr.d} fill="#000000" />
              </svg>
            </div>
          )}
          <p className="share-qr-hint">{t('home.shareQrHint')}</p>
          <code className="share-qr-url" data-qr-url>{url}</code>
          <button type="button" className="small-btn" data-act="share-qr-close" onClick={() => setOpen(false)}>
            {t('home.shareQrClose')}
          </button>
        </div>
      </div>
    </section>
  );
}
