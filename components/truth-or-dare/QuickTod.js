'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { LEVELS, DRINK_CATEGORIES } from '@/lib/content';
import { useI18n } from '@/components/i18n/LanguageProvider';
import { t as tCore, normalizeLangs, joinBi } from '@/lib/i18n/index.js';
import { renderCardText, renderSurpriseText, phraseOf } from '@/lib/i18n/content.js';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import QuickSpin from '@/components/nam-tao-pu-pla/QuickSpin';
import { Face } from '@/components/party/pics';
import { drawCard, finishCard, chicken, surpriseDone, landSpin, changeLevel } from '@/lib/truth-or-dare/quick';

const Timer = dynamic(() => import('@/components/play/Timer'), { ssr: false });
const SurpriseBody = dynamic(() => import('@/components/play/SurpriseBody'), { ssr: false });
const RunningAnimals = dynamic(() => import('@/components/RunningAnimals'), { ssr: false });

const seatNum = (id) => { const m = /^S(\d+)$/.exec(id || ''); return m ? Number(m[1]) : null; };

// Replace seat ids (S3) with the seat label of ONE language.
export function seatify(text, lang) {
  return String(text ?? '').replace(/\bS(\d{1,2})\b/g, (_, n) => tCore('ntp.seatN', [lang], { n: Number(n) }));
}
function seatifyBi(text, langs) {
  // text may already be bilingual ("a / b"); seat ids are language-neutral, so map each part with its language.
  const list = normalizeLangs(langs);
  if (list.length < 2) return seatify(text, list[0]);
  const parts = String(text ?? '').split(' / ');
  if (parts.length === 2) return joinBi(parts.map((p, i) => seatify(p, list[i])));
  return joinBi(list.map((l) => seatify(text, l)));
}

function SeatTag({ id, animals, langs, bold }) {
  const n = seatNum(id);
  const a = animals?.[id];
  const label = n ? tCore('ntp.seatN', [normalizeLangs(langs)[0]], { n }) : id;
  const N = bold ? <b>{label}</b> : label;
  return (
    <span className="ptag" data-ptag={id}>
      {a?.emoji ? <span className="ptag-emoji" role="img" aria-label={a.name || 'animal'}><Face name={id} emoji={a.role === 'human' ? '🧍' : a.emoji} size={20} /></span> : null}{N}
    </span>
  );
}

