// Farmer's Dinner — stage 2 movement on the ring (pure logic, shared by the Durable Object and tests).
// Positions are logical track units. The logical track grows with the player count locked at Start,
// so the gap between neighbours stays the same; the phone scales the drawing down to fit the screen.

export const TICK_HZ = 12;
export const SNAPSHOT_EVERY = 1; // broadcast every tick (12 Hz); outgoing messages are not billed as incoming
export const GAP = 1; // logical spacing between neighbours at Start
export const ANIMAL_SIZE = 0.56; // logical diameter of an animal; < GAP so neighbours never touch when evenly spaced
export const BASE_SPEED = 0.30; // track units per second (about 0.3 gaps per second)
export const FAST_MULT = 1.9;
export const SLOW_MULT = 0.45; // slower never stops
export const STAMINA_MAX = 100;
export const STAMINA_DRAIN = 30; // per second while sprinting
export const STAMINA_RECOVER = 16; // per second otherwise
export const STAMINA_RESUME = 25; // after running dry, sprint is locked until stamina refills to this
export const BOUNCE_BACK = 0.55; // the chaser is pushed back by this fraction of the overlap speed
export const NUDGE_FORWARD = 0.22; // the animal ahead gets a small push forward
export const IMPULSE_DECAY = 2.6; // per second, impulses fade back to the cruising speed
export const ZONE_SPACING = 2; // kept for older callers; zone width is ZONE_SPAN spacings

export const TAU = Math.PI * 2;

export function trackLength(playerCount) {
  return Math.max(1, playerCount) * GAP;
}

// Visual scale of the ring on the phone: 4 players (or fewer in lobby) = 43%, 16 players = full size.
export function ringScale(playerCount) {
  const n = Math.max(4, Math.min(16, playerCount || 4));
  return Math.round((0.43 + ((n - 4) / 12) * 0.57) * 10000) / 10000;
}

// Animal diameter in px. Small rings keep substantial icons so the few animals sit close together;
// full rings use compact icons so all 16 fit without overlapping.
export function animalSize(playerCount) {
  const n = Math.max(4, Math.min(16, playerCount || 4));
  return Math.round(44 - ((n - 4) / 12) * 10);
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
    v: BASE_SPEED,
    stamina: STAMINA_MAX,
    input: 'cruise',
    tired: false,
    bump: 0,
    ...(p.bot ? { bot: true, botTimer: 0 } : {}),
  }));
  room.sim = { n, L, t: now, tick: 0, animals, alert: 0 };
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
    if (bySeat(sim, p.seat)) continue;
    // Place the newcomer in the largest gap.
    const sorted = sim.animals.slice().sort((a, b) => a.s - b.s);
    let best = 0, bestGap = -1;
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i], b = sorted[(i + 1) % sorted.length];
      const gap = (b.s - a.s + sim.L) % sim.L || sim.L;
      if (gap > bestGap) { bestGap = gap; best = (a.s + gap / 2) % sim.L; }
    }
    sim.animals.push({ seat: p.seat, s: sorted.length ? best : 0, v: BASE_SPEED, stamina: STAMINA_MAX, input: 'cruise', tired: false, bump: 0, ...(p.bot ? { bot: true, botTimer: 0 } : {}) });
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

function desiredSpeed(a) {
  if (a.input === 'slow') return BASE_SPEED * SLOW_MULT;
  if (a.input === 'fast' && !a.tired && a.stamina > 0) return BASE_SPEED * FAST_MULT;
  return BASE_SPEED;
}

function orderAround(sim) {
  return sim.animals.slice().sort((a, b) => a.s - b.s || a.seat - b.seat);
}

