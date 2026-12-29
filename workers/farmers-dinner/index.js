// Farmer's Dinner sync Worker: one SQLite-backed Durable Object per room, WebSockets with hibernation.
// Stage 2: while the room is playing and someone is connected, the Durable Object runs the movement
// simulation at TICK_HZ and broadcasts compact snapshots. The loop is an in-memory timer, so it stops
// by itself if the object is evicted, and it is restarted on the next connection or message.
import { DurableObject } from 'cloudflare:workers';
import {
  cleanCode, cleanDevice, makeCode, addBot, removeBot, createRoom, joinRoom, leaveRoom, startRoom, endRoom, nextRound, applyCatch, touch, nextAlarm, publicRoom,
} from './room.js';
import { startSim, stepSim, setInput, syncSeats, snapshot, beginRound, stepMeter, TICK_HZ } from './sim.js';
import { verifyPerk } from './perk.js';

const ALLOWED = [/^https:\/\/party-games-one-pi\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const cors = (origin) => ({
  'Access-Control-Allow-Origin': ALLOWED.some((re) => re.test(origin || '')) ? origin : 'https://party-games-one-pi.vercel.app',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin',
});
const json = (data, status, origin) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });
const TICK_MS = Math.round(1000 / TICK_HZ);
const PERSIST_MS = 5000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (url.pathname === '/' || url.pathname === '/health') return json({ ok: true, game: 'farmers-dinner' }, 200, origin);

    if (url.pathname === '/rooms' && request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch { return json({ error: 'bad_json' }, 400, origin); }
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = makeCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const res = await stub.create(code, body?.mode, body?.device, body?.name);
        if (res.error === 'taken') continue;
        return json(res, res.error ? 400 : 200, origin);
      }
      return json({ error: 'busy' }, 503, origin);
    }

    const m = url.pathname.match(/^\/rooms\/([^/]+)(\/ws)?$/);
    if (m) {
      const code = cleanCode(m[1]);
      if (!code) return json({ error: 'not_found' }, 404, origin);
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      if (m[2]) return stub.fetch(request);
      if (request.method === 'GET') {
        const info = await stub.info();
        return json(info, info.error ? 404 : 200, origin);
      }
    }
    return json({ error: 'not_found' }, 404, origin);
  },
};

