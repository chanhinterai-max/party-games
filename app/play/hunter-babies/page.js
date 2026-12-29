'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { api } from '@/components/api';
import useNoSelect from '@/components/party/useNoSelect';
import useFullscreenPlay from '@/components/party/useFullscreenPlay';
import FullscreenButton from '@/components/party/FullscreenButton';
import { useI18n } from '@/components/i18n/LanguageProvider';
import { t as tCore } from '@/lib/i18n/index.js';
import useEndWheel from '@/components/party/useEndWheel';
import useOwnPlayer from '@/components/party/useOwnPlayer';
import { setPics } from '@/components/party/pics';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import { STORE_PLAYERS, loadPlayers, save } from '@/components/party/store';
import { HUNTER_ANIMALS, ZONE_PALETTES, animalById } from '@/lib/hunter-babies/animals';
import { ROUND_DURATION, MIN_DURATION, MAX_DURATION, DURATION_STEP, cleanDuration } from '@/lib/hunter-babies/engine';

const HunterArena = dynamic(() => import('@/components/hunter-babies/HunterArena'), { ssr: false });
const HunterResults = dynamic(() => import('@/components/hunter-babies/HunterResults'), { ssr: false });

function formatTime(sec) {
  const s = cleanDuration(sec);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r === 0 ? `${m}:00` : `${m}:${String(r).padStart(2, '0')}`;
}

function Top({ right, fs }) {
  const { t } = useI18n();
  return (
    <div className="topbar" style={{ marginTop: 8 }}>
      <Link className="icon-btn" href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>
        ← {t('nav.games')}
      </Link>
      <h2>🎯 {t('game.hunter')}</h2>
      <span className="row-tight">
        {fs && <FullscreenButton fs={fs} compact />}
        {right || null}
      </span>
    </div>
  );
}

function makeDefaultRows(count, saved) {
  return Array.from({ length: count }, (_, i) => {
    const s = saved?.[i];
    return {
      name: s?.name || '',
      gender: s?.gender || (i % 2 === 0 ? 'female' : 'male'),
      animalId: HUNTER_ANIMALS[i % HUNTER_ANIMALS.length].id,
      own: !!s?.own,
    };
  });
}

