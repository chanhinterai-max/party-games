// Farmer's Dinner — stage 2 movement on the ring (pure logic, shared by the Durable Object and tests).
// Positions are logical track units. The logical track grows with the player count locked at Start,
// so the gap between neighbours stays the same; the phone scales the drawing down to fit the screen.

export const TICK_HZ = 10; // stage 8: 10 Hz simulation and snapshots (was 12 Hz)
export const SNAPSHOT_EVERY = 1; // broadcast every tick (10 Hz); outgoing messages are not billed as incoming
export const GAP = 1; // logical spacing between neighbours at Start
export const ANIMAL_SIZE = 0.56; // logical diameter of an animal; < GAP so neighbours never touch when evenly spaced
export const BASE_SPEED = 0.30; // track units per second (about 0.3 gaps per second)
export const FAST_MULT = 2.8; // sprint is clearly faster than cruise
export const SLOW_MULT = 0.25; // slower is clearly slower, but never stops
export const STAMINA_MAX = 100;
export const STAMINA_DRAIN = 40; // per second while sprinting; a full bar lasts about 2.5s
export const STAMINA_RECOVER = 18; // per second otherwise
export const STAMINA_RESUME = 25; // after running dry, sprint is locked until stamina refills to this
export const BOUNCE_BACK = 1.15; // the chaser is pushed back by this fraction of the overlap speed
export const NUDGE_FORWARD = 0; // legacy export; stage 10 uses BURST_SPEED
export const BURST_SPEED = BASE_SPEED * 1.95; // stage 14: x1 forward burst, 30% stronger (0.45 → 0.585)
export const HIT_HISTORY = 4;
export const BURST_TIME = 0.8; // seconds for a burst to decay linearly to zero
export const BURST_MAX = BURST_SPEED * 4; // cap at the x4 burst
export const MAX_SPEED = BASE_SPEED * 8; // absolute speed cap
export const REAR_KNOCK = 0.16; // stage 14: slightly stronger rear bounce, as a fraction of belt speed
export const HIT_COOLDOWN = 2.5; // seconds before the same pair can bump again
export const COMBO_WINDOW = 1.0; // a bumped animal that bumps the next one within 1s continues the chain
export const COMBO_MAX = 4; // combo multiplier caps at x4
export const MIN_SPEED_FRAC = 0.12; // nobody ever stops or goes backwards: floor relative to the belt
export const STAMINA_DRAIN_SLOW = 20; // per second while holding Slower (about half of Faster)
export const BUMP_ALERT = 0.012; // each bump adds 1.2% to the shared alert meter
export const BUMP_COOLDOWN = 1.0; // seconds before the same pair can add alert again
export const IMPULSE_DECAY = 2.6; // per second, impulses fade back to the cruising speed
export const ZONE_SPACING = 2; // kept for older callers; zone width is ZONE_SPAN spacings

export const TAU = Math.PI * 2;

export function trackLength(playerCount) {
  return Math.max(1, playerCount) * GAP;
}

// Visual scale of the ring on the phone: 4 players (or fewer in lobby) = 58%, 16 players = full size.
export function ringScale(playerCount) {
  const n = Math.max(4, Math.min(16, playerCount || 4));
  return Math.round((0.58 + ((n - 4) / 12) * 0.42) * 10000) / 10000;
}

// Stage 11: icon diameter is a fixed fraction of the ring, the same on every screen.
// It is 76-81% of the distance between evenly spaced neighbours; small rings use the lower end
// so the hunter in the middle stays visible.
export function iconRatio(playerCount) {
  const n = Math.max(4, Math.min(16, playerCount || 4));
  return 0.76 + ((n - 4) / 12) * 0.05;
}
const round6 = (x) => Math.round(x * 1000000) / 1000000;
export function iconFraction(playerCount) {
  const n = Math.max(4, Math.min(16, playerCount || 4));
  return round6(iconRatio(n) * 2 * 0.4 * Math.sin(Math.PI / n));
}
// Angular radius (fraction of a lap) at which the circular icon touches a radial zone edge.
export function iconRadiusFrac(playerCount) {
  return round6(Math.asin(iconFraction(playerCount) / (2 * 0.4)) / TAU);
}
// Minimum centre-to-centre distance in logical track units, so the rendered icons never overlap.
export function collisionSize(playerCount) {
  const n = Math.max(1, playerCount || 1);
  return round6(2 * iconRadiusFrac(n) * n);
}
// Reference animal diameter in px on a 360px-wide full ring.
export function animalSize(playerCount) {
  return Math.round(iconFraction(playerCount) * 360 * ringScale(playerCount) * 10) / 10;
}

