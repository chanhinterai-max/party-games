'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { api } from '@/components/api';
import useNoSelect from '@/components/party/useNoSelect';
import useFullscreenPlay from '@/components/party/useFullscreenPlay';
import FullscreenButton from '@/components/party/FullscreenButton';
import { useI18n } from '@/components/i18n/LanguageProvider';
import useEndWheel from '@/components/party/useEndWheel';
import useOwnPlayer from '@/components/party/useOwnPlayer';
import { setPics } from '@/components/party/pics';
import { STORE_PLAYERS, loadPlayers, save } from '@/components/party/store';
import { MIN_PLAYERS, MAX_PLAYERS, ROUND_OPTIONS, DEFAULT_ROUNDS, finalOrder, quickSeatNames, PENALTY_MODES } from '@/lib/nam-tao-pu-pla/engine';

const NamTaoBoard = dynamic(() => import('@/components/nam-tao-pu-pla/NamTaoBoard'), { ssr: false });
const NamTaoResults = dynamic(() => import('@/components/nam-tao-pu-pla/NamTaoResults'), { ssr: false });
const SpinWheel = dynamic(() => import('@/components/party/SpinWheel'), { ssr: false });

function Top({ right, fs }) {
  const { t } = useI18n();
  return (
    <div className="topbar" style={{ marginTop: 8 }}>
      <Link className="icon-btn" href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>
        ← {t('nav.games')}
      </Link>
      <h2>🎲 {t('game.namtao')}</h2>
      <span className="row-tight">
        {fs && <FullscreenButton fs={fs} compact />}
        {right || null}
      </span>
    </div>
  );
}

function makeRows(count, saved) {
  return Array.from({ length: count }, (_, i) => {
    const s = saved?.[i];
    return { name: s?.name || '', gender: s?.gender || (i % 2 === 0 ? 'female' : 'male'), own: !!s?.own };
  });
}

