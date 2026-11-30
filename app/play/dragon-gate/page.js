'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { api } from '@/components/api';
import PlayerRows from '@/components/party/PlayerRows';
import PlayerTag from '@/components/party/PlayerTag';
import useNoSelect from '@/components/party/useNoSelect';
import StarAnnounce from '@/components/party/StarAnnounce';
import StarBadge from '@/components/party/StarBadge';
import EndWheel from '@/components/party/EndWheel';
import useEndWheel from '@/components/party/useEndWheel';
import useOwnPlayer from '@/components/party/useOwnPlayer';
import { setPics, Face } from '@/components/party/pics';
import { STORE_PLAYERS, MAX, blank, save, loadPlayers, checkPlayers } from '@/components/party/store';
import { defaultDecks, DEFAULT_BANKROLL, BANKROLL_MIN, BANKROLL_MAX, BANKROLL_STEP, cleanBankroll, DEFAULT_ANTE, MIN_BET, BET_STEP, clampBet, stepBet } from '@/lib/dragon-gate/engine.js';

const STORE_BANKROLL = 'partygames.gate.bankroll';
import Card from '@/components/dragon-gate/Card';
import Flash from '@/components/dragon-gate/Flash';
import LuckWheel from '@/components/dragon-gate/LuckWheel';

const Confetti = dynamic(() => import('@/components/play/Confetti'), { ssr: false });

const Top = ({ right }) => (
  <div className="topbar" style={{ marginTop: 8 }}>
    <Link className="icon-btn" href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>← Games</Link>
    <h2>🃏 Dragon Gate</h2>
    {right || <span style={{ width: 44 }} />}
  </div>
);

const filledCount = (players) => players.filter((p) => p.name.trim()).length;