// Capture zone arc in radians: two neighbour-spacings, for 4 to 16 players.
export function zoneArc(playerCount) {
  return zoneFrac(playerCount) * TAU;
}

export function startSim(room, now = Date.now()) {
  const players = room.players;
  const n = players.length;
  const L = trackLength(n);
  const animals = players.map((p, i) => ({
    seat: p.seat,
    s: (i * L) / n,
    v: beltSpeed(),
    stamina: STAMINA_MAX * perkOf(p),
    input: 'cruise',
    tired: false,
    bump: 0,
    ...(p.bot ? { bot: true, botTimer: 0 } : {}),
    perk: perkOf(p),
  }));
  room.sim = { n, L, t: now, tick: 0, animals, alert: 0, hits: [], act: 'run', countdown: COUNTDOWN_S };
  return room.sim;
}

function bySeat(sim, seat) {
  return sim.animals.find((a) => a.seat === seat);
}

export function setInput(sim, seat, input) {
  const a = bySeat(sim, seat);
  if (!a) return false;
  if (input !== 'fast' && input !== 'slow' && input !== 'cruise') return false;
  a.input = input;
  return true;
}

// A late joiner or a player who left: keep the ring consistent.
export function syncSeats(sim, room) {
  const seats = new Set(room.players.map((p) => p.seat));
  sim.animals = sim.animals.filter((a) => seats.has(a.seat));
  for (const p of room.players) {
    const a = bySeat(sim, p.seat);
    if (a) a.perk = perkOf(p);
  }
  for (const p of room.players) {
    if (bySeat(sim, p.seat)) continue;
    // Place the newcomer in the largest gap.
    const sorted = sim.animals.slice().sort((a, b) => a.s - b.s);
    let best = 0, bestGap = -1;
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i], b = sorted[(i + 1) % sorted.length];
      const gap = (b.s - a.s + sim.L) % sim.L || sim.L;
      if (gap > bestGap) { bestGap = gap; best = (a.s + gap / 2) % sim.L; }
    }
    sim.animals.push({ seat: p.seat, s: sorted.length ? best : 0, v: beltSpeed(), stamina: STAMINA_MAX * perkOf(p), input: 'cruise', tired: false, bump: 0, perk: perkOf(p), ...(p.bot ? { bot: true, botTimer: 0 } : {}) });
  }
  // Keep the ring sized to the current participants, preserving each animal's angle.
  const n = room.players.length;
  if (n >= 1 && n !== sim.n && n >= Math.min(4, sim.n)) {
    const L = trackLength(n);
    for (const a of sim.animals) a.s = (a.s / sim.L) * L;
    sim.n = n;
    sim.L = L;
  }
}

export function perkOf(p) {
  const m = Number(p && p.perk);
  if (!Number.isFinite(m) || m <= 1) return 1;
  return Math.min(2, m);
}

function staminaMax(a) {
  return STAMINA_MAX * (a.perk || 1);
}

// The ring is a conveyor belt: belt speed (track units/s) carries everyone forward.
// Stage 8: back to the stage 6 cruise speed (BASE_SPEED track units/s), the same for every player count.
export function beltLaps(playerCount) {
  const n = Math.max(1, playerCount || 1);
  return Math.round((BASE_SPEED / trackLength(n)) * 10000) / 10000; // laps per second at cruise
}
export function beltSpeed() {
  return BASE_SPEED;
}

// Effort actually applied: when tired, Faster and Slower both stop working (cruise only).
function effortOf(a) {
  if (a.tired) return 'cruise';
  if (a.input === 'fast' && a.stamina > 0) return 'fast';
  if (a.input === 'slow' && a.stamina > 0) return 'slow';
  return 'cruise';
}

function desiredSpeed(a, sim) {
  const perk = a.perk || 1;
  const belt = beltSpeed(sim ? sim.n : 4);
  const e = effortOf(a);
  if (e === 'slow') return belt * SLOW_MULT;
  if (e === 'fast') return belt * FAST_MULT * perk;
  return belt * perk;
}

