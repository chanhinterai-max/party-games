import { normalizeLevel, isRetiredLevel } from '../content.js';
// v20.2 Truth or Dare QUICK START engine (client-side, seats S1..Sn, nothing stored on the server).
// Mirrors the room rules: Truth/Dare draws from the level queues, ~1/3 Human cards for the Human, scheduled
// surprises between turns, chicken-out drinks from the same odds (incl. the petted-animal rule), and
// players × 10 questions. v20.3: play passes to the next seat in order (N → N+1); when a card involves
// another person, the target seat is picked by pickTargetSeat (50% neighbour, 20% ±3, 20% other odd, 10% random).

export const seatTarget = (seat, n, dir, count) => {
  const k = Math.max(1, Math.min(n - 1, Math.floor(count)));
  return ((seat + (dir === 'left' ? -k : k)) % n + n) % n;
};

export const circDist = (seat, target, n) => { const d = ((target - seat) % n + n) % n; return Math.min(d, n - d); };

// Direction of target from seat along the shorter way round the table. Seats increase to the right.
export function seatDir(seat, target, n) {
  const r = ((target - seat) % n + n) % n;
  if (r * 2 === n) return 'across';
  return r * 2 < n ? 'right' : 'left';
}

// v20.3 target picker for cards that involve another person.
// 50% a neighbour (N±1) · 20% N±3 · 20% another odd distance (circular distance 5, 7, …) · 10% any other seat.
// Left/right chosen at random inside a group (uniform over that group's seats). Never seat N.
// A group with no valid seat, or whose seats would sit at circular distance 1 or 3 because of wrap-around,
// falls back to a random other seat.
export function pickTargetSeat(seat, n, rng = Math.random) {
  const all = [];
  for (let i = 0; i < n; i++) if (i !== seat) all.push(i);
  const near = all.filter((i) => circDist(seat, i, n) === 1);
  const three = all.filter((i) => circDist(seat, i, n) === 3);
  const odd = all.filter((i) => { const d = circDist(seat, i, n); return d >= 5 && d % 2 === 1; });
  const r = rng();
  let group = r < 0.5 ? 'near' : r < 0.7 ? 'three' : r < 0.9 ? 'odd' : 'random';
  let pool = group === 'near' ? near : group === 'three' ? three : group === 'odd' ? odd : all;
  let fallback = false;
  if (!pool.length && group !== 'random') { fallback = true; pool = all; }
  const target = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
  return { seat: target, group, fallback, dist: circDist(seat, target, n), dir: seatDir(seat, target, n) };
}

const pick = (a, rng) => a[Math.floor(rng() * a.length)];

export function createQuickGame(pack, rng = Math.random) {
  const level = normalizeLevel(pack.level);
  const L = pack.levels[level];
  return {
    pack, level, players: pack.players, animals: pack.animals,
    seat: pack.start ?? 0,
    truth: L.truth.slice(), dare: L.dare.slice(),
    total: pack.total, drawn: 0, turnsDone: 0,
    card: null, surprise: null, virus: null, done: false,
    sips: Object.fromEntries(pack.players.map((p) => [p, 0])),
    phase: 'choose', // choose | card | surprise | done
    nextSpin: null,
  };
}

function whoText(who, g, current, rng) {
  const players = g.players;
  if (!who || who.kind === 'player') {
    let v = who?.value;
    if (!v || v === current || !players.includes(v)) v = pick(players.filter((p) => p !== current), rng);
    return { text: v, player: true };
  }
  const gw = (g.pack.who || []).find((x) => x.id === who.value);
  if (!gw) return { text: 'anyone you like', player: false };
  return { text: gw.text, player: false, zh: gw.zh || '', th: gw.th || '' };
}

