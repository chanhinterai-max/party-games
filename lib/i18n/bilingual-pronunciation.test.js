import test from 'node:test';
import assert from 'node:assert/strict';
import en from './en.js';
import zh from './zh.js';
import th from './th.js';
import { PHRASES } from './phrases.js';
import { t, tk, normalizeLangs } from './index.js';
import { tx, renderCardBi, hintText } from './content.js';
import { withThaiPronunciation, hasThai } from './thai-pronounce.js';
import { DAILY_QUOTES } from '../daily-quotes.js';

const COMBOS = [['en'], ['zh'], ['th'], ['en', 'zh'], ['en', 'th'], ['zh', 'th'], ['zh', 'en'], ['th', 'en'], ['th', 'zh']];
const THAI = /[\u0E00-\u0E7F]/;

function sampleVars(str) {
  const vars = {};
  for (const m of String(str).matchAll(/\{(\w+)\}/g)) {
    const k = m[1];
    vars[k] = /^(n|i|x|sec|pct|min|max|total|kb|count|sips|shots|round|time)$/i.test(k) ? 2 : k === 'name' ? 'Ana' : `V${k}`;
  }
  return vars;
}

function dupSlashParts(s) {
  const parts = String(s).split(' / ').map((p) => p.trim()).filter((p) => p && !/^\d+$/.test(p));
  return parts.length !== new Set(parts).size;
}

// repeated phrase: a chunk of 6+ chars (letters) that appears twice, ignoring pure numbers
function repeatedPhrase(s) {
  const text = String(s);
  const chunks = text.split(/\s*\/\s*|\s+—\s+|\s*[·|]\s*/).map((c) => c.trim()).filter((c) => c.replace(/[^\p{L}]/gu, '').length >= 6 && c !== 'Vtitle');
  const seen = new Set();
  for (const c of chunks) {
    if (seen.has(c)) return c;
    seen.add(c);
  }
  return null;
}

test('every UI key in every language combination: no repeated phrases, no double bilingual join, no unreplaced placeholders', () => {
  const problems = [];
  for (const key of Object.keys(en)) {
    const vars = sampleVars(en[key] + zh[key] + th[key]);
    for (const langs of COMBOS) {
      const out = t(key, langs, vars);
      if (/\{\w+\}/.test(out)) problems.push(`${key} ${langs}: placeholder in "${out}"`);
      if (dupSlashParts(out)) problems.push(`${key} ${langs}: duplicate part in "${out}"`);
      const rep = repeatedPhrase(out);
      if (rep) problems.push(`${key} ${langs}: repeated "${rep}" in "${out}"`);
      if (!langs.includes('th') && THAI.test(out) && !/^admin\.homeTh$/.test(key)) problems.push(`${key} ${langs}: Thai text outside Thai "${out}"`);
      if (!langs.includes('zh') && /[\u4E00-\u9FFF]/.test(out) && key !== 'admin.homeZh') problems.push(`${key} ${langs}: Chinese outside zh "${out}"`);
    }
  }
  assert.deepEqual(problems, []);
});

test('nested translation params (tk) resolve per language instead of double-joining', () => {
  const cases = [
    ['ntp.spinsPenalty', { n: 2, p: tk('ntp.eachPen', { p: tk('ntp.bottomsUpLong') }) }],
    ['ntp.spinsPenalty', { n: 1, p: tk('ntp.sip1') }],
    ['ntp.drinksPen', { p: tk('ntp.bottomsUpLong') }],
    ['ntp.eachPen', { p: tk('ntp.bottomsUpLong') }],
    ['gate.maxBetIs', { n: 5, what: tk('gate.thePot') }],
    ['gate.maxBetIs', { n: 5, what: tk('gate.allYourCoins') }],
    ['gate.takesSipsPays', { n: 2, what: tk('gate.paysNothingShort') }],
    ['gate.takesSipsPays', { n: 2, what: tk('gate.zeroCoins') }],
    ['gate.paysToTable', { name: 'Ana', amount: tk('gate.halfTheirBet') }],
    ['gate.paysToTable', { name: 'Ana', amount: tk('gate.theirBet') }],
    ['gate.paysToTable', { name: 'Ana', amount: tk('gate.timesBet', { n: 3 }) }],
    ['level.flash', { level: '🔥 {lvl}', lvl: tk('level.adult') }],
    ['hint.suit', { n: 3, suit: (lang) => t('suit.hearts', [lang]), glyph: '♥' }],
  ];
  for (const [key, vars] of cases) {
    for (const langs of COMBOS) {
      const out = t(key, langs, vars);
      assert.ok(!/\{\w+\}/.test(out), `${key} ${langs}: ${out}`);
      assert.ok(!dupSlashParts(out), `${key} ${langs}: duplicate ${out}`);
      const parts = out.split(' / ');
      assert.ok(parts.length <= langs.length + (String(en[key]).includes(' / ') ? langs.length : 0), `${key} ${langs}: too many joined parts: ${out}`);
      if (langs.join() === 'zh,th' && key === 'ntp.spinsPenalty' && vars.n === 2) {
        assert.equal(out, '轉 2 次 — 每人乾杯！一口乾！ / หมุน (mun) 2 ครั้ง (khrang) — หมดแก้ว (mod kaew)! ต่อคน (to khon)');
      }
    }
  }
  // hint suit in bilingual mode
  const h = hintText({ type: 'suit', suit: 'hearts', n: 3, glyph: '♥' }, ['zh', 'th']);
  assert.ok(!dupSlashParts(h), h);
  assert.equal(h.split(' / ').length, 2, h);
});

