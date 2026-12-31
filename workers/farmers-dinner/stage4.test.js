import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRoom, joinRoom, leaveRoom, startRoom, addBot, removeBot, publicRoom, applyCatch, nextRound,
  MAX_PLAYERS, ANIMALS,
} from './room.js';
import { startSim, beginRound, stepSim, stepMeter, ringScale, animalSize, iconRadiusFrac, zoneFrac, catchAtWake, snapshot } from './sim.js';
import { DICTS } from '../../lib/i18n/index.js';
import { romanizeThai } from '../../lib/i18n/thai-pronounce.js';

const dev = (n) => 'device-' + String(n).padStart(4, '0');
const make = (mode = 'quick') => createRoom({ code: 'ABCD', mode, hostDevice: dev(1), hostName: 'Ann' }).room;

test('ring grows smoothly from 58% at 4 players to full size at 16', () => {
  assert.equal(ringScale(4), 0.58);
  assert.equal(ringScale(1), 0.58);
  assert.equal(ringScale(16), 1);
  assert.equal(ringScale(20), 1);
  assert.ok(Math.abs(ringScale(8) - 0.72) < 1e-9);
  for (let n = 4; n < 16; n++) assert.ok(ringScale(n + 1) > ringScale(n));
  for (let n = 4; n <= 16; n++) {
    assert.ok(zoneFrac(n) > 0 && (zoneFrac(n) + 2 * iconRadiusFrac(n)) * n >= 1.35 && (zoneFrac(n) + 2 * iconRadiusFrac(n)) * n <= 1.7);
    // 370px full circle: neighbouring icons fit on the ring.
    const chord = 2 * (370 * 0.4 * ringScale(n)) * Math.sin(Math.PI / n);
    assert.ok(animalSize(n) < chord, n + ' icons overlap');
  }
});

test('room holds 16 players with 16 distinct translated animals and rejects the 17th', () => {
  const room = make();
  assert.equal(MAX_PLAYERS, 16);
  for (let i = 2; i <= 16; i++) assert.equal(joinRoom(room, { device: dev(i) }).error, undefined);
  assert.equal(publicRoom(room, dev(1)).max, 16);
  assert.equal(new Set(room.players.map((p) => p.animal)).size, 16);
  assert.equal(joinRoom(room, { device: dev(17) }).error, 'full');
  assert.equal(ANIMALS.length, 16);
  assert.equal(new Set(ANIMALS.map((a) => a.emoji)).size, 16);
  for (const lang of ['en', 'zh', 'th']) {
    const names = ANIMALS.map((a) => DICTS[lang]['fd.animal.' + a.id]);
    assert.ok(names.every(Boolean), lang);
    assert.equal(new Set(names).size, 16, lang);
  }
  for (const a of ANIMALS) assert.ok(romanizeThai(DICTS.th['fd.animal.' + a.id]), a.id);
});

test('host adds and removes bots, only up to 4 total', () => {
  const room = make();
  joinRoom(room, { device: dev(2) });
  assert.equal(addBot(room, dev(2)).error, 'not_host');
  assert.equal(addBot(room, dev(1)).error, undefined);
  assert.equal(removeBot(room, dev(2)).error, 'not_host');
  assert.equal(removeBot(room, dev(1)).error, undefined);
  assert.equal(room.players.length, 2);
  addBot(room, dev(1));
  addBot(room, dev(1));
  assert.equal(room.players.length, 4);
  assert.equal(room.players.filter((p) => p.bot).length, 2);
  assert.equal(addBot(room, dev(1)).error, undefined);
  assert.equal(room.players.length, 5);
  assert.equal(startRoom(room, dev(1)).error, undefined);
  assert.equal(room.players.length, 5);
  assert.equal(removeBot(room, dev(1)).error, 'already_started');
});

test('start with bots fills 1, 2 or 3 humans to 4 and leaves full rooms unchanged', () => {
  for (let humans = 1; humans <= 5; humans++) {
    const room = make();
    for (let i = 2; i <= humans; i++) joinRoom(room, { device: dev(i) });
    if (humans > 1) assert.equal(startRoom(make(), dev(2), Date.now(), true).error, 'not_host');
    assert.equal(startRoom(room, dev(1), Date.now(), true).error, undefined);
    assert.equal(room.players.length, Math.max(4, humans));
    assert.equal(room.players.filter((p) => p.bot).length, Math.max(0, 4 - humans));
    assert.equal(new Set(room.players.map((p) => p.animal)).size, room.players.length);
  }
});

