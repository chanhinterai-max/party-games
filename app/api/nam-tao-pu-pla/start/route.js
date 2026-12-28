import { route, json, readJson, HttpError } from '@/lib/http';
import { createNamTaoRoom } from '@/lib/game';
import { isGameEnabled } from '@/lib/games';
import { getUser, audit, throttle } from '@/lib/auth';
import { resolveRoomStar, publicStar, publicPics, loadPrev, signTicket } from '@/lib/partystar';
import { ownerOf, ownerFirst } from '@/lib/profile';
import { MIN_PLAYERS, MAX_PLAYERS, cleanRounds } from '@/lib/nam-tao-pu-pla/engine';
import { getNamTaoFav } from '@/lib/settings';

// NAM TAO PU PLA start: validates 2–16 players, checks the admin game switch, resolves the Party Star,
// and returns a signed ticket (or optional hosted room) for the end-of-game wheel.
// Dice are rolled on the phone with strictly fair, unbiased odds (no hidden perks). Zero Vercel Blob usage.
function validatePlayers(input) {
  if (!Array.isArray(input)) throw new HttpError(400, 'Players are required');
  const rows = input
    .map((p) => ({
      name: typeof p?.name === 'string' ? p.name.trim().replace(/\s+/g, ' ') : '',
      gender: p?.gender === 'male' || p?.gender === 'female' ? p.gender : 'female',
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

function advancedOwnPlayer(user, names) {
  if (!user || !['advanced', 'admin'].includes(user.role) || !user.game_name) return null;
  const want = String(user.game_name).toLowerCase();
  return names.find((n) => n.toLowerCase() === want) || null;
}

export const POST = route(async (req) => {
  const body = await readJson(req, 8 * 1024);
  if (!(await isGameEnabled('nam-tao-pu-pla'))) throw new HttpError(403, 'This game is currently disabled');
  const rows = validatePlayers(body.players);
  const entered = rows.map((r) => r.name);
  const genders = Object.fromEntries(rows.map((r) => [r.name, r.gender]));

  const sessionUser = await getUser(req);
  const user = body.host === true ? sessionUser : null;
  const owner = ownerOf(user, body.host === true, entered);
  const names = ownerFirst(entered, owner);

  const prev = body.prev ? await loadPrev(user, body.prev, 'nam-tao-pu-pla') : null;
  const { creator, star } = await resolveRoomStar(user, body.host === true, 'nam-tao-pu-pla', names, genders, prev, owner);

  let room = null;
  if (creator) {
    const t = await throttle(req, 'room');
    await t.fail();
    room = await createNamTaoRoom({ players: names, genders, creator, star });
    await audit(user, 'room_create', room.code, { game: 'nam-tao-pu-pla', star: star ? star.player : null }, req);
  }

  const rounds = cleanRounds(body.rounds);
  const ticket = room ? null : signTicket({ g: 'nam-tao-pu-pla', p: names, r: star?.round || 0 });
  return json({
    players: names,
    rounds,
    genders,
    star: publicStar(star),
    pics: publicPics(star),
    ...(room ? { room: { code: room.code, token: room.token } } : { ticket }),
    // Hidden advanced-player perk: the signed-in advanced/admin user's own player (profile game name), if playing.
    k: advancedOwnPlayer(sessionUser, names),
    // Admin-configured favoured icon + chance, sent only when the advanced player is actually in this game.
    ...(advancedOwnPlayer(sessionUser, names) ? { f: await getNamTaoFav().catch(() => null) } : {}),
  });
}, { mutation: true });
