import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, joinRoom, addBot, startRoom, MAX_PLAYERS, MAX_BOTS } from './room.js';
import { blinkPeriod, startSim, stepSim, beltSpeed, BASE_SPEED, FAST_MULT, STAMINA_MAX } from './sim.js';
import { signPerk, verifyPerk } from './perk.js';
import { DICTS } from '../../lib/i18n/index.js';
import { readFileSync } from 'node:fs';

const dev = (n) => 'device-' + String(n).padStart(4, '0');
const make = () => createRoom({ code: 'ABCD', mode: 'quick', hostDevice: dev(1) }).room;

test('blink period slows at low alert and speeds up near the maximum', () => {
  assert.equal(blinkPeriod(0), 1.6);
  assert.equal(blinkPeriod(100), 0.15);
  assert.ok(blinkPeriod(80) < blinkPeriod(20));
  assert.ok(blinkPeriod(50) < 1.6 && blinkPeriod(50) > 0.15);
});

test('host can add up to 15 bots, total capped at 16, and a human replaces a bot only when full', () => {
  const room = make();
  for (let i = 0; i < 15; i++) assert.equal(addBot(room, dev(1)).error, undefined, 'bot ' + i);
  assert.equal(room.players.filter((p) => p.bot).length, 15);
  assert.equal(room.players.length, 16);
  assert.equal(addBot(room, dev(1)).error, 'full');
  assert.equal(MAX_BOTS, 15);
  assert.equal(MAX_PLAYERS, 16);
  joinRoom(room, { device: dev(2) });
  assert.equal(room.players.length, 16);
  assert.equal(room.players.filter((p) => p.bot).length, 14);
  assert.ok(room.players.some((p) => p.device === dev(2)));
});

test('start with bots still fills only up to 4', () => {
  const room = make();
  startRoom(room, dev(1), Date.now(), true);
  assert.equal(room.players.length, 4);
  assert.equal(room.players.filter((p) => p.bot).length, 3);
});

test('perk token verifies multiplier and rejects tampering, expiry, and another device', async () => {
  const secret = 'test-secret-not-real';
  const device = dev(1);
  const token = await signPerk(secret, { m: 1.5, device, exp: Date.now() + 60000 });
  assert.equal(await verifyPerk(secret, token, device), 1.5);
  assert.equal(await verifyPerk(secret, token, dev(2)), 1);
  assert.equal(await verifyPerk('other-secret', token, device), 1);
  const [payload, sig] = token.split('.');
  assert.equal(await verifyPerk(secret, payload + 'x.' + sig, device), 1);
  const expired = await signPerk(secret, { m: 1.8, device, exp: Date.now() - 10 });
  assert.equal(await verifyPerk(secret, expired, device), 1);
  assert.equal(await verifyPerk(secret, 'nope', device), 1);
});

test('advanced perk scales cruise, sprint and stamina', () => {
  const room = make();
  room.players[0].perk = 1.5;
  const sim = startSim(room);
  sim.countdown = 0;
  const a = sim.animals[0];
  assert.equal(a.perk, 1.5);
  assert.equal(a.stamina, STAMINA_MAX * 1.5);
  a.input = 'cruise';
  for (let i = 0; i < 30; i++) stepSim(sim, 1 / 12);
  assert.ok(a.v > beltSpeed(sim.n) * 1.3, 'cruise ' + a.v);
  a.input = 'fast';
  a.stamina = STAMINA_MAX * 1.5;
  for (let i = 0; i < 8; i++) stepSim(sim, 1 / 12);
  assert.ok(a.v > beltSpeed(sim.n) * FAST_MULT * 1.2, 'fast ' + a.v);
});

test('admin perk settings clamp to 1.0-2.0 and rules strings exist', async () => {
  const src = readFileSync(new URL('../../lib/settings.js', import.meta.url), 'utf8');
  assert.ok(src.includes("farmers_dinner_perk"));
  assert.ok(src.includes('multiplier < 1 || multiplier > 2'));
  for (const lang of ['en', 'zh', 'th']) {
    for (const key of ['fd.rules', 'fd.gotIt', 'fd.capture', 'fd.rule.speed', 'fd.rule.drink']) assert.ok(DICTS[lang][key], lang + ' ' + key);
  }
});