export default function HunterBabiesPage() {
  useNoSelect();
  const { t, tx, err, langs } = useI18n();
  const [count, setCount] = useState(2);
  const [durationSec, setDurationSec] = useState(ROUND_DURATION);
  const [players, setPlayers] = useState(() => makeDefaultRows(2, null));
  const [openPicker, setOpenPicker] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [host, setHost] = useState(false);
  const [game, setGame] = useState(null);
  const [results, setResults] = useState(null);
  const [phase, setPhase] = useState('setup'); // setup | play | results
  const [roundKey, setRoundKey] = useState(0);
  const [setupMode, setSetupMode] = useState('named'); // v20.2 quick = player count only, seats

  const fs = useFullscreenPlay(phase === 'play');
  useOwnPlayer(host, setPlayers);
  const end = useEndWheel('hunter-babies');

  useEffect(() => { setPics(game?.pics); }, [game?.pics]);

  useEffect(() => {
    const saved = loadPlayers();
    if (saved?.length) {
      const c = Math.min(4, Math.max(2, saved.length));
      setCount(c);
      setPlayers(makeDefaultRows(c, saved));
    }
    if (new URLSearchParams(window.location.search).get('host') === '1') setHost(true);
  }, []);

  function changeCount(n) {
    setCount(n);
    setOpenPicker(null);
    setError('');
    setPlayers((prev) => {
      if (prev.length === n) return prev;
      if (prev.length > n) return prev.slice(0, n);
      const next = prev.slice();
      while (next.length < n) {
        const idx = next.length;
        const used = new Set(next.map((x) => x.animalId));
        const free = HUNTER_ANIMALS.find((a) => !used.has(a.id)) || HUNTER_ANIMALS[idx % HUNTER_ANIMALS.length];
        next.push({ name: '', gender: idx % 2 === 0 ? 'female' : 'male', animalId: free.id });
      }
      return next;
    });
  }

  function updateRow(idx, patch) {
    setPlayers((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
    setError('');
  }

  async function start() {
    setError('');
    const filled = players.slice(0, count).map((p, i) => ({
      name: ((p.name || '').trim() || tCore('hunter.playerDefault', [langs[0]], { n: i + 1 })).slice(0, 24),
      gender: p.gender || (i % 2 === 0 ? 'female' : 'male'),
      animalId: p.animalId || HUNTER_ANIMALS[i % HUNTER_ANIMALS.length].id,
    }));
    const seen = new Set();
    for (const p of filled) {
      const k = p.name.toLowerCase();
      if (seen.has(k)) {
        setError(t('err.duplicateName', { name: p.name }));
        return;
      }
      seen.add(k);
    }

    fs.enterFs();
    setBusy(true);
    try {
      const prev = end.prev();
      const d = await api('/api/hunter-babies/start', {
        method: 'POST',
        body: { players: filled, durationSec, ...(host ? { host: true } : {}), ...(prev ? { prev } : {}) },
      });
      end.clear();
      end.reset();
      save(STORE_PLAYERS, filled.map(({ name, gender }) => ({ name, gender })));
      setGame(d);
      setResults(null);
      setRoundKey((k) => k + 1);
      setPhase('play');
      window.scrollTo(0, 0);
    } catch (e) {
      setError(err(e.message));
    } finally {
      setBusy(false);
    }
  }

  async function startQuick() {
    setError('');
    fs.enterFs();
    setBusy(true);
    try {
      const seats = Array.from({ length: count }, (_, i) => ({
        name: tCore('ntp.seatN', [langs[0]], { n: i + 1 }),
        gender: i % 2 === 0 ? 'female' : 'male',
        animalId: HUNTER_ANIMALS[i % HUNTER_ANIMALS.length].id,
      }));
      const d = await api('/api/hunter-babies/start', { method: 'POST', body: { players: seats, durationSec } });
      end.clear(); end.reset();
      setGame({ ...d, quick: true, star: null });
      setResults(null);
      setRoundKey((k) => k + 1);
      setPhase('play');
      window.scrollTo(0, 0);
    } catch (e) {
      setError(err(e.message));
    } finally {
      setBusy(false);
    }
  }

  const handleFinish = useCallback((res) => {
    setResults(res);
    // v20.3 Quick Start: stay on the play screen and overlay the result there.
    if (!(game && game.quick)) setPhase('results');
    if (game && !game.quick && res?.order?.length) {
      end.finish({ order: res.order, room: game.room, ticket: game.ticket, players: game.players });
    }
    window.scrollTo(0, 0);
  }, [game, end]);

  if (phase === 'play' && game) {
    return (
      <>
        <HunterArena key={roundKey} game={game} fs={fs} onFinish={handleFinish} />
        {game.quick && results && (
          <HunterQuickResult
            game={game}
            results={results}
            busy={busy}
            onRestart={startQuick}
            onPlayers={() => { setGame(null); setResults(null); setPhase('setup'); }}
          />
        )}
      </>
    );
  }

  if (phase === 'results' && game && results) {
    return (
      <>
        <Top fs={fs} />
        <HunterResults
          game={game}
          results={results}
          end={end}
          busy={busy}
          onAgain={game.quick ? startQuick : start}
          onPlayers={() => { setGame(null); setResults(null); setPhase('setup'); }}
        />
      </>
    );
  }

  return (
    <>
      <Top fs={fs} />
      {host && <p className="host-note" data-host-note>🎛️ {t('setup.hostHunter')}</p>}
      {!host && (
        <div className="ntp-mode-tabs" role="tablist" data-hunter-setup-mode={setupMode}>
          <button type="button" role="tab" className={`mode-btn ${setupMode === 'quick' ? 'on' : ''}`} aria-selected={setupMode === 'quick'} data-mode="quick" onClick={() => { setSetupMode('quick'); setError(''); }}>⚡ {t('ntp.quickStart')}</button>
          <button type="button" role="tab" className={`mode-btn ${setupMode !== 'quick' ? 'on' : ''}`} aria-selected={setupMode !== 'quick'} data-mode="named" onClick={() => setSetupMode('named')}>👥 {t('ntp.namedPlayers')}</button>
        </div>
      )}
      {setupMode === 'quick' && !host && <p className="ntp-hint" data-quick-hint>{t('hunter.quickHint')}</p>}

      <div className="section">
        <div className="label">{t('hunter.playersCount')}</div>
        <div className="hunter-counts">
          {[2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              className={`mode-btn ${count === n ? 'on' : ''}`}
              data-count={n}
              aria-pressed={count === n}
              onClick={() => changeCount(n)}
            >
              {n}P
            </button>
          ))}
        </div>
      </div>

      {(setupMode !== 'quick' || host) && <div className="section">
        <div className="hunter-dur-head">
          <div className="label" style={{ margin: 0 }}>{t('hunter.duration')}</div>
          <span className="hunter-dur-val" data-duration-val>{formatTime(durationSec)}</span>
        </div>
        <input
          type="range"
          className="hunter-slider"
          data-act="duration-slider"
          min={MIN_DURATION}
          max={MAX_DURATION}
          step={DURATION_STEP}
          value={durationSec}
          aria-label={t('hunter.duration')}
          onChange={(e) => setDurationSec(cleanDuration(Number(e.target.value)))}
        />
        <div className="hunter-dur-ticks">
          <span>15s</span>
          <span>60s</span>
          <span>2:00</span>
        </div>
      </div>}

      {(setupMode !== 'quick' || host) && <div className="section">
        <div className="label">{t('setup.whosPlaying')}</div>
        <div className="hunter-player-list">
          {players.slice(0, count).map((p, i) => {
            const anim = animalById(p.animalId, i);
            const pal = ZONE_PALETTES[i % ZONE_PALETTES.length];
            const isOpen = openPicker === i;
            return (
              <div key={i} className="hunter-player-card" style={{ borderColor: pal.border }}>
                <div className="hunter-player-row">
                  <button
                    type="button"
                    className="hunter-animal-btn"
                    data-animal-pick={i}
                    aria-label={t('hunter.pickAnimal')}
                    onClick={() => setOpenPicker(isOpen ? null : i)}
                    style={{ borderColor: pal.border }}
                  >
                    <span className="hab-parent">{anim.emoji}</span>
                    <span className="hab-baby">{anim.babyEmoji}</span>
                  </button>
                  <input
                    className="input"
                    data-idx={i}
                    value={p.name}
                    readOnly={!!p.own}
                    maxLength={24}
                    placeholder={t('hunter.playerDefault', { n: i + 1 })}
                    aria-label={t('setup.playerName', { n: i + 1 })}
                    onChange={(e) => updateRow(i, { name: e.target.value })}
                  />
                </div>
                {isOpen && (
                  <div className="hunter-animal-grid" data-animal-grid={i}>
                    {HUNTER_ANIMALS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        className={`hunter-animal-opt ${p.animalId === a.id ? 'on' : ''}`}
                        onClick={() => { updateRow(i, { animalId: a.id }); setOpenPicker(null); }}
                      >
                        <span>{a.emoji}{a.babyEmoji}</span>
                        <small>{tx(a.name)}</small>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>}

      {error && <div className="error" role="alert">{error}</div>}

      <div className="section">
        <button className="btn btn-primary" data-act="start" disabled={busy} onClick={setupMode === 'quick' && !host ? startQuick : start}>
          {busy ? t('setup.starting') : t('hunter.start', { time: formatTime(durationSec) })}
        </button>
      </div>

      <aside className="note hunter-rules">
        <p style={{ margin: '0 0 6px' }}>{t('hunter.howToPlay')}</p>
        <p style={{ margin: 0 }}>🍺 <b>{t('hunter.ruleInstant')}</b> · {t('hunter.ruleEnd')}</p>
      </aside>
    </>
  );
}

// v20.3 Hunter & Babies Quick Start result: flashing WIN / LOSE + drink stamps on each seat's corner of the play board.
function HunterQuickResult({ game, results, busy, onRestart, onPlayers }) {
  const { t } = useI18n();
  const { rows, winners, drinkers } = results;
  const n = rows.length;
  const corner = (i) => {
    if (n === 2) return i === 0 ? 'top' : 'bottom';
    if (n === 3) return ['top', 'br', 'bl'][i];
    return ['tl', 'tr', 'bl', 'br'][i];
  };
  return (
    <div className="hq-layer" data-hunter-quick-result role="status">
      {rows.map((r, i) => {
        const win = winners.includes(r.name);
        const lose = drinkers.includes(r.name);
        if (!win && !lose) return null;
        return (
          <div key={r.name} className={`qr-corner hq-corner hq-${corner(i)} ${lose && !win ? 'lose' : 'win'}`} data-hq={win ? (lose ? 'win-drink' : 'win') : 'lose'} data-hq-name={r.name}>
            {win && <div className="qr-stamp win">🏆 {t('race.winStamp')}</div>}
            {lose && !win && <div className="qr-stamp lose">{t('race.loseStamp')}</div>}
            <div className="qr-who">{r.animal?.emoji} {r.name} {r.animal?.babyEmoji || '🐥'}×{r.babies}</div>
            {lose && (
              <div className="ntp-pen-stamp tone-fire qr-drink" data-hq-drink>
                <span>🍺 {t('race.drink')}</span>
                <ThaiPronounceButton text={`${tCore('ntp.seatN', ['th'], { n: i + 1 })} ${tCore('race.loseStamp', ['th'])} ${tCore('race.drink', ['th'])}`} />
              </div>
            )}
            {win && !lose && <ThaiPronounceButton text={`${tCore('ntp.seatN', ['th'], { n: i + 1 })} ${tCore('race.winStamp', ['th'])}`} />}
          </div>
        );
      })}
      <div className="hq-actions" data-hq-actions>
        <button type="button" className="btn btn-primary" data-act="quick-restart" disabled={busy} onClick={onRestart}>🔁 {t('hunter.restart')}</button>
        <button type="button" className="btn btn-ghost" data-act="quick-players" onClick={onPlayers}>👥 {t('hunter.changePlayers')}</button>
      </div>
    </div>
  );
}
