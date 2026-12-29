// v20.2 Truth or Dare QUICK START engine (client-side, seats S1..Sn, nothing stored on the server).
// Mirrors the room rules: Truth/Dare draws from the level queues, ~1/3 Human cards for the Human, scheduled
// surprises between turns, chicken-out drinks from the same odds (incl. the petted-animal rule), and
// players × 10 questions. Who goes next is NOT a fixed order: the seat wheels pick it (see pickNextSeat).

export const seatTarget = (seat, n, dir, count) => {
  const k = Math.max(1, Math.min(n - 1, Math.floor(count)));
  return ((seat + (dir === 'left' ? -k : k)) % n + n) % n;
};

// Same fair pick as Nam Tao Pu Pla Quick Start: direction 50/50, count uniform in 1..N-1 → never the current seat.
export function pickNextSeat(seat, n, rng = Math.random) {
  const dir = rng() < 0.5 ? 'left' : 'right';
  const count = n <= 2 ? 1 : 1 + Math.floor(rng() * (n - 1));
  return { dir, count, seat: seatTarget(seat, n, dir, count) };
}

const pick = (a, rng) => a[Math.floor(rng() * a.length)];

export function createQuickGame(pack, rng = Math.random) {
  const level = pack.level;
  const L = pack.levels[level];
  return {
    pack, level, players: pack.players, animals: pack.animals,
    seat: pack.start ?? 0,
    truth: L.truth.slice(), dare: L.dare.slice(),
    total: pack.total, drawn: 0, turnsDone: 0,
    card: null, surprise: null, virus: null, done: false,
    sips: Object.fromEntries(pack.players.map((p) => [p, 0])),
    phase: 'choose', // choose | card | surprise | spin | done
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

// After a finished turn (done / chicken) or a finished surprise: maybe a surprise, else the end, else spin for next.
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
  return { ...base, surprise: null, phase: 'spin', nextSpin: pickNextSeat(base.seat, base.players.length, rng) };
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

export function landSpin(g) {
  if (g.phase !== 'spin' || !g.nextSpin) return g;
  return { ...g, seat: g.nextSpin.seat, nextSpin: null, phase: 'choose' };
}

export function changeLevel(g, level, rng = Math.random) {
  const L = g.pack.levels[level];
  if (!L || level === g.level) return g;
  if (g.phase !== 'choose' && g.phase !== 'card') return g;
  return { ...g, level, truth: L.truth.slice(), dare: L.dare.slice(), card: null, phase: 'choose' };
}