test('a human joining the lobby replaces a bot; last human leaving ends the room', () => {
  const room = make('named');
  addBot(room, dev(1));
  joinRoom(room, { device: dev(2) }); // missing name must not remove the bot
  assert.equal(room.players.filter((p) => p.bot).length, 1);
  joinRoom(room, { device: dev(2), name: 'Ben' });
  assert.equal(room.players.length, 3);
  assert.equal(room.players.filter((p) => p.bot).length, 1);
  addBot(room, dev(1));
  leaveRoom(room, dev(1));
  assert.equal(room.host, dev(2));
  const end = leaveRoom(room, dev(2));
  assert.equal(end.empty, true);
  assert.equal(room.phase, 'ended');
});

test('bots change speed on the server, can be caught, and never drink', () => {
  const room = make('named');
  startRoom(room, dev(1), Date.now(), true);
  const sim = beginRound(startSim(room), () => 0);
  const seq = [0.1, 0.9, 0.4, 0.1, 0.8];
  let k = 0;
  const seen = new Set();
  for (let i = 0; i < 120; i++) {
    stepSim(sim, 1 / 12, () => seq[k++ % seq.length]);
    for (const a of sim.animals) if (a.bot) seen.add(a.input);
  }
  assert.deepEqual([...seen].sort(), ['cruise', 'fast', 'slow']);
  assert.equal(sim.animals[0].input, 'cruise');

  // Put only bots in the zone.
  sim.animals[0].s = sim.L * 0.5;
  for (const a of sim.animals.slice(1)) a.s = 0;
  const c = catchAtWake(sim);
  assert.equal(c.caught.length, 3);
  sim.result = { ...c, bottoms: true, round: 1 };
  applyCatch(room, sim.result);
  assert.equal(room.sim.result.bottoms, false);
  assert.equal(snapshot(sim).result.caught.length, 3);
  assert.ok(room.players.every((p) => p.drinks === 0 && p.bottoms === 0));
  assert.equal(publicRoom(room, dev(1)).players.filter((p) => p.bot && p.online).length, 3);

  nextRound(room, dev(1));
  sim.result = { caught: room.players.map((p) => p.seat), guaranteed: false, bottoms: true, round: 2 };
  applyCatch(room, sim.result);
  assert.equal(room.players[0].drinks, 1);
  assert.ok(room.players.filter((p) => p.bot).every((p) => p.drinks === 0));
});

test('late joiner resizes the ring and rounds always catch someone up to 16', () => {
  const room = make();
  for (let i = 2; i <= 4; i++) joinRoom(room, { device: dev(i) });
  startRoom(room, dev(1));
  const sim = beginRound(startSim(room));
  for (let n = 5; n <= 16; n++) assert.equal(joinRoom(room, { device: dev(n) }).error, undefined);
  return import('./sim.js').then(({ syncSeats }) => {
    const before = sim.animals.map((a) => a.s / sim.L);
    syncSeats(sim, room);
    assert.equal(sim.n, 16);
    before.forEach((u, i) => assert.ok(Math.abs(sim.animals[i].s / sim.L - u) < 1e-9));
    let guard = 0;
    while (!sim.result && guard++ < 4000) { stepSim(sim, 1 / 12); stepMeter(sim, 1 / 12); }
    assert.ok(sim.result && sim.result.caught.length >= 1);
  });
});

test('sip tally has singular and plural forms and bot strings are translated', () => {
  assert.equal(DICTS.en['fd.sip'], '{n} sip');
  assert.equal(DICTS.en['fd.sips'], '{n} sips');
  for (const lang of ['en', 'zh', 'th']) {
    for (const key of ['fd.sip', 'fd.addBot', 'fd.removeBot', 'fd.startBots', 'fd.bot']) assert.ok(DICTS[lang][key], lang + ' ' + key);
  }
});