export function renderPlain(item, whoTxt) {
  let t = item.what.text;
  const partner = t.includes('{partner}');
  if (!t.includes('{who}') && !partner) t = `Tell {who}: ${t}`;
  t = t.replaceAll('{who}', whoTxt).replaceAll('{partner}', partner ? whoTxt : 'a partner of your choice');
  if (t.includes('{where}')) t = t.replaceAll('{where}', item.where || 'hand');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function drawCard(g, type, rng = Math.random) {
  if (g.phase !== 'choose' || (type !== 'truth' && type !== 'dare')) return g;
  const L = g.pack.levels[g.level];
  const current = g.players[g.seat];
  const meHuman = g.animals?.[current]?.role === 'human';
  const hpool = meHuman ? L.human?.[type] || [] : [];
  let card;
  if (hpool.length && Math.floor(rng() * 3) === 0) {
    const h = pick(hpool, rng);
    const others = g.players.filter((p) => p !== current);
    const who = { text: pick(others, rng), player: true };
    const item = { what: h, where: null };
    card = { itemId: h.id, type, who: who.text, whoIsPlayer: true, whoRef: { kind: 'player', value: who.text }, what: { ...h }, where: null, whereI18n: null, whoI18n: null, text: renderPlain(item, who.text), seconds: h.seconds ?? null, human: true };
  } else {
    const queue = type === 'truth' ? g.truth : g.dare;
    if (!queue.length) return g;
    const item = queue.shift();
    const who = whoText(item.who, g, current, rng);
    card = {
      itemId: item.id, type, who: who.text, whoIsPlayer: who.player, whoRef: item.who,
      what: { ...item.what }, where: item.where,
      whereI18n: item.where ? g.pack.whereI18n?.[item.where] || null : null,
      whoI18n: who.player ? null : { zh: who.zh || '', th: who.th || '' },
      text: renderPlain(item, who.text), seconds: item.what.seconds ?? null, human: false,
    };
  }
  if (card.whoIsPlayer) {
    const tg = pickTargetSeat(g.seat, g.players.length, rng);
    const id = g.players[tg.seat];
    card = { ...card, who: id, whoRef: { kind: 'player', value: id }, text: renderPlain({ what: card.what, where: card.where }, id), target: tg };
  } else card = { ...card, target: null };
  return { ...g, card, drawn: g.drawn + 1, phase: 'card' };
}

const CATS = ['alcohol', 'sparkling', 'water'];
function ruleHit(target, petted, roles) {
  if (!petted.length) return false;
  if (target === 'any-prey') return petted.some((id) => roles[id] === 'prey');
  if (target === 'any-predator') return petted.some((id) => roles[id] === 'predator');
  if (target === 'human') return petted.some((id) => roles[id] === 'human');
  return petted.includes(target);
}
export function pickDrink(pack, pettedIds, rng = Math.random) {
  const odds = pack.odds || { normal: { alcohol: 80, sparkling: 10, water: 10 } };
  const roles = Object.fromEntries(Object.values(pack.animals || {}).map((a) => [a.id, a.role]));
  const useRule = !!odds.rule?.enabled && ruleHit(odds.rule.animal, pettedIds || [], roles);
  const table = useRule ? odds.rule.odds : odds.normal;
  let roll = Math.floor(rng() * 100);
  let cat = CATS[CATS.length - 1];
  for (const c of CATS) { if (roll < (table?.[c] ?? 0)) { cat = c; break; } roll -= table?.[c] ?? 0; }
  const list = pack.drinks?.[cat]?.length ? pack.drinks[cat] : ['Drink!'];
  const text = list[Math.floor(rng() * list.length)];
  const tr = pack.drinksI18n?.[text] || {};
  return { category: cat, text, zh: tr.zh || '', th: tr.th || '' };
}

function drawSurprise(g, rng) {
  const L = g.pack.levels[g.level];
  const animals = g.animals || {};
  const hasHuman = Object.values(animals).some((a) => a.role === 'human');
  const items = L.surprises || [];
  const humanItems = hasHuman ? L.humanSurprises || [] : [];
  const types = [...new Set(items.map((x) => x.type))];
  if (humanItems.length) types.push('human');
  if (!types.length) return null;
  const type = pick(types, rng);
  const it = type === 'human' ? pick(humanItems, rng) : pick(items.filter((x) => x.type === type), rng);
  const sp = { id: `q${Math.floor(rng() * 1e9)}`, itemId: it.id, type, text: it.text, src: it.text, seconds: it.seconds ?? null, zh: it.zh || '', th: it.th || '' };
  if (type === 'match') {
    const pred = g.players.filter((p) => animals[p]?.role === 'predator');
    const prey = g.players.filter((p) => animals[p]?.role === 'prey');
    let pa, pb;
    if (pred.length && prey.length) { pa = pick(pred, rng); pb = pick(prey, rng); }
    else [pa, pb] = [...g.players].sort(() => rng() - 0.5).slice(0, 2);
    const lab = (p) => (animals[p] ? `${animals[p].emoji} ${animals[p].name}` : '🐾 Mystery');
    sp.a = lab(pa); sp.b = lab(pb); sp.pair = [pa, pb];
    sp.text = it.text.replaceAll('{a}', sp.a).replaceAll('{b}', sp.b);
  }
  if (type === 'whisper') sp.player = g.players[g.seat];
  if (type === 'human') sp.player = Object.keys(animals).find((p) => animals[p].role === 'human') || null;
  return sp;
}

// After a finished turn (done / chicken) or a finished surprise: maybe a surprise, else the end, else pass to the next seat.
function afterTurn(g, rng, { surpriseTurn = false } = {}) {
  let virus = g.virus;
  if (!surpriseTurn && virus) { virus = { ...virus, turnsLeft: virus.turnsLeft - 1 }; if (virus.turnsLeft <= 0) virus = null; }
  const turnsDone = surpriseTurn ? g.turnsDone : g.turnsDone + 1;
  const base = { ...g, card: null, virus, turnsDone };
  if (base.drawn >= base.total) return { ...base, surprise: null, phase: 'done', done: true };
  if (!surpriseTurn && Array.isArray(g.pack.surpriseAt) && g.pack.surpriseAt.includes(turnsDone)) {
    const sp = drawSurprise(base, rng);
    if (sp) return { ...base, surprise: sp, phase: 'surprise' };
  }
  return { ...base, surprise: null, seat: (base.seat + 1) % base.players.length, phase: 'choose', nextSpin: null };
}

export function finishCard(g, rng = Math.random) {
  if (g.phase !== 'card') return g;
  return afterTurn(g, rng);
}

export function chicken(g, pettedIds = [], rng = Math.random) {
  if (g.phase !== 'card') return { game: g, drink: null };
  const drink = pickDrink(g.pack, pettedIds, rng);
  const current = g.players[g.seat];
  const sips = { ...g.sips, [current]: (g.sips[current] || 0) + 1 };
  const next = afterTurn({ ...g, sips }, rng);
  return { game: next, drink: { player: current, ...drink } };
}

export function surpriseDone(g, rng = Math.random) {
  if (g.phase !== 'surprise') return g;
  const sp = g.surprise;
  const virus = sp?.type === 'virus' ? { text: sp.text, src: sp.src || null, turnsLeft: 3 } : g.virus;
  return afterTurn({ ...g, virus }, rng, { surpriseTurn: true });
}

export function changeLevel(g, requestedLevel, rng = Math.random) {
  const level = isRetiredLevel(requestedLevel) ? normalizeLevel(requestedLevel) : requestedLevel;
  const L = g.pack.levels[level];
  if (!L || level === g.level) return g;
  if (g.phase !== 'choose' && g.phase !== 'card') return g;
  return { ...g, level, truth: L.truth.slice(), dare: L.dare.slice(), card: null, phase: 'choose' };
}