function orderAround(sim) {
  return sim.animals.slice().sort((a, b) => a.s - b.s || a.seat - b.seat);
}

function wrap(x, L) {
  return ((x % L) + L) % L;
}

function burstNow(a) {
  if (!(a.burst > 0) || !(a.burstLeft > 0)) return 0;
  return a.burst * (a.burstLeft / BURST_TIME);
}

function updateVelocity(a) {
  a.v = Math.min(MAX_SPEED, Math.max(BASE_SPEED * MIN_SPEED_FRAC, a.base + burstNow(a)));
}

// One simulation step. dt in seconds.
export function stepSim(sim, dt, rng = Math.random) {
  const L = sim.L;
  sim.clock = (sim.clock || 0) + dt;
  const frozen = (sim.countdown || 0) > 0 || (sim.act && sim.act !== 'run');
  const belt = beltSpeed();
  // Keep the order from before movement: faster animals must never tunnel through the one ahead.
  const ring = orderAround(sim);
  const n = ring.length;
  const u = new Array(n);
  for (let i = 0; i < n; i++) {
    u[i] = i === 0 ? ring[0].s : u[i - 1] + wrap(ring[i].s - ring[i - 1].s, L);
  }
  const moved = new Map();
  for (const a of sim.animals) {
    if (a.bot) {
      a.botTimer = (a.botTimer || 0) - dt;
      if (a.botTimer <= 0) {
        const r = rng();
        a.input = r < 0.3 ? 'fast' : r < 0.55 ? 'slow' : 'cruise';
        a.botTimer = 1.5 + rng() * 2.5;
      }
    }
    const effort = effortOf(a);
    if (effort === 'fast' || effort === 'slow') {
      a.stamina = Math.max(0, a.stamina - (effort === 'fast' ? STAMINA_DRAIN : STAMINA_DRAIN_SLOW) * dt);
      if (a.stamina <= 0) a.tired = true;
    } else {
      a.stamina = Math.min(staminaMax(a), a.stamina + STAMINA_RECOVER * (a.perk || 1) * dt);
      if (a.tired && a.stamina >= STAMINA_RESUME) a.tired = false;
    }
    const want = desiredSpeed(a, sim);
    // Base speed eases toward the wanted speed; a bump burst is added on top and decays completely.
    let base = a.base ?? Math.max(belt * MIN_SPEED_FRAC, a.v - burstNow(a));
    base += (want - base) * Math.min(1, IMPULSE_DECAY * dt);
    a.base = Math.max(belt * MIN_SPEED_FRAC, base);
    updateVelocity(a);
    if (frozen) continue; // frozen before GO and during the catch
    if (a.burstLeft > 0) {
      a.burstLeft = Math.max(0, a.burstLeft - dt);
      if (a.burstLeft < 1e-9) { a.burstLeft = 0; a.burst = 0; }
    }
    updateVelocity(a);
    moved.set(a, a.v * dt);
  }
  for (let i = 0; i < n; i++) {
    u[i] += moved.get(ring[i]) || 0;
    ring[i].s = wrap(u[i], L);
  }
  if ((sim.countdown || 0) > 0) sim.countdown = Math.max(0, sim.countdown - dt);

  const size = collisionSize(sim.n);
  // Collisions between neighbours in ring order. Order never changes: nobody passes.
  if (n >= 2) {
    for (let i = 0; i < n; i++) {
      const rear = ring[i];
      const front = ring[(i + 1) % n];
      const frontU = i === n - 1 ? u[0] + L : u[i + 1];
      const gap = frontU - u[i];
      if (gap >= size) continue;
      const closing = rear.v - front.v;
      const key = rear.seat + ':' + front.seat;
      sim.hitAt = sim.hitAt || {};
      const freshPair = sim.hitAt[key] === undefined || sim.clock - sim.hitAt[key] >= HIT_COOLDOWN;
      if (!frozen && closing > 0.02 && freshPair) {
        sim.hitAt[key] = sim.clock;
        rear.bump++;
        front.bump++;
        let mid = rear.s + size / 2;
        mid = wrap(mid, L);
        sim.hits = sim.hits || [];
        sim.hitSeq = (sim.hitSeq || 0) + 1;
        // Chain combo: if the rear animal was itself bumped within the last second, the chain grows (max x4).
        let combo = 1;
        if (rear.bumpedAt !== undefined && sim.clock - rear.bumpedAt <= COMBO_WINDOW) combo = Math.min(COMBO_MAX, (rear.bumpedCombo || 1) + 1);
        front.bumpedAt = sim.clock;
        front.bumpedCombo = combo;
        // The rear animal's own "was bumped" mark is consumed, so one bump cannot feed two chains.
        rear.bumpedAt = undefined;
        sim.hits.push({ id: sim.hitSeq, a: rear.seat, b: front.seat, u: Math.round((mid / L) * 1000) / 1000, combo });
        if (sim.hits.length > HIT_HISTORY) sim.hits.shift();

        // The animal ahead is shot forward. A slow blocker is first brought up to at least belt speed,
        // so holding Slower cannot wall off the animals behind.
        front.base = Math.max(front.base, Math.min(belt, Math.max(belt * SLOW_MULT, rear.base)));
        const amount = Math.min(BURST_MAX, BURST_SPEED * combo);
        front.burst = Math.max(amount, burstNow(front));
        front.burstLeft = BURST_TIME;
        // The chaser bounces back modestly and gives up whatever burst it was carrying.
        rear.burst = 0;
        rear.burstLeft = 0;
        rear.base = Math.max(belt * MIN_SPEED_FRAC, rear.base - Math.min(closing, belt * FAST_MULT) * 0.40 - REAR_KNOCK * belt);
        updateVelocity(rear);
        updateVelocity(front);
        // Stage 8: bumps add nothing to the alert meter directly.
      } else if (!frozen && closing > 0) {
        // Continued contact during the cooldown: the rear animal pushes the one ahead along.
        // Transfer at most the chaser's own effort speed, so this cannot create an extra burst.
        // The chaser keeps moving and the separation pass moves the animal ahead out of the way.
        const push = Math.min(rear.base, belt * FAST_MULT);
        if (front.base < push) front.base = Math.max(front.base, (front.base + push) / 2);
        updateVelocity(front);
      }
    }

    // Separate everyone by pushing forward. Start after the largest gap so the correction
    // propagates through a pack and the leftover space absorbs it.
    let start = 0, largest = -Infinity;
    for (let i = 0; i < n; i++) {
      const next = i === n - 1 ? u[0] + L : u[i + 1];
      const g = next - u[i];
      if (g > largest) { largest = g; start = (i + 1) % n; }
    }
    const idx = (k) => (start + k) % n;
    const line = new Array(n);
    line[0] = u[idx(0)];
    for (let k = 1; k < n; k++) {
      const j = idx(k), prev = idx(k - 1);
      line[k] = line[k - 1] + (u[j] - u[prev]) + (j === 0 ? L : 0);
    }
    for (let k = 1; k < n; k++) {
      if (line[k] < line[k - 1] + size) line[k] = line[k - 1] + size;
    }
    // If the last animal now crowds the first one, pull backwards instead.
    if (line[n - 1] > line[0] + L - size) {
      line[n - 1] = line[0] + L - size;
      for (let k = n - 2; k >= 1; k--) {
        if (line[k] > line[k + 1] - size) line[k] = line[k + 1] - size;
      }
    }
    for (let k = 0; k < n; k++) ring[idx(k)].s = wrap(line[k], L);
  }

  // Placeholder alert meter: fills with the average speed relative to a full sprint.
  const avg = sim.animals.reduce((s, a) => s + Math.max(0, a.v), 0) / Math.max(1, sim.animals.length);
  sim.alert = Math.max(0, Math.min(1, avg / (BASE_SPEED * FAST_MULT)));
  sim.tick++;
  return sim;
}