// One simulation step. dt in seconds.
export function stepSim(sim, dt, rng = Math.random) {
  const L = sim.L;
  for (const a of sim.animals) {
    if (a.bot) {
      a.botTimer = (a.botTimer || 0) - dt;
      if (a.botTimer <= 0) {
        const r = rng();
        a.input = r < 0.3 ? 'fast' : r < 0.55 ? 'slow' : 'cruise';
        a.botTimer = 1.5 + rng() * 2.5;
      }
    }
    const sprinting = a.input === 'fast' && !a.tired && a.stamina > 0;
    if (sprinting) {
      a.stamina = Math.max(0, a.stamina - STAMINA_DRAIN * dt);
      if (a.stamina <= 0) a.tired = true;
    } else {
      a.stamina = Math.min(STAMINA_MAX, a.stamina + STAMINA_RECOVER * dt);
      if (a.tired && a.stamina >= STAMINA_RESUME) a.tired = false;
    }
    const want = desiredSpeed(a);
    // v holds the current speed, including collision impulses that decay back to the wanted speed.
    a.v += (want - a.v) * Math.min(1, IMPULSE_DECAY * dt);
    a.s = (a.s + a.v * dt) % L;
    if (a.s < 0) a.s += L;
  }

  // Collisions between neighbours in ring order. Order never changes: nobody passes.
  const ring = orderAround(sim);
  const n = ring.length;
  if (n >= 2) {
    for (let i = 0; i < n; i++) {
      const rear = ring[i];
      const front = ring[(i + 1) % n];
      if (rear === front) continue;
      let gap = (front.s - rear.s + L) % L;
      if (n === 1) continue;
      if (gap < ANIMAL_SIZE) {
        const overlap = ANIMAL_SIZE - gap;
        const closing = rear.v - front.v;
        // Separate: push the rear back and the front forward, keeping order.
        rear.s = (rear.s - overlap * 0.5 + L) % L;
        front.s = (front.s + overlap * 0.5) % L;
        if (closing > 0) {
          rear.v = rear.v - (1 + BOUNCE_BACK) * closing * 0.5 - BOUNCE_BACK * 0.15;
          front.v = front.v + NUDGE_FORWARD + closing * 0.15;
        } else {
          rear.v = Math.min(rear.v, front.v);
        }
        rear.bump++;
        front.bump++;
        gap = ANIMAL_SIZE;
      }
    }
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
    t: now,
    n: sim.n,
    alert: Math.round((sim.meter || 0) * 100),
    peek: sim.peek ? 1 : 0,
    zone: Math.round(zoneFrac(sim.n) * 1000) / 1000,
    result: sim.result ? { caught: sim.result.caught, bottoms: sim.result.bottoms ? 1 : 0, guaranteed: sim.result.guaranteed ? 1 : 0, round: sim.result.round } : null,
    a: sim.animals.map((a) => [a.seat, Math.round((a.s / sim.L) * 10000) / 10000, Math.round(a.stamina), a.bump, a.tired ? 1 : 0]),
  };
}

// ---- Stage 3: awareness meter, farmer peek/wake, capture zone ----
export const METER_BASE = 0.030; // per second, even when everyone is slow
export const METER_SPEED = 0.055; // extra per second at full sprint speed
export const PEEK_AT = 0.80;
export const WAKE_MIN = 0.90; // wake at a random meter value between 90% and 100%
export const WAKE_MAX = 1.0;
export const BOTTOMS_AT = 3; // 3 or more caught → Bottoms up
export const ZONE_CENTER = 0; // fixed zone centred at the top of the ring (lap fraction 0)
export const ZONE_SPAN = 2; // zone width in neighbour-spacings

// Zone width as a fraction of the lap.
export function zoneFrac(playerCount) {
  return Math.min(0.6, ZONE_SPAN / Math.max(1, playerCount || 1));
}

export function beginRound(sim, rng = Math.random, round = 1) {
  sim.meter = 0;
  sim.alert = 0;
  sim.peek = false;
  sim.wakeAt = WAKE_MIN + (WAKE_MAX - WAKE_MIN) * rng();
  sim.round = round;
  sim.result = null;
  for (const a of sim.animals) { a.input = 'cruise'; a.stamina = STAMINA_MAX; a.tired = false; }
  return sim;
}

function lapDist(a, b) {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
}

export function inZone(sim, a) {
  return lapDist(a.s / sim.L, ZONE_CENTER) <= zoneFrac(sim.n) / 2 + 1e-9;
}

// Caught seats. If the zone is empty at wake, the closest animal(s) to the zone are caught instead,
// so at least one animal is always caught.
export function catchAtWake(sim) {
  const inside = sim.animals.filter((a) => inZone(sim, a)).map((a) => a.seat);
  if (inside.length) return { caught: inside, guaranteed: false };
  const half = zoneFrac(sim.n) / 2;
  const dist = sim.animals.map((a) => ({ seat: a.seat, d: lapDist(a.s / sim.L, ZONE_CENTER) - half }));
  const best = Math.min(...dist.map((x) => x.d));
  return { caught: dist.filter((x) => x.d <= best + 1e-6).map((x) => x.seat), guaranteed: true };
}

// Advance the shared meter; returns 'wake' when the farmer wakes.
export function stepMeter(sim, dt) {
  if (sim.result) return null;
  const maxV = BASE_SPEED * FAST_MULT;
  const avg = sim.animals.reduce((s, a) => s + Math.max(0, a.v), 0) / Math.max(1, sim.animals.length);
  const speedPart = Math.max(0, Math.min(1.2, avg / maxV));
  sim.meter = Math.min(1, (sim.meter || 0) + (METER_BASE + METER_SPEED * speedPart) * dt);
  sim.peek = sim.meter >= PEEK_AT;
  sim.alert = sim.meter;
  if (sim.meter >= (sim.wakeAt ?? 1)) {
    const c = catchAtWake(sim);
    sim.result = { caught: c.caught, guaranteed: c.guaranteed, bottoms: c.caught.length >= BOTTOMS_AT, round: sim.round || 1 };
    return 'wake';
  }
  return null;
}