export default function DragonGate() {
  useNoSelect();
  const [players, setPlayers] = useState([blank(), blank()]);
  const [missing, setMissing] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deckPick, setDeckPick] = useState(null); // null = use the default for this count
  const [game, setGame] = useState(null);
  const [bet, setBet] = useState(MIN_BET);
  const [guess, setGuess] = useState(null);
  const [flash, setFlash] = useState(null);
  const [luckSpin, setLuckSpin] = useState(null); // { slices, winner, kind } while the wheel animates
  const [host, setHost] = useState(false);
  useOwnPlayer(host, setPlayers);
  const end = useEndWheel('dragon-gate');

  const n = Math.max(2, filledCount(players));
  const decks = deckPick ?? defaultDecks(n);
  const [bankroll, setBankroll] = useState(DEFAULT_BANKROLL);

  useEffect(() => { setPics(game?.pics); }, [game?.pics]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('host') === '1') setHost(true);
    const p = loadPlayers();
    if (p) setPlayers(p);
    try { setBankroll(cleanBankroll(Number(localStorage.getItem(STORE_BANKROLL)))); } catch {}
  }, []);
  useEffect(() => {
    if (!game || game.phase === 'bet') return undefined;
    if (game.flash) setFlash(game.flash);
    return undefined;
  }, [game?.flash, game?.third, game?.phase, game?.luck?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (game?.phase === 'bet' && game.betMin != null) setBet(game.betMin);
    if (game?.phase === 'bet') setGuess(null);
  }, [game?.phase, game?.current, game?.betMin, game?.posts?.[0]?.label, game?.posts?.[1]?.label]);

  function apply(d, { spun } = {}) {
    setGame(d);
    if (d.flash && d.phase !== 'bet') setFlash(d.flash);
    if (d.phase === 'over' && d.order?.length) end.finish({ order: d.order, room: d.room || null, ticket: d.wheelTicket || null });
    if (spun) setLuckSpin(null);
  }

  async function start() {
    setError(''); setMissing([]); end.reset(); setFlash(null); setLuckSpin(null);
    const c = checkPlayers(players);
    if (c.error) { setError(c.error); setMissing(c.missing || []); return; }
    setBusy(true);
    try {
      const prev = end.prev();
      const d = await api('/api/dragon-gate/start', { method: 'POST', body: { players: c.filled, decks, bankroll, ...(host ? { host: true } : {}), ...(prev ? { prev } : {}) } });
      end.clear(); save(STORE_PLAYERS, c.filled); setPlayers(c.filled);
      setGame(d); setBet(d.betMin || MIN_BET); setGuess(null); window.scrollTo(0, 0);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }

  async function send(action, extra = {}) {
    if (busy || !game) return null;
    setBusy(true); setError('');
    try {
      const d = await api('/api/dragon-gate/action', {
        method: 'POST',
        body: { action, ...extra, ...(game.room ? { room: game.room } : { ticket: game.ticket }) },
      });
      if (action === 'luck') {
        setGame(d);
        setLuckSpin({ slices: game.luckSlices, winner: d.luck?.id, kind: game.luckKind });
        if (d.flash) setFlash(d.flash);
        return d;
      }
      apply(d);
      return d;
    } catch (e) { setError(e.message); return null; } finally { setBusy(false); }
  }

  function onLuckDone() {
    if (!game) return;
    if (game.phase === 'over' && game.order?.length) end.finish({ order: game.order, room: game.room || null, ticket: game.wheelTicket || null });
    setLuckSpin(null);
  }

  if (!game) {
    return (
      <>
        <Top />
        <div className="section">
          <div className="row" style={{ alignItems: 'center' }}>
            <div className="label" style={{ margin: 0 }}>Who’s shooting?</div>
            <div className="count" style={{ textAlign: 'right' }}>{players.length} / {MAX}</div>
          </div>
          <PlayerRows players={players} setPlayers={setPlayers} missing={missing} onFixed={() => { setMissing([]); setError(''); }} />
        </div>
        {host && <p className="host-note" data-host-note>🎛️ New Dragon Gate room under your login (from your Rooms page). Your session’s ⭐ player is shown to everyone with a badge and a perk list.</p>}
        <div className="label" style={{ marginTop: 16 }}>Decks</div>
        <div className="mode-pick dg-decks" role="group" aria-label="Number of decks">
          {[2, 3, 4].map((d) => (
            <button key={d} type="button" className={`mode-btn ${decks === d ? 'on' : ''}`} data-act={`decks-${d}`} aria-pressed={decks === d}
              onClick={() => setDeckPick(d)}>{d} deck{d > 1 ? 's' : ''}{d === defaultDecks(n) ? ' · default' : ''}</button>
          ))}
        </div>
        <div className="dg-coins" data-setup-coins>
          <div className="row" style={{ alignItems: 'baseline' }}>
            <span className="label" style={{ margin: 0 }}>Starting coins</span>
            <b className="dg-coins-val" data-bankroll={bankroll}>{bankroll} 🪙{bankroll === DEFAULT_BANKROLL ? <small> default</small> : null}</b>
          </div>
          <input type="range" min={BANKROLL_MIN} max={BANKROLL_MAX} step={BANKROLL_STEP} value={bankroll} data-act="bankroll"
            aria-label="Starting coins per player" aria-valuetext={`${bankroll} coins`}
            onChange={(e) => { const v = cleanBankroll(Number(e.target.value)); setBankroll(v); try { localStorage.setItem(STORE_BANKROLL, String(v)); } catch {} }} />
          <div className="dg-coins-scale" aria-hidden="true"><span>{BANKROLL_MIN}</span><span>{BANKROLL_MAX}</span></div>
        </div>
        <p className="count" style={{ textAlign: 'center', marginTop: 8 }} data-setup-defaults>
          Each player starts with <b>{bankroll}</b> Animal coins · ante <b>{DEFAULT_ANTE}</b> each game · pot starts at <b>{DEFAULT_ANTE * n}</b> · min bet <b>{MIN_BET}</b>
        </p>
        <div className="race-rules" aria-label="How to play">
          <span>🃏 Two posts</span><span>🎯 Shoot between</span><span>🪙 Max bet = the pot</span><span>🐔 Chicken out = 0</span><span>💥 Hit a post = ×2</span><span>🎴 Pair / next-door = High or Low, match = ×3</span><span>🎡 Try My Luck</span><span>🍺 First to 0 coins drinks · game over</span>
        </div>
        <div className="error" role="alert">{error}</div>
        <div className="section">
          <button className="btn btn-primary" data-act="start" disabled={busy} onClick={() => start()}>{busy ? 'Dealing…' : 'Open the gate 🃏'}</button>
        </div>
      </>
    );
  }

  const g = game;
  const animals = g.animals || {};
  const genders = g.genders || {};
  const current = g.current;
  const isOver = g.phase === 'over';

  if (isOver && !luckSpin) {
    const order = g.order || [];
    const drinkers = g.drinkers || [];
    return (
      <>
        <Top />
        {drinkers.length > 0 && (
          <div className="dg-drink" data-drinkers={drinkers.join(',')} role="alert">
            <div className="dg-drink-faces">
              {drinkers.map((name) => <Face key={name} name={name} emoji={animals[name]?.role === 'human' ? '🧍' : animals[name]?.emoji || '🐾'} size={88} />)}
            </div>
            <div className="dg-drink-big">🍺 {drinkers.join(' & ')} {drinkers.length > 1 ? 'DRINK' : 'DRINKS'}!</div>
            <p className="dg-drink-sub">Out of Animal coins — bottoms up! 🥳 Game over.</p>
          </div>
        )}
        <div className="champion" data-champion={order[0] || ''}>
          <div className="crown" aria-hidden="true">👑</div>
          <div className="champ-title">Dragon Gate</div>
          <ol className="dg-rank-list" data-final-order={order.join(',')}>
            {order.map((name, i) => (
              <li key={name} data-place={i + 1} className={i === 0 ? 'first' : ''}>
                <span className="dg-place">{i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}</span>
                <PlayerTag name={name} animals={animals} genders={genders} bold={i === 0} />
                {g.star?.player === name && <StarBadge label={g.star.label} />}
                <span className="dg-coin-n">{g.coins?.[name] ?? 0} 🪙</span>
              </li>
            ))}
          </ol>
        </div>
        <EndWheel end={end} label={g.star?.label} />
        <Confetti />
        <div className="section row">
          <button className="btn btn-primary" data-act="rematch" disabled={busy} onClick={() => start()}>Again 🔁</button>
          <button className="btn btn-ghost" data-act="new-players" onClick={() => { setGame(null); end.reset(); }}>Players</button>
        </div>
      </>
    );
  }

  const posts = g.posts || [];
  const lo = posts[0] && posts[1] ? Math.min(posts[0].value, posts[1].value) : 0;
  const hi = posts[0] && posts[1] ? Math.max(posts[0].value, posts[1].value) : 0;
  const hint = !posts[0] ? '' : g.mode === 'highlow'
    ? (posts[0].value === posts[1].value ? `Pair of ${posts[0].rank}s — guess High or Low` : `${posts[0].rank} and ${posts[1].rank} are next door — guess High or Low`)
    : `Shoot between ${lo === posts[0].value ? posts[0].rank : posts[1].rank} and ${hi === posts[0].value ? posts[0].rank : posts[1].rank}`;

  return (
    <>
      <Top right={<button type="button" className="icon-btn" data-act="end-game" disabled={busy} onClick={() => send('end')} title="End game">End</button>} />
      <div className="dg-table" data-phase={g.phase} data-current={current || ''}>
        <div className="dg-pot" data-pot={g.pot}>
          <span className="label" style={{ margin: 0 }}>Pot</span>
          <strong>{g.pot}</strong>
          <span className="count">Animal coins</span>
        </div>
        <div className="turn" style={{ margin: '8px 0 6px' }}>
          <div className="pass">Pass the phone to</div>
          <div className="who" data-turn-name={current}>
            <PlayerTag name={current} animals={animals} genders={genders} bold />
            {g.star?.player === current && <StarBadge label={g.star.label} />}
          </div>
          <p className="dg-hint" data-mode={g.mode}>{hint}</p>
        </div>
        <div className="dg-gate" data-posts={(posts.map((c) => c.label).join(',')) || ''}>
          <Card card={posts[0]} deal />
          <div className="dg-gap" aria-hidden="true">{g.mode === 'highlow' ? '⬆⬇' : '⛩'}</div>
          <Card card={posts[1]} deal />
        </div>
        <div className="dg-third">
          {g.third ? <Card card={g.third} deal /> : <Card ghost />}
        </div>
        {g.outcome && g.phase !== 'bet' && (
          <p className={`dg-outcome ${g.outcome}`} data-outcome={g.outcome}>{g.flash}</p>
        )}
      </div>

      {g.seen && (
        <details className="dg-seen" data-seen>
          <summary aria-label="Cards">👁 {g.seen.pile}</summary>
          <div className="dg-seen-grid">
            {g.seen.ranks.map((r) => (
              <div key={r.rank} className={r.left === 0 ? 'gone' : ''} data-seen-rank={r.rank} data-dealt={r.dealt} data-left={r.left}>
                <b>{r.rank}</b><span>{r.dealt}</span><i>{r.left}</i>
              </div>
            ))}
          </div>
          <p className="dg-seen-foot">out · <i>left</i> · pile {g.seen.pile}/{g.seen.total}{g.seen.shuffles ? ` · reshuffled ×${g.seen.shuffles}` : ''}</p>
        </details>
      )}
      <ul className="dg-banks" data-banks>
        {g.players.map((name) => (
          <li key={name} data-player={name} className={`${name === current ? 'on' : ''} ${(g.out || []).includes(name) ? 'out' : ''}`}>
            <PlayerTag name={name} animals={animals} genders={genders} />
            {g.star?.player === name && <StarBadge label={g.star.label} />}
            <span className="dg-coin-n">{g.coins?.[name] ?? 0}</span>
          </li>
        ))}
      </ul>

      {g.phase === 'bet' && (
        <div className="dg-controls" data-controls="bet">
          {g.mode === 'highlow' && (
            <div className="mode-pick dg-guess" role="group" aria-label="High or Low">
              <button type="button" className={`mode-btn ${guess === 'low' ? 'on' : ''}`} data-act="guess-low" aria-pressed={guess === 'low'} onClick={() => setGuess('low')}>⬇ Low</button>
              <button type="button" className={`mode-btn ${guess === 'high' ? 'on' : ''}`} data-act="guess-high" aria-pressed={guess === 'high'} onClick={() => setGuess('high')}>⬆ High</button>
            </div>
          )}
          <div className="dg-bet" data-bet-min={g.betMin} data-bet-max={g.betMax}>
            <div className="row" style={{ alignItems: 'center' }}>
              <button type="button" className="icon-btn" data-act="bet-minus" disabled={bet <= g.betMin} onClick={() => setBet((x) => stepBet(x, -1, g.pot, g.coins[current]))}>−20</button>
              <div className="dg-bet-amt" data-bet={bet}>{bet} 🪙</div>
              <button type="button" className="icon-btn" data-act="bet-plus" disabled={bet >= g.betMax} onClick={() => setBet((x) => stepBet(x, +1, g.pot, g.coins[current]))}>+20</button>
            </div>
            <input type="range" min={g.betMin} max={g.betMax} step={BET_STEP} value={Math.min(g.betMax, Math.max(g.betMin, bet))}
              aria-label="Bet amount" disabled={g.betMax <= g.betMin}
              onChange={(e) => setBet(clampBet(Number(e.target.value), g.pot, g.coins[current]))} />
            <div className="dg-bet-chips">
              <button type="button" className="small-btn" onClick={() => setBet(g.betMin)}>Min {g.betMin}</button>
              {g.betMax > g.betMin && <button type="button" className="small-btn" onClick={() => setBet(clampBet(Math.floor(g.pot / 2), g.pot, g.coins[current]))}>Half pot</button>}
            </div>
            <p className="count" style={{ textAlign: 'center', margin: '6px 0 0' }} data-bet-cap={g.betMax}>Max bet {g.betMax} = {g.coins[current] <= g.pot ? 'all your coins' : 'the pot'}</p>
          </div>
          <div className="section row">
            <button className="btn btn-chicken" data-act="chicken" disabled={busy} onClick={() => send('chicken')}>🐔 Chicken out</button>
            <button className="btn btn-primary" data-act="bet" disabled={busy || g.betMax <= 0 || (g.mode === 'highlow' && !guess)}
              onClick={() => send('bet', { amount: bet, ...(g.mode === 'highlow' ? { guess } : {}) })}>
              {g.mode === 'highlow' ? `Guess ${guess || '…'} · ${bet}` : `Shoot ${bet} 🪙`}
            </button>
          </div>
          <div className="section" style={{ marginTop: 10 }}>
            <button className="btn btn-dare" data-act="all-in" disabled={busy || g.betMax <= 0 || (g.mode === 'highlow' && !guess)}
              onClick={() => { setBet(g.betMax); send('bet', { amount: g.betMax, ...(g.mode === 'highlow' ? { guess } : {}) }); }}>
              🔥 {g.coins[current] <= g.pot ? 'All in' : 'Max'} · {g.betMax} 🪙{g.mode === 'highlow' && !guess ? ' (pick High or Low)' : ''}
            </button>
          </div>
        </div>
      )}

      {g.phase === 'star-shot' && (
        <div className="dg-controls" data-controls="star-shot">
          <p className="count" style={{ textAlign: 'center' }}>⭐ Star shot — flip one extra card. That result stands.</p>
          <div className="section row">
            <button className="btn btn-ghost" data-act="skip-star-shot" disabled={busy} onClick={() => send('skip-star-shot')}>Skip</button>
            <button className="btn btn-primary" data-act="star-shot" disabled={busy} onClick={() => send('star-shot')}>⭐ Star shot</button>
          </div>
        </div>
      )}

      {g.phase === 'luck' && !luckSpin && (
        <div className="dg-controls" data-controls="luck">
          <p className="count" style={{ textAlign: 'center' }}>
            {g.current} owes <b>{g.owed}</b> coins{g.owed < (g.bet || 0) * (g.outcome === 'x3' ? 3 : g.outcome === 'x2' ? 2 : 1) ? ' (all in)' : ''}.
          </p>
          {g.luckKind === 'star' && <p className="count" style={{ textAlign: 'center' }}>⭐ Star Luck is a kinder wheel.</p>}
          <LuckWheel slices={g.luckSlices} kind={g.luckKind} />
          <div className="section row">
            <button className="btn btn-ghost" data-act="skip-luck" disabled={busy} onClick={() => send('skip-luck')}>Pay {g.owed} 🪙</button>
            <button className="btn btn-primary" data-act="luck" disabled={busy} onClick={() => send('luck')}>🎡 TRY MY LUCK</button>
          </div>
        </div>
      )}

      {luckSpin && (
        <div className="dg-controls" data-controls="luck-spin">
          <LuckWheel key={luckSpin.winner} slices={luckSpin.slices} winner={luckSpin.winner} kind={luckSpin.kind} onDone={onLuckDone} />
        </div>
      )}

      {g.phase === 'result' && !luckSpin && (
        <div className="dg-controls" data-controls="result">
          {g.sips?.all && <div className="dg-sips" data-sips="all" role="status">🍻 Table toast — everyone takes <b>1 sip</b>. {g.current} pays 0 coins.</div>}
          {g.sips && !g.sips.all && <div className="dg-sips" data-sips={g.sips.count} role="status"><PlayerTag name={g.sips.player} animals={animals} genders={genders} /> takes <b>{g.sips.count} sip{g.sips.count === 1 ? '' : 's'}</b> and pays 0 coins.</div>}
          {g.luck && !g.sips && (
            <p className="count" style={{ textAlign: 'center' }} data-luck-id={g.luck.id}>
              {g.luck.label}: {g.luck.id === 'all-clear' ? 'pays 0' : g.luck.id === 'half-off' ? `pays ${g.paid} coins` : g.luck.id === 'double-pay' ? `pays ${g.paid} coins` : ''}
              {g.allIn ? ' · all in' : ''}
            </p>
          )}
          {g.paid > 0 && !g.sips && !g.luck && <p className="count" style={{ textAlign: 'center' }}>{g.current} pays <b>{g.paid}</b> coins{g.allIn ? ' · all in' : ''}.</p>}
          {g.paid < 0 && <p className="count" style={{ textAlign: 'center' }}>{g.current} takes <b>{-g.paid}</b> coins from the pot.</p>}
          {g.outcome === 'chicken' && <p className="count" style={{ textAlign: 'center' }}>No coins move this turn.</p>}
          {g.refill && <div className="dg-refill" data-refill={g.refill.pot} role="status">Pot emptied — everyone antes {g.refill.ante}. New pot: <b>{g.refill.pot}</b> 🪙</div>}
          <div className="section">
            <button className="btn btn-primary" data-act="next" disabled={busy} onClick={() => send('next')}>Next ➜</button>
          </div>
        </div>
      )}

      <div className="error" role="alert">{error}</div>
      {g.room && <p className="count" style={{ textAlign: 'center' }} data-gate-room={g.room.code}>Room {g.room.code} · saved under your login</p>}
      <StarAnnounce star={g.star} />
      {flash && <Flash text={flash} onDone={() => setFlash(null)} />}
    </>
  );
}
