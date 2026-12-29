import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createRoom, joinRoom, leaveRoom, startRoom, endRoom, publicRoom, nextAlarm, cleanCode, cleanName, makeCode,
  MAX_PLAYERS, IDLE_MS, ENDED_GRACE_MS, ANIMALS,
} from './room.js';

const dev = (n) => 'device-' + String(n).padStart(4, '0');
const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };

test('host creates a quick room and is seated with an animal', () => {
  const { room } = createRoom({ code: 'ABCD', mode: 'quick', hostDevice: dev(1), now: 1000 });
  assert.equal(room.phase, 'lobby');
  assert.equal(room.players.length, 1);
  assert.equal(room.host, dev(1));
  assert.ok(ANIMALS.some((a) => a.id === room.players[0].animal));
  assert.equal(room.players[0].name, '');
  assert.equal(createRoom({ code: 'ABCD', mode: 'party', hostDevice: dev(1) }).error, 'bad_mode');
});

test('named rooms need a name, trimmed and at most 24 characters', () => {
  assert.equal(createRoom({ code: 'ABCD', mode: 'named', hostDevice: dev(1), hostName: '   ' }).error, 'need_name');
  const { room } = createRoom({ code: 'ABCD', mode: 'named', hostDevice: dev(1), hostName: '  Ann  ' });
  assert.equal(room.players[0].name, 'Ann');
  const r = joinRoom(room, { device: dev(2), name: 'x'.repeat(40) });
  assert.equal(r.player.name.length, 24);
  assert.equal(joinRoom(room, { device: dev(3), name: '' }).error, 'need_name');
  assert.equal(cleanName('a  b'), 'a b');
  // Quick joiners never need a name.
  const q = createRoom({ code: 'WXYZ', mode: 'quick', hostDevice: dev(1) }).room;
  assert.equal(joinRoom(q, { device: dev(2) }).error, undefined);
});

test('animals are random but never repeated; room holds 2 to 12 players', () => {
  const { room } = createRoom({ code: 'ABCD', mode: 'quick', hostDevice: dev(1), rng: () => 0 });
  for (let i = 2; i <= MAX_PLAYERS; i++) assert.equal(joinRoom(room, { device: dev(i) }, Date.now(), () => 0).error, undefined);
  assert.equal(room.players.length, 12);
  assert.equal(new Set(room.players.map((p) => p.animal)).size, 12);
  assert.equal(joinRoom(room, { device: dev(99) }).error, 'full');
  const a = createRoom({ code: 'ABCD', mode: 'quick', hostDevice: dev(1), rng: seq([0.1]) }).room.players[0].animal;
  const b = createRoom({ code: 'ABCD', mode: 'quick', hostDevice: dev(1), rng: seq([0.9]) }).room.players[0].animal;
  assert.notEqual(a, b);
});

test('refresh reconnects the same device to the same seat and animal', () => {
  const { room } = createRoom({ code: 'ABCD', mode: 'quick', hostDevice: dev(1) });
  const first = joinRoom(room, { device: dev(2) }).player;
  const again = joinRoom(room, { device: dev(2) });
  assert.equal(again.rejoined, true);
  assert.equal(again.player.animal, first.animal);
  assert.equal(again.player.seat, first.seat);
  assert.equal(room.players.length, 2);
});

test('leaving frees the seat and animal; host leaving passes host on; last leave ends the room', () => {
  const { room } = createRoom({ code: 'ABCD', mode: 'quick', hostDevice: dev(1) });
  joinRoom(room, { device: dev(2) });
  joinRoom(room, { device: dev(3) });
  const gone = room.players[1].animal;
  leaveRoom(room, dev(2));
  assert.deepEqual(room.players.map((p) => p.device), [dev(1), dev(3)]);
  const back = joinRoom(room, { device: dev(4) }).player;
  assert.ok(back.animal);
  assert.notEqual(room.players[0].seat, back.seat);
  assert.ok(gone);
  leaveRoom(room, dev(1));
  assert.equal(room.host, dev(3));
  leaveRoom(room, dev(3));
  leaveRoom(room, dev(4));
  assert.equal(room.phase, 'ended');
  assert.equal(leaveRoom(room, dev(4)).changed, false);
});

test('only the host starts, with at least 4 players; late joiners enter the running game', () => {
  const { room } = createRoom({ code: 'ABCD', mode: 'quick', hostDevice: dev(1) });
  assert.equal(startRoom(room, dev(1)).error, 'need_players');
  joinRoom(room, { device: dev(2) });
  joinRoom(room, { device: dev(3) });
  assert.equal(startRoom(room, dev(1)).error, 'need_players');
  joinRoom(room, { device: dev(4) });
  assert.equal(startRoom(room, dev(2)).error, 'not_host');
  assert.equal(startRoom(room, dev(1)).error, undefined);
  assert.equal(room.phase, 'playing');
  assert.equal(startRoom(room, dev(1)).error, 'already_started');
  assert.equal(joinRoom(room, { device: dev(9) }).rejoined, false); // stage 2: late joiners enter the running game
  assert.equal(joinRoom(room, { device: dev(2) }).rejoined, true);
  assert.equal(endRoom(room, dev(2)).error, 'not_host');
  endRoom(room, dev(1));
  assert.equal(room.phase, 'ended');
});

test('public view hides device ids and marks you and the host', () => {
  const { room } = createRoom({ code: 'ABCD', mode: 'named', hostDevice: dev(1), hostName: 'Ann' });
  joinRoom(room, { device: dev(2), name: 'Bob' });
  const v = publicRoom(room, dev(2), new Set([dev(2)]));
  assert.equal(v.isHost, false);
  assert.equal(v.seated, true);
  assert.equal(v.count, 2);
  assert.deepEqual(v.players.map((p) => [p.name, p.you, p.host, p.online]), [['Ann', false, true, false], ['Bob', true, false, true]]);
  const text = JSON.stringify(v);
  assert.ok(!text.includes(dev(1)) && !text.includes(dev(2)));
  assert.ok(v.players.every((p) => p.emoji));
  const stranger = publicRoom(room, dev(7));
  assert.equal(stranger.seated, false);
});

test('cleanup: alarm about 2 hours after last activity, shortly after the game ends', () => {
  const { room } = createRoom({ code: 'ABCD', mode: 'quick', hostDevice: dev(1), now: 0 });
  assert.equal(nextAlarm(room, 0), IDLE_MS);
  joinRoom(room, { device: dev(2) }, 1000);
  assert.equal(nextAlarm(room, 1000), 1000 + IDLE_MS);
  assert.equal(nextAlarm(room, 1000 + IDLE_MS), null);
  endRoom(room, dev(1), 5000);
  assert.equal(nextAlarm(room, 5000), 5000 + ENDED_GRACE_MS);
  assert.equal(nextAlarm(room, 5000 + ENDED_GRACE_MS), null);
  assert.equal(nextAlarm(null), null);
});

test('room codes are 4 characters without look-alikes', () => {
  for (let i = 0; i < 200; i++) assert.ok(cleanCode(makeCode()));
  assert.equal(cleanCode('ab2c'), 'AB2C');
  assert.equal(cleanCode('AB0C'), null);
  assert.equal(cleanCode('ABC'), null);
});
