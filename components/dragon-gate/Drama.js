'use client';
import Card from './Card';
import { useI18n } from '@/components/i18n/LanguageProvider';

const SUB_KEY = { goal: 'gate.goalSub', missed: 'gate.missSub', x2: 'gate.doubleSub', x3: 'gate.tripleSub' };

// v16.4: the shooting card stays up with a dramatic full-screen moment until the player taps.
export default function Drama({ outcome, card, onContinue, custom = null }) {
  const { t } = useI18n();
  if (!outcome || !['goal', 'missed', 'x2', 'x3'].includes(outcome)) return null;
  if (custom) {
    // Quick Start: same full-screen moment, as a div so the pronunciation button is not nested in a button.
    return (
      <div role="dialog" aria-modal="true" tabIndex={0} className={`dg-drama qg-drama is-${outcome}`} data-drama={outcome} data-qg-drama={custom.kind}
        onClick={onContinue}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') { if (e.target === e.currentTarget) { e.preventDefault(); onContinue(); } } }}>
        <span className="dg-drama-burst" aria-hidden="true" />
        {card ? <span className="dg-drama-card" data-drama-card><Card card={card} /></span> : null}
        {custom.content}
        <small className="wheel-tap-continue">👆 {t('gate.tapContinue')}</small>
      </div>
    );
  }
  return (
    <button type="button" className={`dg-drama is-${outcome}`} data-drama={outcome} onClick={onContinue}>
      <span className="dg-drama-burst" aria-hidden="true" />
      {card ? (
        <span className="dg-drama-card" data-drama-card>
          <Card card={card} />
        </span>
      ) : null}
      <span className="dg-drama-word" data-drama-word>{t(`drama.${outcome}`)}</span>
      {SUB_KEY[outcome] ? <span className="dg-drama-sub">{t(SUB_KEY[outcome])}</span> : null}
      <small className="wheel-tap-continue">👆 {t('gate.tapContinue')}</small>
    </button>
  );
}
