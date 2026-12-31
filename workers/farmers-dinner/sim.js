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
export const NUDGE_FORWARD = 0; // stage 7: a bump no longer pushes the animal ahead forward
export const REAR_KNOCK = 0.12; // stage 8: modest rear bounce, as a fraction of belt speed
export const HIT_COOLDOWN = 2.5;
export const COMBO_WINDOW = 1.0; // a bumped animal that bumps the next one within 1s continues the chain
export const COMBO_MAX = 4; // combo multiplier caps at x4 // seconds before the same pair can register another visible bump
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

// One simulation step. dt in seconds.
export function stepSim(sim, dt, rng = Math.random) {
  const L = sim.L;
  sim.clock = (sim.clock || 0) + dt;
  const frozen = (sim.countdown || 0) > 0 || (sim.act && sim.act !== 'run');
  const belt = beltSpeed();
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
    // v holds the current speed, including collision impulses that decay back to the wanted speed.
    a.v += (want - a.v) * Math.min(1, IMPULSE_DECAY * dt);
    a.v = Math.max(belt * MIN_SPEED_FRAC, a.v);
    if (frozen) continue; // frozen before GO and during the catch
    a.s = (a.s + a.v * dt) % L;
    if (a.s < 0) a.s += L;
  }
  if ((sim.countdown || 0) > 0) sim.countdown = Math.max(0, sim.countdown - dt);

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
        // Separate: the rear animal is pushed back so they never overlap; the front is not pushed forward.
        rear.s = (rear.s - overlap + L) % L;
        const key = rear.seat + ':' + front.seat;
        sim.hitAt = sim.hitAt || {};
        const freshPair = sim.hitAt[key] === undefined || sim.clock - sim.hitAt[key] >= HIT_COOLDOWN;
        if (closing > 0 && freshPair) {
          // Modest bounce back for the rear animal only; the animal ahead keeps its own speed.
          rear.v = Math.max(belt * MIN_SPEED_FRAC, rear.v - closing * 0.35 - REAR_KNOCK * belt);
        } else {
          // Still touching during the cooldown: ride just behind, no repeated knock.
          rear.v = Math.max(belt * MIN_SPEED_FRAC, Math.min(rear.v, front.v));
        }
        if (closing > 0.02 && freshPair) {
          sim.hitAt[key] = sim.clock;
          rear.bump++;
          front.bump++;
          let mid = rear.s + (((front.s - rear.s + L) % L) / 2);
          mid = ((mid % L) + L) % L;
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
          if (sim.hits.length > 4) sim.hits.shift();
          // Stage 8: bumps add nothing to the alert meter.
        }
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
    n: sim.n,
    alert: Math.round((sim.meter || 0) * 100),
    peek: sim.peek ? 1 : 0,
    zone: Math.round(zoneFrac(sim.n) * 1000) / 1000,
    result: sim.result ? { caught: sim.result.caught, bottoms: sim.result.bottoms ? 1 : 0, guaranteed: sim.result.guaranteed ? 1 : 0, round: sim.result.round } : null,
    pending: !sim.result && sim.pending ? sim.pending.caught : null,
    act: sim.result ? 'reveal' : (sim.act || 'run'),
    actT: Math.round((sim.actT || 0) * 100) / 100,
    cd: Math.round((sim.countdown || 0) * 10) / 10,
    hits: (sim.hits || []).map((h) => [h.id, h.a, h.b, h.u, h.combo || 1]),
    belt: beltLaps(sim.n),
    a: sim.animals.map((a) => [a.seat, Math.round((a.s / sim.L) * 1000) / 1000, Math.round((a.stamina / staminaMax(a)) * 100), a.bump, a.tired ? 1 : 0, gaitOf(a)]),
  };
}

// ---- Stage 3: awareness meter, farmer peek/wake, capture zone ----
export const METER_BASE = 0.009; // stage 8: cruise wake about 55s (90%) to 61s (100%) // per second, even when everyone is slow
export const METER_SPEED = 0.0206; // extra per second at full sprint speed
export const PEEK_AT = 0.80;
export const WAKE_MIN = 0.90; // wake at a random meter value between 90% and 100%
export const WAKE_MAX = 1.0;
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
// Stage 7: the zone covers more neighbour-spacings as the table grows (2.5 at 4 → 3.5 at 16),
// and never less than 16% of the lap, so it is not a sliver at 16 players.
export const ZONE_MIN_FRAC = 0.16;
export function zoneSpacings(playerCount) {
  const n = Math.max(4, Math.min(16, playerCount || 4));
  return 2.5 + ((n - 4) / 12) * 1.0;
}
export function zoneFrac(playerCount) {
  const n = Math.max(1, playerCount || 1);
  return Math.min(0.7, Math.max(ZONE_MIN_FRAC, zoneSpacings(n) / n));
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
  sim.wakeAt = WAKE_MIN + (WAKE_MAX - WAKE_MIN) * rng();
  sim.round = round;
  sim.result = null;
  sim.act = 'run';
  sim.actT = 0;
  sim.pending = null;
  sim.countdown = COUNTDOWN_S;
  sim.hits = [];
  for (const a of sim.animals) { a.input = 'cruise'; a.stamina = staminaMax(a); a.tired = false; a.v = beltSpeed() * (a.perk || 1); }
  sim.hitAt = {};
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
  if (sim.act && sim.act !== 'run') return stepCatch(sim, dt);
  if ((sim.countdown || 0) > 0) return null;
  const maxV = beltSpeed() * FAST_MULT;
  const avg = sim.animals.reduce((s, a) => s + Math.max(0, a.v), 0) / Math.max(1, sim.animals.length);
  const speedPart = Math.max(0, Math.min(1.2, avg / maxV));
  sim.meter = Math.min(1, (sim.meter || 0) + (METER_BASE + METER_SPEED * speedPart) * dt);
  sim.peek = sim.meter >= PEEK_AT;
  sim.alert = sim.meter;
  if (sim.meter >= (sim.wakeAt ?? 1)) {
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
