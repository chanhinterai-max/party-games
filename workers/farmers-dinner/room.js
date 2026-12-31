import { BOTTOMS_AT as BOTTOMS_BOT_THRESHOLD } from './sim.js';
// Farmer's Dinner — stage 1 room state (pure logic, shared by the Durable Object and the unit tests).
// A room is a plain JSON object stored in the Durable Object's SQLite storage.

export const MIN_PLAYERS = 4; // stage 2: a game needs at least 4 players to start
export const MAX_PLAYERS = 16;
export const MAX_NAME = 24;
export const IDLE_MS = 2 * 60 * 60 * 1000; // about 2 hours idle → the room deletes itself
export const ENDED_GRACE_MS = 60 * 1000; // after the game ends, keep the room briefly so phones see "ended"
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export const CODE_LENGTH = 4;

// 16 distinct animals, one for each player in a full room.
export const ANIMALS = [
  { id: 'rabbit', emoji: '🐰' }, { id: 'fox', emoji: '🦊' }, { id: 'panda', emoji: '🐼' }, { id: 'frog', emoji: '🐸' },
  { id: 'pig', emoji: '🐷' }, { id: 'monkey', emoji: '🐵' }, { id: 'tiger', emoji: '🐯' }, { id: 'koala', emoji: '🐨' },
  { id: 'lion', emoji: '🦁' }, { id: 'cow', emoji: '🐮' }, { id: 'dog', emoji: '🐶' }, { id: 'cat', emoji: '🐱' },
  { id: 'hamster', emoji: '🐹' }, { id: 'bear', emoji: '🐻' }, { id: 'mouse', emoji: '🐭' }, { id: 'chick', emoji: '🐤' },
];

export const cleanCode = (v) => {
  const s = String(v || '').trim().toUpperCase();
  return s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c)) ? s : null;
};

export function makeCode(rng = Math.random) {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[Math.min(CODE_ALPHABET.length - 1, Math.floor(rng() * CODE_ALPHABET.length))];
  return s;
}

export const cleanDevice = (v) => {
  const s = String(v || '');
  return /^[A-Za-z0-9_-]{8,64}$/.test(s) ? s : null;
};

export function cleanName(v) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s ? [...s].slice(0, MAX_NAME).join('') : '';
}

export function createRoom({ code, mode, hostDevice, hostName = '', now = Date.now(), rng = Math.random }) {
  if (mode !== 'quick' && mode !== 'named') return { error: 'bad_mode' };
  const device = cleanDevice(hostDevice);
  if (!device) return { error: 'bad_device' };
  const name = mode === 'named' ? cleanName(hostName) : '';
  if (mode === 'named' && !name) return { error: 'need_name' };
  const room = { code, mode, phase: 'lobby', host: device, players: [], createdAt: now, lastActive: now, endedAt: null, nextSeat: 1 };
  const r = joinRoom(room, { device, name }, now, rng);
  return r.error ? r : { room };
}

function pickAnimal(room, rng) {
  const used = new Set(room.players.map((p) => p.animal));
  const free = ANIMALS.filter((a) => !used.has(a.id));
  if (!free.length) return null;
  return free[Math.min(free.length - 1, Math.floor(rng() * free.length))].id;
}

// Join, or reconnect when this device is already seated (same animal, same seat).
export function joinRoom(room, { device, name = '', perk = 1 }, now = Date.now(), rng = Math.random) {
  const id = cleanDevice(device);
  if (!id) return { room, error: 'bad_device' };
  const existing = room.players.find((p) => p.device === id);
  if (existing) {
    room.lastActive = now;
    if (perk && perk !== 1) existing.perk = perk;
    return { room, player: existing, rejoined: true };
  }
  // Stage 2: a phone that joins late enters the running game (up to 16 players).
  if (room.phase !== 'lobby' && room.phase !== 'playing' && room.phase !== 'reveal') return { room, error: 'already_started' };
  const clean = room.mode === 'named' ? cleanName(name) : '';
  if (room.mode === 'named' && !clean) return { room, error: 'need_name' };
  // A human joining a full lobby takes a bot's seat. If there is room, bots stay.
  if (room.players.length >= MAX_PLAYERS) {
    let replaced = false;
    if (room.phase === 'lobby') {
      for (let i = room.players.length - 1; i >= 0; i--) {
        if (room.players[i].bot) { room.players.splice(i, 1); replaced = true; break; }
      }
    }
    if (!replaced) return { room, error: 'full' };
  }
  const animal = pickAnimal(room, rng);
  if (!animal) return { room, error: 'full' };
  const player = { device: id, seat: room.nextSeat++, name: clean, animal, joinedAt: now, drinks: 0, bottoms: 0, perk: perk && perk > 1 ? perk : 1 };
  room.players.push(player);
  room.lastActive = now;
  return { room, player, rejoined: false };
}

// A player leaves on purpose. If the host leaves, the next seated player becomes host.
// The last player leaving ends the room.
export function leaveRoom(room, device, now = Date.now()) {
  const i = room.players.findIndex((p) => p.device === device);
  if (i < 0) return { room, changed: false };
  room.players.splice(i, 1);
  room.lastActive = now;
  const humans = room.players.filter((p) => !p.bot);
  if (!humans.length) {
    room.players = [];
    room.phase = 'ended';
    room.endedAt = now;
    return { room, changed: true, empty: true };
  }
  if (room.host === device) room.host = humans[0].device;
  if ((room.phase === 'playing' || room.phase === 'reveal') && room.players.length < MIN_PLAYERS) {
    room.phase = 'ended';
    room.endedAt = now;
  }
  return { room, changed: true };
}