// Gaps between neighbours in ring order, for tests and the client.
export function neighbourGaps(sim) {
  const ring = orderAround(sim);
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return (b.s - a.s + sim.L) % sim.L;
  });
}

export function ringOrder(sim) {
  return orderAround(sim).map((a) => a.seat);
}

// Compact snapshot: seat, position (0..1 of the lap), stamina, bump counter.
export function snapshot(sim, now = Date.now()) {
  return {
    type: 'snap',
    n: sim.n,
    alert: (sim.meter || 0) >= 1 ? 100 : Math.min(99, Math.floor((sim.meter || 0) * 100 + 1e-8)),
    peek: sim.peek ? 1 : 0,
    zone: zoneFrac(sim.n),
    geo: geometry(sim.n),
    ...(!sim.result && sim.pending?.guaranteed ? { stretch: 1 } : {}),
    result: sim.result ? { caught: sim.result.caught, bottoms: sim.result.bottoms ? 1 : 0, guaranteed: sim.result.guaranteed ? 1 : 0, round: sim.result.round } : null,
    pending: !sim.result && sim.pending ? sim.pending.caught : null,
    act: sim.result ? 'reveal' : (sim.act || 'run'),
    actT: Math.round((sim.actT || 0) * 100) / 100,
    cd: Math.round((sim.countdown || 0) * 10) / 10,
    hits: (sim.hits || []).map((h) => [h.id, h.a, h.b, h.u, h.combo || 1]),
    belt: beltLaps(sim.n),
    a: sim.animals.map((a) => [a.seat, Math.round((a.s / sim.L) * 100000) / 100000, Math.round((a.stamina / staminaMax(a)) * 100), a.bump, a.tired ? 1 : 0, gaitOf(a)]),
  };
}

