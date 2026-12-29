// Farmer's Dinner sync Worker: one SQLite-backed Durable Object per room, WebSockets with hibernation.
import { DurableObject } from 'cloudflare:workers';
import {
  cleanCode, cleanDevice, makeCode, createRoom, joinRoom, leaveRoom, startRoom, endRoom, touch, nextAlarm, publicRoom,
} from './room.js';

const ALLOWED = [/^https:\/\/party-games-one-pi\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/, /^http:\/\/127\.0\.0\.1(:\d+)?$/];
const cors = (origin) => ({
  'Access-Control-Allow-Origin': ALLOWED.some((re) => re.test(origin || '')) ? origin : 'https://party-games-one-pi.vercel.app',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin',
});
const json = (data, status, origin) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...cors(origin) } });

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
    // Heartbeats are answered without waking the object, so idle rooms can hibernate.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  load() { return this.ctx.storage.get('room'); }
  async save(room) {
    await this.ctx.storage.put('room', room);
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

  broadcast(room) {
    const online = this.connected();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a?.device) continue;
      try { ws.send(JSON.stringify({ type: 'state', room: publicRoom(room, a.device, online) })); } catch {}
    }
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
    else server.send(JSON.stringify({ type: 'state', room: publicRoom(room, device, this.connected()) }));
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
    let result = { room };
    if (msg.type === 'join') result = joinRoom(room, { device, name: msg.name });
    else if (msg.type === 'leave') result = leaveRoom(room, device);
    else if (msg.type === 'start') result = startRoom(room, device);
    else if (msg.type === 'end') result = endRoom(room, device);
    else if (msg.type === 'sync') { /* just resend */ }
    else return;
    if (result.error) {
      ws.send(JSON.stringify({ type: 'error', error: result.error }));
      return;
    }
    room = touch(result.room);
    if (msg.type === 'leave') {
      ws.serializeAttachment({ device, seated: false });
      try { ws.send(JSON.stringify({ type: 'left' })); } catch {}
    }
    await this.save(room);
    this.broadcast(room);
  }

  async webSocketClose(ws) {
    // A dropped connection (refresh, lost signal) keeps the seat so the same device can reconnect.
    try { ws.close(1000, 'bye'); } catch {}
    const room = await this.load();
    if (room) this.broadcast(room);
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    const room = await this.load();
    const at = nextAlarm(room);
    if (at) { await this.ctx.storage.setAlarm(at); return; }
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(JSON.stringify({ type: 'closed' })); ws.close(1000, 'room closed'); } catch {}
    }
    await this.ctx.storage.deleteAll();
  }
}
