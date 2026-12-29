'use client';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useI18n } from '@/components/i18n/LanguageProvider';
import ThaiPronounceButton from '@/components/i18n/ThaiPronounceButton';
import { qrSvgPath } from '@/lib/qrcode';

// Farmer's Dinner stage 1: live room, joining and the lobby circle. Reached by URL only.
const WORKER = process.env.NEXT_PUBLIC_FD_WORKER || 'https://farmers-dinner.party-animal-chan.workers.dev';
const WS_BASE = WORKER.replace(/^http/, 'ws');
const DEVICE_KEY = 'partygames.fd.device.v1';
const PATH = '/play/farmers-dinner';

function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, '');
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'mem-' + Math.random().toString(36).slice(2, 12);
  }
}

function Qr({ url }) {
  const qr = useMemo(() => { try { return qrSvgPath(url, 4); } catch { return null; } }, [url]);
  if (!qr) return null;
  return (
    <svg className="fd-qr" viewBox={`0 0 ${qr.dim} ${qr.dim}`} shapeRendering="crispEdges" role="img" aria-label={url} data-fd-qr={url}>
      <rect width={qr.dim} height={qr.dim} fill="#ffffff" />
      <path d={qr.d} fill="#000000" />
    </svg>
  );
}

function Circle({ room, t }) {
  const n = room.players.length;
  return (
    <div className="fd-circle-wrap">
      <div className="fd-circle" data-fd-circle={n}>
        <div className="fd-track" aria-hidden="true" />
        <div className="fd-farmer" data-fd-farmer aria-label="farmer">🧑‍🌾</div>
        {room.players.map((p, i) => {
          const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(1, n);
          const x = 50 + 40 * Math.cos(a);
          const y = 50 + 40 * Math.sin(a);
          return (
            <div key={p.seat} className={'fd-animal' + (p.you ? ' me' : '') + (p.online ? '' : ' off')}
              style={{ left: x + '%', top: y + '%' }} data-fd-animal={p.animal} data-fd-seat={p.seat}
              data-fd-you={p.you ? '1' : undefined} data-fd-name={p.name || undefined}>
              <span className="fd-emoji">{p.emoji}</span>
              {p.name ? <span className="fd-name">{p.name}</span> : null}
              {p.host ? <span className="fd-host" aria-hidden="true">👑</span> : null}
            </div>
          );
        })}
      </div>
      <div className="fd-count" data-fd-count={room.count}>{t('fd.players', { n: room.count, max: room.max })}</div>
    </div>
  );
}