// ---- Stage 3: awareness meter, farmer peek/wake, capture zone ----
export const METER_BASE = 0.00937; // stage 14: cruise wake about 57s at 100% // per second, even when everyone is slow
export const METER_SPEED = 0.0214; // extra per second at full sprint speed
export const PEEK_AT = 0.80;
// Stage 14: the hunter always wakes at exactly 100%. Near the end the fill rate surges and slows randomly.
export const METER_FLUCTUATE_AT = 0.70;
export const BOTTOMS_AT = 3; // 3 or more caught → Bottoms up
export const ZONE_CENTER = 0; // fixed zone centred at the top of the ring (lap fraction 0)
export const ZONE_SPAN = 2; // zone width in neighbour-spacings
export const COUNTDOWN_S = 3.2; // 3, 2, 1, GO before animals start moving
export const WAKE_S = 0.8; // farmer jumps up
export const READY_S = 0.9; // farmer raises the net
export const THROW_S = 2.0; // net flies out and spreads before the reveal

function gaitOf(a) {
  const e = effortOf(a);
  return e === 'fast' ? 1 : e === 'slow' ? 2 : 0;
}

// Zone width as a fraction of the lap.
export const ZONE_MIN_FRAC = 0.16; // legacy export
export function zoneSpacings(playerCount) {
  const n = Math.max(4, Math.min(16, playerCount || 4));
  return zoneFrac(n) * n;
}
// Stage 13: the red arc spans two icon diameters at every player count.
// This exceeds the width needed for the zone to be naturally occupied at wake and near the end of each round.
export function zoneFrac(playerCount) {
  const n = Math.max(4, Math.min(16, Math.round(playerCount || 4)));
  return round6(4 * iconRadiusFrac(n));
}
// Shared geometry sent to phones: icon diameter as a fraction of the ring width, angular radius in laps.
export function geometry(playerCount) {
  return [iconFraction(playerCount), iconRadiusFrac(playerCount)];
}

// Alert meter fill-rate scale: rises with the player count (1.0 at 4 → 1.45 at 16).
export function meterScale(playerCount) {
  const n = Math.max(4, Math.min(16, playerCount || 4));
  return 1 + ((n - 4) / 12) * 0.45;
}

export function beginRound(sim, rng = Math.random, round = 1) {
  sim.meter = 0;
  sim.alert = 0;
  sim.peek = false;
  delete sim.wakeAt;
  sim.meterRng = (Math.floor(rng() * 4294967296) >>> 0) || 1;
  sim.meterRate = 1;
  sim.meterRateLeft = 0;
  sim.round = round;
  sim.result = null;
  sim.act = 'run';
  sim.actT = 0;
  sim.pending = null;
  sim.countdown = COUNTDOWN_S;
  sim.hits = [];
  for (const a of sim.animals) { a.input = 'cruise'; a.stamina = staminaMax(a); a.tired = false; a.v = beltSpeed() * (a.perk || 1); a.base = a.v; a.burst = 0; a.burstLeft = 0; a.bumpedAt = undefined; a.bumpedCombo = undefined; }
  sim.hitAt = {};
  return sim;
}

function lapDist(a, b) {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
}

export function inZone(sim, a) {
  // Caught when any part of the icon touches the red zone.
  return lapDist(a.s / sim.L, ZONE_CENTER) <= zoneFrac(sim.n) / 2 + iconRadiusFrac(sim.n) + 1e-9;
}