test('content phrases and cards: bilingual output has no duplicate parts', () => {
  for (const [english, rec] of Object.entries(PHRASES)) {
    for (const langs of COMBOS) {
      const out = tx(english, langs);
      assert.ok(!dupSlashParts(out), `${english} ${langs}: ${out}`);
    }
    if (rec.th) assert.ok(!/[\u4E00-\u9FFF]/.test(rec.th), rec.th);
  }
  const card = renderCardBi({ type: 'truth', text: Object.keys(PHRASES)[0] }, ['zh', 'th']);
  assert.ok(!dupSlashParts(card));
});

function thaiRunsPronounced(s) {
  const RUN = /[\u0E00-\u0E7F][\u0E00-\u0E7F\s\u0E46]*[\u0E00-\u0E7F]|[\u0E00-\u0E7F]/g;
  let m;
  while ((m = RUN.exec(s))) {
    const after = s.slice(m.index + m[0].length);
    if (!/^\s*\([^)]*[A-Za-z][^)]*\)/.test(after)) return false;
  }
  return true;
}

test('every Thai UI string, phrase and daily quote shows English pronunciation next to the Thai', () => {
  const missing = [];
  for (const key of Object.keys(th)) {
    const out = t(key, ['th'], sampleVars(th[key]));
    if (hasThai(th[key]) && !thaiRunsPronounced(out)) missing.push(`th ${key}: ${out}`);
    const bi = t(key, ['zh', 'th'], sampleVars(th[key]));
    if (hasThai(th[key]) && !thaiRunsPronounced(bi)) missing.push(`zh+th ${key}: ${bi}`);
  }
  for (const [english, rec] of Object.entries(PHRASES)) {
    if (!rec.th || !hasThai(rec.th)) continue;
    const out = tx(english, ['th']);
    if (!thaiRunsPronounced(out)) missing.push(`phrase ${english}: ${out}`);
  }
  for (const q of DAILY_QUOTES) {
    const out = withThaiPronunciation(q.th);
    if (!thaiRunsPronounced(out)) missing.push(`quote ${q.th}: ${out}`);
  }
  assert.deepEqual(missing, []);
  assert.equal(t('ntp.sym.gourd', ['th']), 'น้ำเต้า (nam tao)');
  assert.equal(t('ntp.sym.prawn', ['th']), 'กุ้ง (kung)');
  assert.equal(t('ntp.bottomsUp', ['th']), 'หมดแก้ว (mod kaew)!');
  // idempotent
  const once = withThaiPronunciation('หมดแก้ว!');
  assert.equal(withThaiPronunciation(once), once);
});

test('English strings stay free of pronunciation and unchanged drink texts', () => {
  for (const key of Object.keys(en)) {
    if (key === 'admin.homeTh') continue;
    assert.ok(!THAI.test(t(key, ['en'])), key);
  }
  assert.equal(t('ntp.bottomsUp', ['en']), 'Bottoms up!');
  assert.equal(normalizeLangs(['zh', 'th']).join(), 'zh,th');
});

test('primary-language default player names stay within the 24-char API limit', () => {
  for (const key of ['ntp.playerDefault', 'hunter.playerDefault']) {
    for (const langs of COMBOS) {
      for (const n of [1, 4, 16]) {
        const name = t(key, [langs[0]], { n });
        assert.ok(name.length <= 24, `${key} ${langs} n=${n}: "${name}" (${name.length} chars)`);
      }
    }
  }
});
