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
export const ZONE_SPACING = 1.5; // stage 3 capture zone covers about 1.5 animals' worth of spacing

export const TAU = Math.PI * 2;

export function trackLength(playerCount) {
  return Math.max(1, playerCount) * GAP;
}

// Visual scale of the ring on the phone: 4 players = 1, more players draw smaller so it still fits.
export function ringScale(playerCount) {
  const n = Math.max(4, playerCount || 4);
  return Math.max(0.78, Math.min(1, 1 - (n - 4) * 0.025));
}

// Stage 3: capture zone arc in radians. About 1.5 neighbour-spacings, so it shrinks as the ring grows.
export function zoneArc(playerCount) {
  const n = Math.max(1, playerCount || 1);
  return (ZONE_SPACING * TAU) / n;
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
    sim.animals.push({ seat: p.seat, s: sorted.length ? best : 0, v: BASE_SPEED, stamina: STAMINA_MAX, input: 'cruise', tired: false, bump: 0 });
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
export function stepSim(sim, dt) {
  const L = sim.L;
  for (const a of sim.animals) {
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
    alert: Math.round(sim.alert * 100),
    a: sim.animals.map((a) => [a.seat, Math.round((a.s / sim.L) * 10000) / 10000, Math.round(a.stamina), a.bump, a.tired ? 1 : 0]),
  };
}