export default function QuickTod({ initial, petMs = 20000, onExit, onAgain, busy }) {
  const { t, langs, tx } = useI18n();
  const [g, setG] = useState(initial);
  const [reveal, setReveal] = useState(null);
  const [pending, setPending] = useState(null);
  const [readyCard, setReadyCard] = useState(null);
  const petted = useRef({});
  const primary = normalizeLangs(langs)[0];
  const seatLabel = (id) => { const n = seatNum(id); return n ? tCore('ntp.seatN', [primary], { n }) : id; };

  // map seat ids to seat labels for components that print player names (surprises, chooser)
  const labelMap = Object.fromEntries(g.players.map((p) => [p, seatLabel(p)]));
  const dispAnimals = Object.fromEntries(g.players.map((p) => [labelMap[p], g.animals[p]]));
  const dispPlayers = g.players.map((p) => labelMap[p]);

  const roomAnimals = g.players.map((p) => g.animals[p]).filter(Boolean).map((a) => ({ id: a.id, emoji: a.role === 'human' ? '🏃' : a.emoji, happy: a.role === 'human' ? '🧍' : a.emoji, name: a.name }));

  const drawing = pending === 'truth' || pending === 'dare';
  const card = g.card;
  const sp = g.surprise;
  const flipped = drawing || !!card || !!sp;
  const faceType = drawing ? pending : card ? card.type : sp ? 'surprise' : 'truth';
  const shownCard = card ? (card.itemId ?? card.text) : null;
  useEffect(() => {
    if (shownCard == null) { setReadyCard(null); return undefined; }
    const id = setTimeout(() => setReadyCard(shownCard), 480);
    return () => clearTimeout(id);
  }, [shownCard]);
  useEffect(() => { if (!pending) return undefined; const id = setTimeout(() => setPending(null), 350); return () => clearTimeout(id); }, [pending]);

  const cardShown = (c) => {
    if (!c) return '';
    const list = normalizeLangs(langs);
    return joinBi(list.map((l) => seatify(renderCardText(c, l, tCore), l)));
  };
  const cardThai = (c) => (c ? seatify(renderCardText(c, 'th', tCore), 'th') : '');

  const lvl = LEVELS.find((l) => l.id === g.level) || LEVELS[0];
  const current = g.players[g.seat];

  function onDraw(type) {
    setPending(type);
    setG((s) => drawCard(s, type));
  }
  function onDone() { setG((s) => finishCard(s)); }
  function onChicken() {
    const now = performance.now();
    const pets = Object.entries(petted.current).map(([id, start]) => ({ id, elapsedMs: Math.round(now - start) }));
    const max = petMs + 2000;
    const ids = pets.filter((p) => p.elapsedMs >= -2000 && p.elapsedMs <= max).map((p) => p.id);
    const r = chicken(g, ids);
    setG(r.game);
    if (r.drink) setReveal(r.drink);
  }

  const cat = reveal && DRINK_CATEGORIES.find((c) => c.id === reveal.category);

  const top = (
    <div className="topbar">
      <Link className="icon-btn" href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>← {t('nav.games')}</Link>
      <span className={`badge ${lvl.id}`}>{lvl.emoji} {t(`level.${lvl.id === 'children' ? 'newbies' : lvl.id}`)}</span>
      <span className="row-tight"><button type="button" className="icon-btn" data-act="quick-end" onClick={onExit}>🏠</button></span>
    </div>
  );

  if (g.phase === 'done') {
    return (
      <div className="tq-stage" data-quick-tod="done">
        {top}
        <div className="ntp-result win tq-done" data-quick-done>
          <div className="ntp-result-title">🍸 {t('tod.quickDone')}</div>
        </div>
        <div className="tq-seats" data-quick-sips>
          {g.players.map((p) => <span key={p}><SeatTag id={p} animals={g.animals} langs={langs} /> · {g.sips[p] || 0} 🐔</span>)}
        </div>
        <div className="section" style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <button className="btn btn-primary" data-act="quick-again" disabled={busy} onClick={onAgain}>🍸 {t('tod.quickAgain')}</button>
          <button className="btn btn-ghost" data-act="quick-setup" onClick={onExit}>⚡ {t('ntp.quickStart')}</button>
        </div>
      </div>
    );
  }

  const spin = g.phase === 'spin' && g.nextSpin;
  const n = g.players.length;
  const nextSeat = spin ? g.nextSpin.seat : null;
  const badge = spin ? {
    text: n <= 2 ? t('tod.acrossNext') : t('tod.seatNext', { n: nextSeat + 1 }),
    thai: n <= 2 ? tCore('tod.acrossNext', ['th']) : tCore('tod.seatNext', ['th'], { n: nextSeat + 1 }),
    icon: '👉',
  } : null;

  return (
    <div className="tq-stage" data-quick-tod={g.phase} data-seat={g.seat + 1}>
      <RunningAnimals animals={roomAnimals} onPettedChange={(m) => { petted.current = m; }} petMs={petMs} />
      {top}
      <div className="heat" data-heat={Math.round((g.drawn / g.total) * 100)}>
        <span className="heat-label">🔥 {t('tod.heat')}</span>
        <span className="heat-bar"><span className="heat-fill" style={{ transform: `scaleX(${Math.min(1, g.drawn / g.total)})` }} /></span>
        <span className="heat-count" data-questions-left={g.total - g.drawn}>{g.drawn}/{g.total}</span>
      </div>
      {g.virus && (
        <div className="virus-banner" data-virus={g.virus.turnsLeft}>🦠 {tx(g.virus.src || g.virus.text)} <b>· {g.virus.turnsLeft === 1 ? t('tod.virusLeftOne') : t('tod.virusLeft', { n: g.virus.turnsLeft })}</b></div>
      )}

      {spin ? (
        <div className="tq-spin" data-quick-spin>
          <QuickSpin
            key={`${g.turnsDone}-${g.seat}`}
            n={n}
            rollerSeat={g.seat}
            spin={g.nextSpin}
            spinNo={1}
            spinTotal={1}
            badgeOverride={badge}
            progressText={t('tod.whoNext')}
            nextLabel={`${seatLabel(g.players[nextSeat])} →`}
            onDone={() => setG((s) => landSpin(s))}
          />
        </div>
      ) : (
        <>
          <div className="turn">
            {sp ? (
              <><div className="pass">{t('tod.everyone')}</div><div className="who">✨ {t('tod.surpriseCard')}</div></>
            ) : (
              <>
                <div className="pass">{card ? t('tod.yourCard') : t('tod.passTo')}</div>
                <div className="who"><SeatTag id={current} animals={g.animals} langs={langs} />{card ? '' : normalizeLangs(langs).map((l) => <span key={l} className="tq-turn-word">{tCore('tod.turn', [l])}</span>).reduce((acc, el, i) => i ? [...acc, ' / ', el] : [el], [])}</div>
              </>
            )}
          </div>
          <div className={`flip-card ${flipped ? 'flipped' : ''}`} data-flipped={flipped ? '1' : '0'}>
            <div className="flip-inner">
              <div className="face face-a" aria-hidden={flipped}>
                <div className="deck-mark">🤫 <span>{t('tod.or')}</span> 🔥</div>
                <div className="count">{t('tod.prompt')}</div>
              </div>
              <div className={`face face-b ${faceType}`} aria-hidden={!flipped} data-face={faceType}>
                {card ? (
                  <>
                    <div className="kind" data-human-card={card.human ? '1' : undefined}>{card.type === 'truth' ? `🤫 ${t('tod.truth')}` : `🔥 ${t('tod.dare')}`}{card.human ? ` · 🧍 ${t('tod.humanCard')}` : ''}</div>
                    <div className="text card-in" data-card-text key={card.itemId}>
                      <CardWithSeat text={cardShown(card)} card={card} animals={g.animals} langs={langs} />
                      <ThaiPronounceButton text={cardThai(card)} />
                    </div>
                    {card.seconds ? <Timer key={`timer-${card.itemId}`} seconds={card.seconds} /> : null}
                  </>
                ) : sp ? (
                  <SurpriseBody key={sp.id} sp={mapSurprise(sp, labelMap)} players={dispPlayers} animals={dispAnimals} genders={{}} />
                ) : null}
              </div>
            </div>
          </div>
          {card ? (
            <div className="stack">
              <button className="btn btn-primary" data-act="next" onClick={onDone}>{t('tod.doneNext')}</button>
              {readyCard != null && readyCard === shownCard && (
                <button className="btn btn-chicken chicken-in" data-act="chicken" onClick={onChicken}>{t('tod.chicken')}</button>
              )}
            </div>
          ) : sp ? (
            <div className="stack">
              <button className="btn btn-primary" data-act="surprise-done" onClick={() => setG((s) => surpriseDone(s))}>{t('tod.surpriseDone')}</button>
            </div>
          ) : (
            <div className="choice">
              <button className="btn btn-truth" data-act="truth" onClick={() => onDraw('truth')}>🤫<span>{t('tod.truth')}</span><small>{t('tod.truthHint')}</small></button>
              <button className="btn btn-dare" data-act="dare" onClick={() => onDraw('dare')}>🔥<span>{t('tod.dare')}</span><small>{t('tod.dareHint')}</small></button>
            </div>
          )}
          <div className="level-switch">
            {LEVELS.map((l) => (
              <button key={l.id} type="button" className={`level ${l.id}`} data-level={l.id} aria-pressed={g.level === l.id}
                onClick={() => setG((s) => changeLevel(s, l.id))}>
                <span className="e">{l.emoji}</span><span className="t">{t(`level.${l.id === 'children' ? 'newbies' : l.id}`)}</span>
              </button>
            ))}
          </div>
          <div className="tq-seats" aria-label="Chicken-outs">
            {g.players.map((p) => <span key={p} className={p === current ? 'on' : ''}><SeatTag id={p} animals={g.animals} langs={langs} /> · {g.sips[p] || 0} 🐔</span>)}
          </div>
        </>
      )}
      {reveal && (
        <div className="modal-back" onClick={() => setReveal(null)}>
          <div className="modal" role="dialog" aria-label={t('tod.chicken')} data-reveal={reveal.category} onClick={(e) => e.stopPropagation()}>
            <div className="big">🐔{cat?.emoji}</div>
            <div className="count">{t('tod.chickened', { name: seatLabel(reveal.player) })}</div>
            <div className="cat">{cat ? t(`drinkCat.${cat.id}`) : ''}</div>
            <div className="drink" data-reveal-text>{tx(reveal.text, reveal)}<ThaiPronounceButton text={seatify(phraseOf(reveal.text, 'th', reveal), 'th')} /></div>
            <button className="btn btn-primary" data-act="reveal-ok" onClick={() => setReveal(null)}>{t('tod.cheers')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function mapSurprise(sp, labelMap) {
  const m = (p) => (p && labelMap[p]) || p;
  return { ...sp, player: m(sp.player), pair: Array.isArray(sp.pair) ? sp.pair.map(m) : sp.pair };
}

function CardWithSeat({ text, card, animals, langs }) {
  if (!card.whoIsPlayer) return text;
  const n = seatNum(card.who);
  if (!n) return text;
  const primary = normalizeLangs(langs)[0];
  const label = tCore('ntp.seatN', [primary], { n });
  // bilingual: the other language's label may also appear
  const labels = [...new Set(normalizeLangs(langs).map((l) => tCore('ntp.seatN', [l], { n })))];
  for (const lab of [label, ...labels]) {
    const i = text.indexOf(lab);
    if (i >= 0) {
      return <>{text.slice(0, i)}<SeatTag id={card.who} animals={animals} langs={langs} />{text.slice(i + lab.length)}</>;
    }
  }
  return text;
}