export default function NamTaoPage() {
  useNoSelect();
  const { t, err } = useI18n();
  const [count, setCount] = useState(4);
  const [rounds, setRounds] = useState(DEFAULT_ROUNDS);
  const [players, setPlayers] = useState(() => makeRows(4, null));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [host, setHost] = useState(false);
  const [game, setGame] = useState(null);
  const [finalState, setFinalState] = useState(null);
  const [phase, setPhase] = useState('setup');
  const [roundKey, setRoundKey] = useState(0);
  const [mode, setMode] = useState('named'); // 'quick' (no names) | 'named' — Named stays the default setup
  const [quickRounds, setQuickRounds] = useState(0);
  const [penaltyMode, setPenaltyMode] = useState('per_match'); // Quick Start defaults to Endless

  const fs = useFullscreenPlay(phase === 'play');
  useOwnPlayer(host, setPlayers);
  const end = useEndWheel('nam-tao-pu-pla');

  useEffect(() => { setPics(game?.pics); }, [game?.pics]);

  useEffect(() => {
    const saved = loadPlayers();
    if (saved?.length >= 2) {
      const c = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, saved.length));
      setCount(c);
      setPlayers(makeRows(c, saved));
    }
    if (new URLSearchParams(window.location.search).get('host') === '1') setHost(true);
  }, []);

  function changeCount(n) {
    const c = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, n));
    setCount(c);
    setError('');
    setPlayers((prev) => {
      if (prev.length === c) return prev;
      if (prev.length > c) return prev.slice(0, c);
      const next = prev.slice();
      while (next.length < c) next.push({ name: '', gender: next.length % 2 === 0 ? 'female' : 'male' });
      return next;
    });
  }

  async function start() {
    setError('');
    const filled = players.slice(0, count).map((p, i) => ({
      name: (p.name || '').trim() || t('ntp.playerDefault', { n: i + 1 }),
      gender: p.gender || 'female',
    }));
    const seen = new Set();
    for (const p of filled) {
      const k = p.name.toLowerCase();
      if (seen.has(k)) { setError(t('err.duplicateName', { name: p.name })); return; }
      seen.add(k);
    }
    fs.enterFs();
    setBusy(true);
    try {
      const prev = end.prev();
      const d = await api('/api/nam-tao-pu-pla/start', {
        method: 'POST',
        body: { players: filled, rounds, ...(host ? { host: true } : {}), ...(prev ? { prev } : {}) },
      });
      end.clear();
      end.reset();
      save(STORE_PLAYERS, filled.map(({ name, gender }) => ({ name, gender })));
      setGame({ ...d, penaltyMode });
      setFinalState(null);
      setRoundKey((k) => k + 1);
      setPhase('play');
      window.scrollTo(0, 0);
    } catch (e) {
      setError(err(e.message));
    } finally {
      setBusy(false);
    }
  }

  function startQuick() {
    fs.enterFs();
    end.clear();
    end.reset();
    setGame({ quick: true, players: quickSeatNames(count), rounds: quickRounds, penaltyMode });
    setFinalState(null);
    setRoundKey((k) => k + 1);
    setPhase('play');
    window.scrollTo(0, 0);
  }

  const handleFinish = useCallback((st) => {
    setFinalState(st);
    setPhase('results');
    if (game && !game.quick) end.finish({ order: finalOrder(st), room: game.room, ticket: game.ticket, players: game.players });
    try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch { window.scrollTo(0, 0); }
  }, [game, end]);

  if (phase === 'play' && game) {
    return (
      <NamTaoBoard
        key={roundKey}
        game={game}
        fs={fs}
        SpinWheel={SpinWheel}
        onFinish={handleFinish}
        onHome={() => { setGame(null); setFinalState(null); setPhase('setup'); }}
      />
    );
  }

  if (phase === 'results' && game?.quick) {
    return (
      <>
        <Top fs={fs} />
        <div className="ntp-result win" data-quick-done style={{ textAlign: 'center' }}>
          <div className="ntp-result-title">🎲 {t('ntp.quickDone')}</div>
        </div>
        <div className="section" style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <button className="btn btn-primary" data-act="quick-again" onClick={startQuick}>🎲 {t('ntp.start')}</button>
          <Link className="btn" href="/" data-act="quick-home">🏠 {t('nav.games')}</Link>
        </div>
      </>
    );
  }

  if (phase === 'results' && game && finalState) {
    return (
      <>
        <Top fs={fs} />
        <NamTaoResults
          game={game}
          state={finalState}
          end={end}
          busy={busy}
          onAgain={start}
          onPlayers={() => { setGame(null); setFinalState(null); setPhase('setup'); }}
        />
      </>
    );
  }

  return (
    <>
      <Top fs={fs} />
      {host && mode === 'named' && <p className="host-note" data-host-note>🎛️ {t('setup.hostNamTao')}</p>}

      <div className="ntp-mode-tabs" role="tablist" data-ntp-mode={mode}>
        <button type="button" role="tab" className={`mode-btn ${mode === 'quick' ? 'on' : ''}`} aria-selected={mode === 'quick'} data-mode="quick" onClick={() => setMode('quick')}>⚡ {t('ntp.quickStart')}</button>
        <button type="button" role="tab" className={`mode-btn ${mode === 'named' ? 'on' : ''}`} aria-selected={mode === 'named'} data-mode="named" onClick={() => setMode('named')}>👥 {t('ntp.namedPlayers')}</button>
      </div>

      <div className="section">
        <div className="label">{t('ntp.playersCount')}: <b data-count-val>{count}</b></div>
        <div className="ntp-count-row">
          <button type="button" className="mode-btn" data-act="count-minus" aria-label="-1" onClick={() => changeCount(count - 1)}>−</button>
          <input
            type="range"
            className="hunter-slider ntp-count-slider"
            data-act="count-slider"
            min={MIN_PLAYERS}
            max={MAX_PLAYERS}
            step={1}
            value={count}
            aria-label={t('ntp.playersCount')}
            onChange={(e) => changeCount(Number(e.target.value))}
          />
          <button type="button" className="mode-btn" data-act="count-plus" aria-label="+1" onClick={() => changeCount(count + 1)}>+</button>
        </div>
      </div>

      <div className="section">
        <div className="label">{t('ntp.rounds')}</div>
        <div className="hunter-counts ntp-rounds">
          {ROUND_OPTIONS.map((r) => (
            <button
              key={r}
              type="button"
              className={`mode-btn ${(mode === 'quick' ? quickRounds : rounds) === r ? 'on' : ''}`}
              data-rounds={r}
              aria-pressed={(mode === 'quick' ? quickRounds : rounds) === r}
              onClick={() => (mode === 'quick' ? setQuickRounds(r) : setRounds(r))}
            >
              {r === 0 ? `∞ ${t('ntp.endless')}` : t('ntp.roundsEach', { n: r })}
            </button>
          ))}
        </div>
      </div>

      <div className="section" data-penalty-selector>
        <div className="label">{t('ntp.penaltyMode')}</div>
        <div className="ntp-penalty-opts">
          {PENALTY_MODES.map((m) => (
            <button key={m} type="button" className={`mode-btn ntp-penalty-opt ${penaltyMode === m ? 'on' : ''}`} data-penalty={m} aria-pressed={penaltyMode === m} onClick={() => setPenaltyMode(m)}>
              <b>{m === 'per_match' ? `🎡 ${t('ntp.modePerMatch')}` : `✖️ ${t('ntp.modeMultiplier')}`}</b>
              <small>{m === 'per_match' ? t('ntp.modePerMatchDesc') : t('ntp.modeMultiplierDesc')}</small>
            </button>
          ))}
        </div>
      </div>

      {mode === 'named' && <div className="section">
        <div className="label">{t('setup.whosPlaying')}</div>
        <div className="ntp-player-list">
          {players.slice(0, count).map((p, i) => (
            <input
              key={i}
              className="input"
              data-idx={i}
              value={p.name}
              readOnly={!!p.own}
              maxLength={24}
              placeholder={t('ntp.playerDefault', { n: i + 1 })}
              aria-label={t('setup.playerName', { n: i + 1 })}
              onChange={(e) => { const v = e.target.value; setPlayers((prev) => prev.map((x, j) => (j === i ? { ...x, name: v } : x))); setError(''); }}
            />
          ))}
        </div>
      </div>}

      {mode === 'quick' && <p className="ntp-hint" data-quick-hint>{t('ntp.quickHint')}</p>}
      {error && mode === 'named' && <div className="error" role="alert">{error}</div>}

      <div className="section">
        <button className="btn btn-primary" data-act="start" disabled={busy} onClick={mode === 'quick' ? startQuick : start}>
          {busy ? t('setup.starting') : `🎲 ${t('ntp.start')}`}
        </button>
      </div>

      <aside className="note ntp-rules">
        <p style={{ margin: '0 0 6px' }}>{t('ntp.howToPlay')}</p>
        <p style={{ margin: 0 }}>🍺 <b>{t('ntp.ruleMiss')}</b> · {t('ntp.ruleMatch')}</p>
      </aside>
    </>
  );
}
