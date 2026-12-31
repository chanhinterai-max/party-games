import crypto from 'node:crypto';
import { route, json, readJson, HttpError } from '@/lib/http';
import { isGameEnabled } from '@/lib/games';
import { loadBank } from '@/lib/bank';
import { generateQueue, scheduleSurprises, queueSize, validateLevel } from '@/lib/game';
import { LEVEL_IDS, DEFAULT_LEVEL } from '@/lib/content';
import { assignAnimals, publicAnimals } from '@/lib/animals';
import { listPool, enabledSurprises } from '@/lib/surprises';
import { getDrinks, getDrinksI18n, getOdds, getSurpriseRate, getPetSeconds } from '@/lib/settings';
import { q } from '@/lib/db';

// v20.2 Truth or Dare QUICK START (no names): builds the same decks a room would get, but stores NOTHING
// (no room row, no room code). Seats are S1..Sn. The phone plays the game locally from this pack.
const seatName = (i) => `S${i + 1}`;

function stripItem(it) {
  return { id: it.id, who: it.who, what: { id: it.what.id, text: it.what.text, seconds: it.what.seconds ?? null }, where: it.where || null };
}

export const POST = route(async (req) => {
  const body = await readJson(req, 4 * 1024);
  if (!(await isGameEnabled('truth-or-dare'))) throw new HttpError(403, 'This game is currently disabled');
  const count = Number(body.count);
  if (!Number.isInteger(count) || count < 2 || count > 16) throw new HttpError(400, 'Players must be 2-16');
  const level = validateLevel(body.level || DEFAULT_LEVEL);
  const players = Array.from({ length: count }, (_, i) => seatName(i));
  const [bank, pool, drinks, drinksI18n, odds, rate, petSeconds] = await Promise.all([
    loadBank(), listPool(), getDrinks(), getDrinksI18n(), getOdds(), getSurpriseRate(), getPetSeconds(),
  ]);
  const animals = publicAnimals(assignAnimals(players, pool, null));
  const hasHuman = Object.values(animals).some((a) => a.role === 'human');
  const levels = {};
  for (const lv of LEVEL_IDS) {
    const surprises = await enabledSurprises({ query: q }, lv);
    const humanSurprises = hasHuman
      ? (await q("SELECT id, text, seconds, zh, th FROM human_items WHERE kind='surprise' AND level=$1 AND enabled ORDER BY sort, id", [lv])).rows
      : [];
    levels[lv] = {
      truth: generateQueue(bank, lv, 'truth', players).map(stripItem),
      dare: generateQueue(bank, lv, 'dare', players).map(stripItem),
      human: {
        truth: (bank.human?.[lv]?.truth || []).map((h) => ({ id: h.id, text: h.text, seconds: h.seconds ?? null, zh: h.zh || '', th: h.th || '' })),
        dare: (bank.human?.[lv]?.dare || []).map((h) => ({ id: h.id, text: h.text, seconds: h.seconds ?? null, zh: h.zh || '', th: h.th || '' })),
      },
      surprises: surprises.map((s) => ({ id: s.id, type: s.type, text: s.text, seconds: s.seconds ?? null, zh: s.zh || '', th: s.th || '' })),
      humanSurprises: humanSurprises.map((s) => ({ id: s.id, text: s.text, seconds: s.seconds ?? null, zh: s.zh || '', th: s.th || '' })),
    };
  }
  const total = queueSize(players);
  // attach zh/th of each question so translations follow admin edits
  for (const lv of LEVEL_IDS) for (const type of ['truth', 'dare']) {
    for (const it of levels[lv][type]) {
      const w = bank.whatById.get(it.what.id);
      it.what.zh = w?.zh || ''; it.what.th = w?.th || '';
    }
  }
  return json({
    quick: true, players, animals, level, total,
    surpriseAt: scheduleSurprises(total, rate),
    start: crypto.randomInt(count),
    who: bank.who.map((w) => ({ id: w.id, text: w.text, zh: w.zh || '', th: w.th || '' })),
    whereI18n: bank.whereI18n || {},
    levels, drinks, drinksI18n, odds, petSeconds,
  });
}, { mutation: true });