export class DinnerRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
    this.timer = null;
    this.lastPersist = 0;
    this.lastTouch = 0;
    // Heartbeats are answered without waking the object, so idle rooms can hibernate.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    // After hibernation or eviction, resume a running game if anyone is still connected.
    this.ctx.blockConcurrencyWhile(async () => {
      const room = await this.ctx.storage.get('room');
      if (room) this.room = room;
      if (room?.phase === 'playing' && room.sim && !room.sim.result && this.connected().size) this.startLoop();
    });
  }

  async load() {
    if (!this.room) this.room = (await this.ctx.storage.get('room')) || null;
    return this.room;
  }

  async save(room) {
    this.room = room;
    await this.ctx.storage.put('room', room);
    this.lastPersist = Date.now();
    const at = nextAlarm(room);
    if (at) await this.ctx.storage.setAlarm(at);
  }

  async create(code, mode, device, name) {
    if (await this.load()) return { error: 'taken' };
    const r = createRoom({ code, mode, hostDevice: device, hostName: name });
    if (r.error) return { error: r.error };
    await this.save(r.room);
    return { code, mode: r.room.mode };
  }

  async info() {
    const room = await this.load();
    if (!room || room.phase === 'ended') return { error: 'not_found' };
    return { code: room.code, mode: room.mode, phase: room.phase, count: room.players.length };
  }

  connected() {
    const set = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (a?.device) set.add(a.device);
    }
    return set;
  }

  view(room, device, online) {
    const v = publicRoom(room, device, online);
    if (room.sim && (room.phase === 'playing' || room.phase === 'reveal')) v.snap = snapshot(room.sim);
    return v;
  }

  broadcast(room) {
    const online = this.connected();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a?.device) continue;
      try { ws.send(JSON.stringify({ type: 'state', room: this.view(room, a.device, online) })); } catch {}
    }
  }

  broadcastSnap(room) {
    const msg = JSON.stringify(snapshot(room.sim));
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(msg); } catch {}
    }
  }

  startLoop() {
    if (this.timer) return;
    let last = Date.now();
    const loop = async () => {
      this.timer = null;
      const room = await this.load();
      if (!room || room.phase !== 'playing' || !room.sim || room.sim.result) return;
      if (!this.connected().size) {
        await this.save(room); // pause: nobody connected, let the object hibernate
        return;
      }
      const now = Date.now();
      const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
      last = now;
      stepSim(room.sim, dt || TICK_MS / 1000);
      const woke = stepMeter(room.sim, dt || TICK_MS / 1000);
      if (woke === 'wake') {
        await this.save(room);
        this.broadcast(room); // phones switch to the farmer wake animation together
      }
      if (woke === 'reveal') {
        applyCatch(room, room.sim.result);
        await this.save(room);
        this.broadcast(room);
        return;
      }
      this.broadcastSnap(room);
      if (now - this.lastTouch > 60000) { room.lastActive = now; this.lastTouch = now; }
      if (now - this.lastPersist > PERSIST_MS) await this.save(room);
      this.timer = setTimeout(loop, TICK_MS);
    };
    this.timer = setTimeout(loop, TICK_MS);
  }

  stopLoop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  async fetch(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    const url = new URL(request.url);
    const device = cleanDevice(url.searchParams.get('device'));
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ device, seated: false });
    const room = await this.load();
    if (!device) server.send(JSON.stringify({ type: 'error', error: 'bad_device' }));
    else if (!room) server.send(JSON.stringify({ type: 'error', error: 'not_found' }));
    else server.send(JSON.stringify({ type: 'state', room: this.view(room, device, this.connected()) }));
    if (room?.phase === 'playing' && room.sim && !room.sim.result) this.startLoop();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    const a = ws.deserializeAttachment() || {};
    const device = a.device;
    let msg;
    try { msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw)); } catch { return; }
    if (!device || !msg || typeof msg !== 'object') return;
    let room = await this.load();
    if (!room) { ws.send(JSON.stringify({ type: 'error', error: 'not_found' })); return; }

    if (msg.type === 'input') {
      // Tap events only: fast | slow | cruise. Ignored unless this device is seated in a running game.
      if (room.phase !== 'playing' || !room.sim) return;
      const p = room.players.find((x) => x.device === device);
      if (p) setInput(room.sim, p.seat, msg.v);
      this.startLoop();
      return;
    }

    let result = { room };
    if (msg.type === 'join') {
      const perk = await verifyPerk(this.env.FD_PERK_SECRET, msg.perk, device);
      result = joinRoom(room, { device, name: msg.name, perk });
    }
    else if (msg.type === 'leave') result = leaveRoom(room, device);
    else if (msg.type === 'start') result = startRoom(room, device, Date.now(), msg.bots === true);
    else if (msg.type === 'addBot') result = addBot(room, device);
    else if (msg.type === 'removeBot') result = removeBot(room, device);
    else if (msg.type === 'end') result = endRoom(room, device);
    else if (msg.type === 'next') result = nextRound(room, device);
    else if (msg.type === 'perk') {
      const perk = await verifyPerk(this.env.FD_PERK_SECRET, msg.perk, device);
      const seated = room.players.find((x) => x.device === device);
      if (seated) {
        seated.perk = perk;
        if (room.sim) syncSeats(room.sim, room);
      }
    }
    else if (msg.type === 'sync') { /* just resend */ }
    else return;
    if (result.error) {
      ws.send(JSON.stringify({ type: 'error', error: result.error }));
      return;
    }
    room = touch(result.room);
    if (msg.type === 'start' && room.phase === 'playing') { room.round = 1; beginRound(startSim(room), Math.random, 1); }
    if (msg.type === 'next' && room.phase === 'playing') {
      if (!room.sim) startSim(room);
      else syncSeats(room.sim, room);
      beginRound(room.sim, Math.random, room.round || 2);
    }
    if ((room.phase === 'playing' || room.phase === 'reveal') && room.sim && (msg.type === 'join' || msg.type === 'leave')) syncSeats(room.sim, room);
    if (room.phase !== 'playing') {
      this.stopLoop();
      if (room.phase === 'ended') room.sim = null;
    }
    if (msg.type === 'leave') {
      ws.serializeAttachment({ device, seated: false });
      try { ws.send(JSON.stringify({ type: 'left' })); } catch {}
    }
    await this.save(room);
    this.broadcast(room);
    if (room.phase === 'playing' && room.sim && this.connected().size) this.startLoop();
  }

  async webSocketClose(ws) {
    // A dropped connection (refresh, lost signal) keeps the seat so the same device can reconnect.
    try { ws.close(1000, 'bye'); } catch {}
    const room = await this.load();
    if (!room) return;
    this.broadcast(room);
    if (room.phase === 'playing' && !this.connected().size) {
      this.stopLoop();
      await this.save(room);
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    const room = await this.load();
    const at = nextAlarm(room);
    if (at) { await this.ctx.storage.setAlarm(at); return; }
    this.stopLoop();
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(JSON.stringify({ type: 'closed' })); ws.close(1000, 'room closed'); } catch {}
    }
    this.room = null;
    await this.ctx.storage.deleteAll();
  }
}