// Caught seats. If the zone is empty at wake, the closest animal(s) to the zone are caught instead,
// so at least one animal is always caught.
export function catchAtWake(sim) {
  const inside = sim.animals.filter((a) => inZone(sim, a)).map((a) => a.seat);
  if (inside.length) return { caught: inside, guaranteed: false };
  const half = zoneFrac(sim.n) / 2 + iconRadiusFrac(sim.n);
  const dist = sim.animals.map((a) => ({ seat: a.seat, d: lapDist(a.s / sim.L, ZONE_CENTER) - half }));
  const best = Math.min(...dist.map((x) => x.d));
  return { caught: dist.filter((x) => x.d <= best + 1e-6).map((x) => x.seat), guaranteed: true };
}

// Server-only seeded generator; its state is persisted with the round and never sent to phones.
function meterRandom(sim) {
  let x = (sim.meterRng || 0x9e3779b9) >>> 0;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  sim.meterRng = x;
  return x / 4294967296;
}

function meterFill(sim, base, dt) {
  sim.meter = sim.meter || 0;
  let remaining = dt;
  while (remaining > 1e-12 && sim.meter < 1) {
    if (sim.meter < METER_FLUCTUATE_AT) {
      const toStart = (METER_FLUCTUATE_AT - sim.meter) / base;
      if (remaining < toStart) { sim.meter += base * remaining; return; }
      sim.meter = METER_FLUCTUATE_AT;
      remaining -= toStart;
      continue;
    }
    if (!(sim.meterRateLeft > 1e-12)) {
      // Each interval is either a lull or a surge, chosen independently.
      sim.meterRate = meterRandom(sim) < 0.5
        ? 0.6 + 0.25 * meterRandom(sim)
        : 1.25 + 0.35 * meterRandom(sim);
      sim.meterRateLeft = 1 + meterRandom(sim);
    }
    const step = Math.min(remaining, sim.meterRateLeft);
    sim.meter = Math.min(1, sim.meter + base * sim.meterRate * step);
    sim.meterRateLeft -= step;
    remaining -= step;
  }
}

// Advance the shared meter; returns 'wake' when the farmer wakes.
export function stepMeter(sim, dt) {
  if (sim.result) return null;
  if (sim.act && sim.act !== 'run') return stepCatch(sim, dt);
  if ((sim.countdown || 0) > 0) return null;
  const maxV = beltSpeed() * FAST_MULT;
  const avg = sim.animals.reduce((s, a) => s + Math.max(0, a.v), 0) / Math.max(1, sim.animals.length);
  const speedPart = Math.max(0, Math.min(1.2, avg / maxV));
  if (dt > 0) meterFill(sim, METER_BASE + METER_SPEED * speedPart, dt);
  if (sim.meter >= 1 - 1e-10) sim.meter = 1;
  sim.peek = sim.meter >= PEEK_AT;
  sim.alert = sim.meter;
  if (sim.meter >= 1) {
    const c = catchAtWake(sim);
    sim.pending = { caught: c.caught, guaranteed: c.guaranteed, bottoms: c.caught.length >= BOTTOMS_AT, round: sim.round || 1 };
    sim.act = 'wake';
    sim.actT = 0;
    sim.peek = true;
    return 'wake';
  }
  return null;
}

// Farmer catch sequence, driven by the server so every phone shows the same phase.
function stepCatch(sim, dt) {
  sim.actT = (sim.actT || 0) + dt;
  if (sim.act === 'wake' && sim.actT >= WAKE_S) { sim.act = 'ready'; sim.actT -= WAKE_S; }
  if (sim.act === 'ready' && sim.actT >= READY_S) { sim.act = 'throw'; sim.actT -= READY_S; }
  if (sim.act === 'throw' && sim.actT >= THROW_S) {
    const c = sim.pending || { caught: [], guaranteed: false, bottoms: false, round: sim.round || 1 };
    sim.result = c;
    sim.pending = null;
    sim.act = 'reveal';
    return 'reveal';
  }
  return null;
}

// Capture-zone blink period in seconds: about 1.6s at low alert, about 0.15s near the maximum.
export function blinkPeriod(alert) {
  const a = Math.max(0, Math.min(100, Number(alert) || 0)) / 100;
  return Math.round((1.6 - a * (1.6 - 0.15)) * 1000) / 1000;
}