function appendBot(room, now, rng) {
  const animal = pickAnimal(room, rng);
  if (!animal) return false;
  const seat = room.nextSeat++;
  // ':' is rejected by cleanDevice, so no phone can take a bot's seat.
  room.players.push({ device: 'bot:' + seat, seat, name: '', animal, joinedAt: now, drinks: 0, bottoms: 0, bot: true });
  return true;
}

function botActionError(room, device) {
  if (room.host !== device) return 'not_host';
  if (room.phase !== 'lobby') return 'already_started';
  return null;
}

export const MAX_BOTS = 15; // host may add up to 15 bots; the room still caps at 16 players

// Host can add bots up to 15, and never past 16 players, at any human count.
export function addBot(room, device, now = Date.now(), rng = Math.random) {
  const error = botActionError(room, device);
  if (error) return { room, error };
  const bots = room.players.filter((p) => p.bot).length;
  if (bots >= MAX_BOTS || room.players.length >= MAX_PLAYERS) return { room, error: 'full' };
  if (!appendBot(room, now, rng)) return { room, error: 'full' };
  room.lastActive = now;
  return { room };
}

export function removeBot(room, device, now = Date.now()) {
  const error = botActionError(room, device);
  if (error) return { room, error };
  for (let i = room.players.length - 1; i >= 0; i--) {
    if (room.players[i].bot) { room.players.splice(i, 1); break; }
  }
  room.lastActive = now;
  return { room };
}

export function startRoom(room, device, now = Date.now(), fillBots = false, rng = Math.random) {
  if (room.host !== device) return { room, error: 'not_host' };
  // Stage 2: a phone that joins late enters the running game (up to 16 players).
  if (room.phase !== 'lobby') return { room, error: 'already_started' };
  if (fillBots === true) {
    while (room.players.length < MIN_PLAYERS) {
      if (!appendBot(room, now, rng)) return { room, error: 'full' };
    }
  }
  if (room.players.length < MIN_PLAYERS) return { room, error: 'need_players' };
  room.phase = 'playing';
  room.lastActive = now;
  return { room };
}

// Host starts the next round after a wake. Needs at least 4 players still seated.
export function nextRound(room, device, now = Date.now()) {
  if (room.host !== device) return { room, error: 'not_host' };
  if (room.phase !== 'reveal') return { room, error: 'not_reveal' };
  if (room.players.length < MIN_PLAYERS) return { room, error: 'need_players' };
  room.phase = 'playing';
  room.round = (room.round || 1) + 1;
  room.lastActive = now;
  return { room };
}

export function applyCatch(room, result) {
  const caught = new Set(result?.caught || []);
  // Bots can be caught, but only humans drink; count humans for Bottoms up.
  const humansCaught = room.players.filter((p) => !p.bot && caught.has(p.seat)).length;
  // Always decide Bottoms up from caught humans only (bots never count), in Quick Start and Named mode.
  if (result) result.bottoms = humansCaught >= BOTTOMS_BOT_THRESHOLD;
  for (const p of room.players) {
    if (p.bot || !caught.has(p.seat)) continue;
    p.drinks = (p.drinks || 0) + 1;
    if (result.bottoms) p.bottoms = (p.bottoms || 0) + 1;
  }
  room.phase = 'reveal';
  return room;
}

export function endRoom(room, device, now = Date.now()) {
  if (room.host !== device) return { room, error: 'not_host' };
  if (room.phase === 'ended') return { room };
  room.phase = 'ended';
  room.endedAt = now;
  room.lastActive = now;
  return { room };
}

export function touch(room, now = Date.now()) {
  room.lastActive = now;
  return room;
}

// When the cleanup alarm should fire, or null when the room should be deleted now.
export function nextAlarm(room, now = Date.now()) {
  if (!room) return null;
  if (room.phase === 'ended') {
    const at = (room.endedAt || now) + ENDED_GRACE_MS;
    return at <= now ? null : at;
  }
  const at = room.lastActive + IDLE_MS;
  return at <= now ? null : at;
}

// What every phone sees. Device ids stay private; each phone learns only "you" and "host".
export function publicRoom(room, device, connected = new Set()) {
  if (!room) return null;
  const players = room.players.map((p, i) => ({
    seat: p.seat,
    index: i,
    name: p.name,
    animal: p.animal,
    emoji: (ANIMALS.find((a) => a.id === p.animal) || {}).emoji || '🐾',
    you: p.device === device,
    host: p.device === room.host,
    online: p.bot ? true : connected.has(p.device),
    bot: !!p.bot,
    drinks: p.bot ? 0 : (p.drinks || 0),
    bottoms: p.bot ? 0 : (p.bottoms || 0),
  }));
  return {
    code: room.code,
    mode: room.mode,
    phase: room.phase,
    count: players.length,
    max: MAX_PLAYERS,
    min: MIN_PLAYERS,
    you: players.find((p) => p.you) ? device && true : false,
    isHost: room.host === device,
    seated: players.some((p) => p.you),
    round: room.round || 1,
    players,
  };
}
