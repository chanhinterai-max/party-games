import test from 'node:test';
import assert from 'node:assert/strict';
import { DAILY_QUOTES, getDailyQuote } from './daily-quotes.js';

test('daily quotes: exactly 30 unique entries with non-empty en, zh, th', () => {
  assert.equal(DAILY_QUOTES.length, 30);
  for (const k of ['en', 'zh', 'th']) {
    assert.equal(new Set(DAILY_QUOTES.map((q) => q[k])).size, 30, `${k} unique`);
    assert.ok(DAILY_QUOTES.every((q) => typeof q[k] === 'string' && q[k].trim().length > 0), `${k} non-empty`);
  }
});

test('getDailyQuote: stable within a UTC+8 day, advances daily, wraps after 30 days', () => {
  const morning = new Date('2026-12-28T00:30:00+08:00');
  const night = new Date('2026-12-28T23:30:00+08:00');
  const a = getDailyQuote(morning), b = getDailyQuote(night);
  assert.equal(a.index, b.index);
  assert.equal(a.date, '2026-12-28');
  // just before UTC+8 midnight vs just after
  assert.equal(getDailyQuote(new Date('2026-12-28T15:59:00Z')).date, '2026-12-28');
  assert.equal(getDailyQuote(new Date('2026-12-28T16:01:00Z')).date, '2026-12-29');
  const next = getDailyQuote(new Date('2026-12-29T12:00:00+08:00'));
  assert.equal(next.index, (a.index + 1) % 30);
  const wrap = getDailyQuote(new Date(morning.getTime() + 30 * 86400000));
  assert.equal(wrap.index, a.index);
  const seen = new Set();
  for (let i = 0; i < 30; i++) seen.add(getDailyQuote(new Date(morning.getTime() + i * 86400000)).index);
  assert.equal(seen.size, 30);
});
