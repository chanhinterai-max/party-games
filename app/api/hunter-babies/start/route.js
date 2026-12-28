import { route, json, readJson, HttpError } from '@/lib/http';
import { createHunterRoom } from '@/lib/game';
import { isGameEnabled } from '@/lib/games';
import { getUser, audit, throttle } from '@/lib/auth';
import { resolveRoomStar, publicStar, publicPics, loadPrev, hasQuiet, signTicket } from '@/lib/partystar';
import { ownerOf, ownerFirst } from '@/lib/profile';
import { animalById } from '@/lib/hunter-babies/animals';
import { MIN_PLAYERS, MAX_PLAYERS, QUIET_SHIELD_MULT, QUIET_RESCUE_MULT, cleanDuration } from '@/lib/hunter-babies/engine';

// HUNTER & BABIES start: one lightweight request before the round.
// Validates 2–4 players, checks admin game switch, resolves quiet special-player default advantage
// (+20% parent shield radius, 1.35x rescue baby spawn rate — never shown to regular players),
// and returns a signed ticket (or optional hosted room) for the end-of-game Party Star wheel.
// Zero Vercel Blob usage.
function validateHunterPlayers(input) {
  if (!Array.isArray(input)) throw new HttpError(400, 'Players are required');
  const rows = input
    .map((p) => ({
      name: typeof p?.name === 'string' ? p.name.trim().replace(/\s+/g, ' ') : '',
      gender: p?.gender === 'male' || p?.gender === 'female' ? p.gender : 'female',
      animalId: typeof p?.animalId === 'string' ? p.animalId : '',
    }))
    .filter((p) => p.name);
  if (rows.length < MIN_PLAYERS) throw new HttpError(400, `Add at least ${MIN_PLAYERS} player names.`);
  if (rows.length > MAX_PLAYERS) throw new HttpError(400, `Maximum ${MAX_PLAYERS} players.`);
  const seen = new Set();
  for (const p of rows) {
    if (p.name.length > 24) throw new HttpError(400, 'Names must be 24 characters or less.');
    if (/[<>{}]/.test(p.name)) throw new HttpError(400, `"${p.name}" contains invalid characters.`);
    const k = p.name.toLowerCase();
    if (seen.has(k)) throw new HttpError(400, `"${p.name}" is entered twice. Make each name unique.`);
    seen.add(k);
  }
  return rows;
}

export const POST = route(async (req) => {
  const body = await readJson(req, 8 * 1024);
  if (!(await isGameEnabled('hunter-babies'))) throw new HttpError(403, 'This game is currently disabled');
  const rows = validateHunterPlayers(body.players);
  const entered = rows.map((r) => r.name);
  const genders = Object.fromEntries(rows.map((r) => [r.name, r.gender]));
  const pickedByName = Object.fromEntries(rows.map((r) => [r.name, r.animalId]));

  const user = body.host === true ? await getUser(req) : null;
  const owner = ownerOf(user, body.host === true, entered);
  const names = ownerFirst(entered, owner);

  const prev = body.prev ? await loadPrev(user, body.prev, 'hunter-babies') : null;
  const animals = {};
  names.forEach((n, idx) => {
    const a = animalById(pickedByName[n] || (owner?.name === n ? owner.fav : ''), idx);
    animals[n] = { id: a.id, role: 'animal', name: a.name, emoji: a.emoji, babyEmoji: a.babyEmoji, color: a.color };
  });

  const { creator, star } = await resolveRoomStar(user, body.host === true, 'hunter-babies', names, genders, prev, owner);

  let room = null;
  if (creator) {
    const t = await throttle(req, 'room');
    await t.fail();
    room = await createHunterRoom({ players: names, genders, animals, creator, star });
    await audit(user, 'room_create', room.code, { game: 'hunter-babies', star: star ? star.player : null }, req);
  }

  // Quiet default advantage for the special/blessed player or previous Party Star (never displayed)
  const boost = {};
  for (const n of names) {
    if (hasQuiet(star, n)) {
      boost[n] = { shieldMult: QUIET_SHIELD_MULT, rescueMult: QUIET_RESCUE_MULT };
    }
  }

  const durationSec = cleanDuration(body.durationSec);
  const ticket = room ? null : signTicket({ g: 'hunter-babies', p: names, a: animals, r: star?.round || 0 });
  return json({
    players: names,
    durationSec,
    genders,
    animals,
    star: publicStar(star),
    pics: publicPics(star),
    boost,
    ...(room ? { room: { code: room.code, token: room.token } } : { ticket }),
  });
}, { mutation: true });
