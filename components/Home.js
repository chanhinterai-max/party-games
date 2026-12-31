'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useI18n } from '@/components/i18n/LanguageProvider';
import ShareQr from '@/components/party/ShareQr';
import { getDailyQuote } from '@/lib/daily-quotes';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import { t as tCore, tOne } from '@/lib/i18n/index.js';

const GAME_KEYS = {
  'truth-or-dare': { name: 'game.tod', desc: 'game.todDesc' },
  'animal-race': { name: 'game.race', desc: 'game.raceDesc' },
  'dragon-gate': { name: 'game.gate', desc: 'game.gateDesc' },
  'hunter-babies': { name: 'game.hunter', desc: 'game.hunterDesc' },
  'nam-tao-pu-pla': { name: 'game.namtao', desc: 'game.namtaoDesc' },
  'farmers-dinner': { name: 'game.farmers', desc: 'game.farmersDesc' },
};

export default function Home({ games, blurb }) {
  const { t, homeBlurb, bi, langs } = useI18n();
  // Show 是日金句 lines for the selected languages; always include Chinese if none selected.
  const quoteLangs = Array.isArray(langs) && langs.length ? langs : ['zh'];
  const [refreshing, setRefreshing] = useState(false);
  const [quote, setQuote] = useState(null);
  // 是日金句: pick after mount so the UTC+8 date is current (and re-check every 10 min across midnight).
  useEffect(() => {
    const pick = () => setQuote(getDailyQuote(new Date()));
    pick();
    const id = setInterval(pick, 10 * 60 * 1000);
    return () => clearInterval(id);
  }, []);
  const text = homeBlurb(blurb);

  // Keep the URL tidy after a cache-busting PWA refresh
  useEffect(() => {
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has('_r')) {
        u.searchParams.delete('_r');
        window.history.replaceState({}, '', u.pathname + (u.search || '') + (u.hash || ''));
      }
    } catch {}
  }, []);

  async function handleRefresh() {
    if (refreshing) return;
    setRefreshing(true);
    try {
      if (typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((k) => window.caches.delete(k)));
      }
    } catch {}
    try {
      const u = new URL(window.location.href);
      u.searchParams.set('_r', String(Date.now()));
      window.location.replace(u.toString());
    } catch {
      window.location.reload();
    }
  }

  return (
    <>
      <div className="home-refresh-row">
        <button
          type="button"
          className={`icon-btn compact home-refresh-btn ${refreshing ? 'spinning' : ''}`}
          data-act="home-refresh"
          aria-label={t('home.refresh')}
          title={t('home.refresh')}
          onClick={handleRefresh}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <polyline points="21 3 21 9 15 9" />
          </svg>
          <span>{t('home.refresh')}</span>
        </button>
      </div>
      <header className="hero">
        <h1>{t('brand.name')}</h1>
        <div className="daily-quote" data-daily-quote={quote ? quote.index : ''}>
          <span className="daily-quote-label">✨ {t('home.quoteOfDay')}</span>
          {quote && (
            <p className="daily-quote-text">
              {quoteLangs.map((l) => <span key={l} lang={l === 'zh' ? 'zh-Hant' : l} className={`dq-${l}`}>{quote[l]}</span>)}
              <ThaiPronounceButton text={quote.th} className="dq-pron" />
            </p>
          )}
        </div>
        <span className="pill">👥 {t('home.pill')}</span>
      </header>
      <section className="grid" aria-label={t('home.games')}>
        {games.length === 0 && <p className="note">{t('home.none')}</p>}
        {games.map((g) => {
          const keys = GAME_KEYS[g.id];
          const name = keys ? t(keys.name) : (g.comingSoon ? t('game.soon') : g.name);
          const desc = keys ? t(keys.desc) : (g.comingSoon ? t('game.soonDesc') : g.description);
          if (g.comingSoon) {
            return (
              <div key={g.id} className="tile locked" aria-disabled="true">
                <div className="emoji">{g.emoji}</div>
                <div>
                  <div className="name">{name}</div>
                  <div className="desc">{desc}</div>
                </div>
                <span className="soon">{t('home.locked')}</span>
              </div>
            );
          }
          return (
            <Link key={g.id} href={g.href} className={`tile ${g.featured ? 'featured' : ''}`} data-game={g.id}>
              <div className="emoji">{g.emoji}</div>
              <div>
                <div className="name">{g.id === 'farmers-dinner' && langs.length > 1
                    ? langs.map((l, i) => <span key={l} className="fd-home-title-line">{l === 'th'
                        ? tOne(keys.name, l).split(' ').map((word, j, words) => <span key={j} style={{ display: 'inline-block' }}>{word}{j < words.length - 1 ? '\u00a0' : ''}</span>)
                        : tOne(keys.name, l)}{l === 'th' && <ThaiPronounceButton text={tOne(keys.name, 'th')} className="home-name-pron" />}</span>)
                    : <>{name}{keys && <ThaiPronounceButton text={tCore(keys.name, ['th'])} className="home-name-pron" />}</>}</div>
                <div className="desc">{desc} · {t('home.playersRange', { min: g.minPlayers, max: g.maxPlayers })}</div>
              </div>
              <span className="play">▶ {t('home.play')}</span>
            </Link>
          );
        })}
      </section>
      <aside className="note" data-home-blurb={blurb?.isDefault ? 'default' : 'custom'}>
        <strong>{t('home.drinkTitle')}</strong>{' '}
        <span className={bi ? 't-bi' : undefined}>{text}</span>
      </aside>
      <ShareQr />
      <p className="footer">{t('home.legal')}</p>
    </>
  );
}