function FarmersDinner() {
  const { t, langs } = useI18n();
  const params = useSearchParams();
  const codeParam = (params.get('room') || '').trim().toUpperCase();
  const [device, setDevice] = useState('');
  const [mode, setMode] = useState('quick');
  const [hostName, setHostName] = useState('');
  const [joinName, setJoinName] = useState('');
  const [info, setInfo] = useState(null); // GET /rooms/CODE
  const [room, setRoom] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(false);
  const [origin, setOrigin] = useState('');
  const wsRef = useRef(null);
  const wantJoin = useRef(null); // name to send once the socket opens
  const closedByUs = useRef(false);

  useEffect(() => { setDevice(deviceId()); setOrigin(window.location.origin); }, []);

  const errText = (e) => t('fd.err.' + e) === 'fd.err.' + e ? t('fd.err.generic') : t('fd.err.' + e);

  // Joiner landing on ?room=CODE: learn the mode first.
  useEffect(() => {
    if (!codeParam || !device) return undefined;
    let stop = false;
    fetch(WORKER + '/rooms/' + encodeURIComponent(codeParam))
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!stop) setInfo(r.ok ? d : { error: d.error || 'not_found' }); })
      .catch(() => { if (!stop) setInfo({ error: 'offline' }); });
    return () => { stop = true; };
  }, [codeParam, device]);

  const connect = useCallback((code, join) => {
    if (!device) return;
    closedByUs.current = false;
    wantJoin.current = join;
    const open = () => {
      const ws = new WebSocket(WS_BASE + '/rooms/' + code + '/ws?device=' + encodeURIComponent(device));
      wsRef.current = ws;
      ws.onopen = () => {
        if (wantJoin.current) { ws.send(JSON.stringify({ type: 'join', name: wantJoin.current.name || '' })); wantJoin.current = null; }
        else ws.send(JSON.stringify({ type: 'sync' }));
      };
      ws.onmessage = (ev) => {
        if (ev.data === 'pong') return;
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.type === 'state') { setRoom(m.room); setError(''); }
        else if (m.type === 'error') setError(m.error);
        else if (m.type === 'left') { setLeft(true); }
        else if (m.type === 'closed') { setRoom(null); setInfo({ error: 'not_found' }); closedByUs.current = true; }
      };
      ws.onclose = () => {
        if (closedByUs.current || wsRef.current !== ws) return;
        setTimeout(() => { if (!closedByUs.current && wsRef.current === ws) open(); }, 1200);
      };
    };
    open();
  }, [device]);

  // Heartbeat keeps the connection healthy through proxies; answered by the Durable Object without waking it.
  useEffect(() => {
    const id = setInterval(() => { const ws = wsRef.current; if (ws && ws.readyState === 1) ws.send('ping'); }, 30000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => () => { closedByUs.current = true; try { wsRef.current?.close(); } catch {} }, []);

  // Quick joiners: no input, join straight away. Also reconnect a seated device after a refresh.
  const autoTried = useRef(false);
  useEffect(() => {
    if (!codeParam || !info || info.error || !device || autoTried.current || left) return;
    autoTried.current = true;
    connect(codeParam, info.mode === 'quick' ? { name: '' } : null);
  }, [codeParam, info, device, left, connect]);

  // Named joiners who are already seated (refresh) get their state from sync; the form shows only if not seated.
  const send = (msg) => { const ws = wsRef.current; if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };

  async function create() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const r = await fetch(WORKER + '/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode, device, name: hostName }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setError(d.error || 'generic'); return; }
      window.history.replaceState(null, '', PATH + '?room=' + d.code);
      setInfo({ code: d.code, mode: d.mode, phase: 'lobby', count: 1 });
      autoTried.current = true;
      connect(d.code, null);
    } catch { setError('offline'); }
    finally { setBusy(false); }
  }

  function leave() {
    send({ type: 'leave' });
    closedByUs.current = true;
    setTimeout(() => { try { wsRef.current?.close(); } catch {} }, 300);
    setLeft(true);
  }

  const title = (
    <div className="topbar fd-top">
      <Link className="icon-btn" href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', color: 'inherit' }}>← {t('nav.games')}</Link>
      <h2>🌾 {t('fd.title')} <ThaiPronounceButton text={langs.includes('th') ? 'มื้อค่ำชาวนา' : ''} /></h2>
      <span style={{ width: 44 }} />
    </div>
  );

  let body;
  const code = codeParam || info?.code || room?.code;
  if (left) {
    body = (
      <div className="fd-panel" data-fd-screen="left">
        <p className="fd-big">{t('fd.left')}</p>
        <Link className="btn btn-primary" href={PATH} onClick={() => { setLeft(false); setRoom(null); setInfo(null); autoTried.current = false; }}>{t('fd.back')}</Link>
      </div>
    );
  } else if (!codeParam && !room && !info?.code) {
    body = (
      <div className="fd-panel" data-fd-screen="setup">
        <div className="fd-modes" role="tablist">
          <button type="button" role="tab" className={'mode-btn' + (mode === 'quick' ? ' on' : '')} aria-selected={mode === 'quick'} data-fd-mode="quick" onClick={() => setMode('quick')}>⚡ {t('fd.quick')}</button>
          <button type="button" role="tab" className={'mode-btn' + (mode === 'named' ? ' on' : '')} aria-selected={mode === 'named'} data-fd-mode="named" onClick={() => setMode('named')}>👥 {t('fd.named')}</button>
        </div>
        <p className="fd-note">{mode === 'quick' ? t('fd.quickNote') : t('fd.namedNote')}</p>
        {mode === 'named' && (
          <input className="fd-input" data-fd-host-name maxLength={24} value={hostName} placeholder={t('fd.yourName')} aria-label={t('fd.yourName')} onChange={(e) => setHostName(e.target.value)} />
        )}
        <button type="button" className="btn btn-primary fd-create" data-fd-create disabled={busy || !device || (mode === 'named' && !hostName.trim())} onClick={create}>🎉 {t('fd.create')}</button>
        {error && <p className="fd-error" data-fd-error>{errText(error)}</p>}
      </div>
    );
  } else if (info?.error && !room) {
    body = <div className="fd-panel" data-fd-screen="missing"><p className="fd-big" data-fd-error>{errText(info.error)}</p><Link className="btn btn-primary" href={PATH}>{t('fd.back')}</Link></div>;
  } else if (room?.seated) {
    const link = origin + PATH + '?room=' + room.code;
    const playing = room.phase !== 'lobby';
    body = (
      <div className="fd-lobby" data-fd-screen={playing ? room.phase : 'lobby'} data-fd-room={room.code}>
        <div className="fd-roomline">
          <div className="fd-codebox">
            <span className="fd-code-label">{t('fd.roomCode')}</span>
            <b className="fd-code" data-fd-code>{room.code}</b>
          </div>
          {!playing && <Qr url={link} />}
        </div>
        <Circle room={room} t={t} />
        {playing ? (
          <div className="fd-starting" data-fd-starting>{room.phase === 'ended' ? t('fd.ended') : t('fd.starting')}</div>
        ) : (
          <p className="fd-note">{room.count < room.min ? t('fd.waiting') : t('fd.scan')}</p>
        )}
        {error && <p className="fd-error" data-fd-error>{errText(error)}</p>}
        <div className="fd-actions">
          {room.isHost && !playing && (
            <button type="button" className="btn btn-primary" data-fd-start disabled={room.count < room.min} onClick={() => send({ type: 'start' })}>▶ {t('fd.start')}</button>
          )}
          <button type="button" className="btn btn-ghost" data-fd-leave onClick={leave}>{t('fd.leave')}</button>
        </div>
      </div>
    );
  } else if (info && !info.error && info.mode === 'named' && room && !room.seated) {
    body = (
      <div className="fd-panel" data-fd-screen="join">
        <p className="fd-note">{t('fd.roomCode')} <b data-fd-code>{code}</b></p>
        <input className="fd-input" data-fd-join-name maxLength={24} value={joinName} placeholder={t('fd.yourName')} aria-label={t('fd.yourName')} onChange={(e) => setJoinName(e.target.value)} />
        <button type="button" className="btn btn-primary" data-fd-join disabled={!joinName.trim()} onClick={() => { setError(''); send({ type: 'join', name: joinName }); }}>🙌 {t('fd.join')}</button>
        {error && <p className="fd-error" data-fd-error>{errText(error)}</p>}
      </div>
    );
  } else {
    body = <div className="fd-panel" data-fd-screen="loading"><p className="fd-note">{error ? errText(error) : t('fd.connecting')}</p></div>;
  }

  return <div className="fd-stage" data-fd>{title}{body}</div>;
}

export default function Page() {
  return <Suspense fallback={null}><FarmersDinner /></Suspense>;
}
